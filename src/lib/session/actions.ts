'use server'

import {after} from 'next/server'
import {redirect} from 'next/navigation'
import {z} from 'zod'
import {
  choose,
  createSession,
  getOwnedSession,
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

const StartSchema = z.object({
  mode: z.enum(['adaptive', 'naive']),
  prompt: z.string().trim().min(3).max(4000),
})

export async function startExploration(formData: FormData) {
  const parsed = StartSchema.safeParse({
    mode: formData.get('mode'),
    prompt: formData.get('prompt'),
  })
  if (!parsed.success) {
    console.log({action: 'startExploration', status: 'invalid'})
    return
  }
  const session = await createSession(parsed.data.prompt, parsed.data.mode)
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
    after(() => runPending(sessionId))
    console.log({action: 'submitChoice', status: 'ok', sessionId, roundIndex})
    return arenaState(session)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.log({
      action: 'submitChoice',
      status: 'error',
      error: message,
      sessionId,
    })
    return {error: message}
  }
}

export async function retryFailed(sessionId: string): Promise<ArenaState> {
  await requireOwned(sessionId)
  const session = await retry(sessionId)
  after(() => runPending(sessionId))
  console.log({action: 'retryFailed', status: 'ok', sessionId})
  return arenaState(session)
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
    const message = error instanceof Error ? error.message : String(error)
    console.log({
      action: 'generateBrief',
      status: 'error',
      error: message,
      sessionId,
    })
    return {error: message}
  }
}

export async function rateSession(sessionId: string, rating: number) {
  await requireOwned(sessionId)
  await rate(sessionId, rating)
  console.log({action: 'rateSession', status: 'ok', sessionId, rating})
}
