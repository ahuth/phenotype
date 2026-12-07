'use server'

import {redirect} from 'next/navigation'
import {after} from 'next/server'
import {z} from 'zod'
import {requireUser} from '@/lib/auth'
import {FORM_FACTOR_KEYS} from '@/lib/form-factors'
import {loadLibrary} from '@/lib/library'
import {
  choose,
  chooseDesign,
  createSession,
  extend,
  makeConcepts,
  rate,
  retry,
  runPending,
  writeBrief,
} from '@/lib/session'
import type {SessionRef} from '@/lib/session/store'
import {arenaState, type ArenaState} from '@/lib/session/view'
import {paths} from '@/paths'

/** The session as the signed-in user's: every query made with it is scoped to them. */
async function owned(sessionId: string): Promise<SessionRef> {
  return {id: sessionId, userId: await requireUser()}
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

const StartSchema = z.object({
  formFactor: z.enum(FORM_FACTOR_KEYS),
  prompt: z.string().trim().min(3).max(4000),
})

export async function startExploration(formData: FormData) {
  const parsed = StartSchema.safeParse({
    formFactor: formData.get('formFactor'),
    prompt: formData.get('prompt'),
  })
  if (!parsed.success) {
    console.log({action: 'startExploration', status: 'invalid'})
    return
  }
  const session = await createSession(
    parsed.data.prompt,
    parsed.data.formFactor,
  )
  // Prepare the product's screen content now, while the person compares specimens.
  after(() => runPending(session))
  console.log({action: 'startExploration', status: 'ok', sessionId: session.id})
  redirect(paths.session(session.id))
}

const ChoiceSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('pick'), winnerId: z.string()}),
  z.object({kind: z.literal('both')}),
  z.object({kind: z.literal('neither')}),
])

export async function submitChoice(
  sessionId: string,
  roundIndex: number,
  rawChoice: unknown,
): Promise<{error: string} | ArenaState> {
  const parsed = ChoiceSchema.safeParse(rawChoice)
  if (!parsed.success) {
    console.log({action: 'submitChoice', status: 'invalid'})
    return {error: 'Invalid choice'}
  }
  try {
    const ref = await owned(sessionId)
    const session = await choose(ref, roundIndex, parsed.data)
    if (session.designs.some((d) => d.status === 'pending'))
      after(() => runPending(ref))
    const {specimens} = await loadLibrary(session.formFactor)
    console.log({action: 'submitChoice', status: 'ok', sessionId, roundIndex})
    return arenaState(session, specimens)
  } catch (error) {
    console.log({
      action: 'submitChoice',
      status: 'error',
      error: message(error),
      sessionId,
    })
    return {error: message(error)}
  }
}

/** Make new concepts from everything learned so far. */
export async function refreshConcepts(
  sessionId: string,
): Promise<{error?: string}> {
  try {
    const ref = await owned(sessionId)
    await makeConcepts(ref)
    after(() => runPending(ref))
    console.log({action: 'refreshConcepts', status: 'ok', sessionId})
    return {}
  } catch (error) {
    console.log({
      action: 'refreshConcepts',
      status: 'error',
      error: message(error),
      sessionId,
    })
    return {error: message(error)}
  }
}

export async function retryFailed(sessionId: string) {
  const ref = await owned(sessionId)
  await retry(ref)
  after(() => runPending(ref))
  console.log({action: 'retryFailed', status: 'ok', sessionId})
}

export async function pickDesign(sessionId: string, designId: string) {
  await chooseDesign(await owned(sessionId), designId)
  console.log({action: 'pickDesign', status: 'ok', sessionId, designId})
}

export async function generateBrief(
  sessionId: string,
): Promise<{error?: string}> {
  try {
    await writeBrief(await owned(sessionId))
    console.log({action: 'generateBrief', status: 'ok', sessionId})
    return {}
  } catch (error) {
    console.log({
      action: 'generateBrief',
      status: 'error',
      error: message(error),
      sessionId,
    })
    return {error: message(error)}
  }
}

/** Ten more choices on the product, after the session ended. */
export async function extendSession(sessionId: string) {
  await extend(await owned(sessionId))
  console.log({action: 'extendSession', status: 'ok', sessionId})
  redirect(paths.session(sessionId))
}

export async function rateSession(sessionId: string, rating: number) {
  await rate(await owned(sessionId), rating)
  console.log({action: 'rateSession', status: 'ok', sessionId, rating})
}
