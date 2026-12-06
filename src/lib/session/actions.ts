'use server'

import {redirect} from 'next/navigation'
import {after} from 'next/server'
import {z} from 'zod'
import {FORM_FACTOR_KEYS} from '@/lib/form-factors'
import {loadLibrary} from '@/lib/library'
import {
  choose,
  chooseConcept,
  createSession,
  getOwnedSession,
  makeConcepts,
  rate,
  retry,
  runPending,
  writeBrief,
} from '@/lib/session'
import {arenaState, type ArenaState} from '@/lib/session/view'
import {paths} from '@/paths'

async function requireOwned(sessionId: string) {
  if (!(await getOwnedSession(sessionId))) throw new Error('Session not found')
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
  after(() => runPending(session.id))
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
    await requireOwned(sessionId)
    const session = await choose(sessionId, roundIndex, parsed.data)
    if (session.concepts.some((c) => c.status === 'pending'))
      after(() => runPending(sessionId))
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

/** Make a new batch of concepts from everything learned so far. */
export async function refreshConcepts(
  sessionId: string,
): Promise<{error?: string}> {
  try {
    await requireOwned(sessionId)
    await makeConcepts(sessionId)
    after(() => runPending(sessionId))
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
  await requireOwned(sessionId)
  await retry(sessionId)
  after(() => runPending(sessionId))
  console.log({action: 'retryFailed', status: 'ok', sessionId})
}

export async function pickConcept(sessionId: string, conceptId: string) {
  await requireOwned(sessionId)
  await chooseConcept(sessionId, conceptId)
  console.log({action: 'pickConcept', status: 'ok', sessionId, conceptId})
}

export async function generateBrief(
  sessionId: string,
): Promise<{error?: string}> {
  try {
    await requireOwned(sessionId)
    await writeBrief(sessionId)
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

export async function rateSession(sessionId: string, rating: number) {
  await requireOwned(sessionId)
  await rate(sessionId, rating)
  console.log({action: 'rateSession', status: 'ok', sessionId, rating})
}
