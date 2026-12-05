import 'server-only'
import {nanoid} from 'nanoid'
import {z} from 'zod'
import {config, extractHtml, extractJson, getProvider} from '@/lib/ai'
import {CompletionError, type CompletionUsage} from '@/lib/ai/types'
import {
  insights,
  observeDisliked,
  observeLiked,
  observePreference,
  priorPosterior,
  traitInsights,
} from '@/lib/preference'
import {
  BRIEF_SYSTEM,
  CONTENT_SYSTEM,
  DESIGN_SYSTEM,
  briefPrompt,
  contentPrompt,
  crossoverDesignPrompt,
  freshDesignPrompt,
  mutateDesignPrompt,
} from '@/lib/prompts'
import {requireUser} from '@/lib/auth'
import {
  deleteStaleSessions,
  insertSession,
  loadOwnedSession,
  loadSession,
  readDesignHtml,
  updateSession,
  writeDesignHtml,
} from '@/lib/session/store'
import type {Choice, Design, Session, UsageEvent} from '@/lib/session/types'
import {designFeatures, nextRound, rankDesigns} from '@/lib/strategy'
import {observeTraits, steering} from '@/lib/traits'

type Runtime = {
  contentJobs: Map<string, Promise<boolean>>
  inflight: Set<string>
  partial: Map<string, string>
}

// In-memory generation state, on globalThis so dev-mode module reloads share it.
const runtime: Runtime = ((
  globalThis as {__phenotypeRuntime?: Runtime}
).__phenotypeRuntime ??= {
  contentJobs: new Map(),
  inflight: new Set(),
  partial: new Map(),
})

export function partialHtml(designId: string) {
  return runtime.partial.get(designId)
}

function usageEvent(
  usage: CompletionUsage,
  purpose: UsageEvent['purpose'],
  extra: {designId?: string; error?: string; round?: number},
): UsageEvent {
  const event: UsageEvent = {
    at: new Date().toISOString(),
    purpose,
    ...usage,
    ...extra,
  }
  console.log({action: 'ai.complete', ...event})
  return event
}

/** The session if the signed-in user owns it, otherwise null. */
export async function getOwnedSession(id: string) {
  return loadOwnedSession(id, await requireUser())
}

export async function createSession(prompt: string): Promise<Session> {
  const userId = await requireUser()
  await deleteStaleSessions(userId)
  const session: Session = {
    createdAt: new Date().toISOString(),
    designs: [],
    id: nanoid(12),
    model: config.model,
    posterior: priorPosterior(),
    prompt,
    provider: config.provider,
    rounds: [],
    usage: [],
    userId,
  }
  nextRound(session)
  await insertSession(session)
  console.log({
    action: 'session.create',
    status: 'ok',
    sessionId: session.id,
  })
  return session
}

const ContentSchema = z.object({
  content: z.string(),
  productName: z.string(),
  screenName: z.string(),
  summary: z.string(),
})

/** Prepare the session's screen content once, sharing one job between concurrent callers. */
function ensureContent(sessionId: string): Promise<boolean> {
  let job = runtime.contentJobs.get(sessionId)
  if (!job) {
    job = prepareContent(sessionId).finally(() =>
      runtime.contentJobs.delete(sessionId),
    )
    runtime.contentJobs.set(sessionId, job)
  }
  return job
}

async function prepareContent(sessionId: string): Promise<boolean> {
  const session = await loadSession(sessionId)
  if (!session) return false
  if (session.content) return true
  if (session.contentError) return false
  try {
    const {text, usage} = await getProvider(session.provider).complete({
      effort: 'low',
      maxTokens: 8000,
      model: session.model,
      prompt: contentPrompt(session.prompt),
      system: CONTENT_SYSTEM,
    })
    const content = ContentSchema.parse(extractJson(text))
    await updateSession(sessionId, (s) => {
      s.content = content
      s.usage.push(usageEvent(usage, 'content', {round: 0}))
    })
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await updateSession(sessionId, (s) => {
      s.contentError = message
      if (error instanceof CompletionError) {
        s.usage.push(
          usageEvent(error.usage, 'content', {error: message, round: 0}),
        )
      }
    })
    return false
  }
}

async function generateDesign(sessionId: string, designId: string) {
  if (runtime.inflight.has(designId)) return
  runtime.inflight.add(designId)
  const session = await loadSession(sessionId)
  const design = session?.designs.find((d) => d.id === designId)
  try {
    if (!session?.content || !design) throw new Error('Session is not ready')
    const parent = async (id: string) => {
      const html = await readDesignHtml(sessionId, id)
      const genome = session.designs.find((d) => d.id === id)?.genome
      if (!html || !genome) throw new Error('Parent design is missing')
      return {genome, html}
    }
    // Steer new designs toward the traits the person keeps choosing.
    const steer = steering(traitInsights(session.posterior))
    let prompt: string
    if (design.op.kind === 'mutate') {
      const p = await parent(design.op.parentId)
      prompt = mutateDesignPrompt(
        session.content,
        p.html,
        p.genome,
        design.genome,
        steer,
      )
    } else if (design.op.kind === 'crossover') {
      const [a, b] = await Promise.all(design.op.parentIds.map(parent))
      prompt = crossoverDesignPrompt(
        session.content,
        a,
        b,
        design.genome,
        steer,
      )
    } else {
      prompt = freshDesignPrompt(
        session.content,
        design.genome,
        // Novel designs deliberately ignore what's been learned.
        design.op.influence,
        design.op.influence ? undefined : steer,
      )
    }
    const {text, usage} = await getProvider(session.provider).complete({
      effort: config.designEffort,
      maxTokens: 48000,
      model: session.model,
      onText: (t) => runtime.partial.set(designId, extractHtml(t)),
      prompt,
      system: DESIGN_SYSTEM,
    })
    const html = extractHtml(text)
    if (!/<\/html>/i.test(html))
      throw new CompletionError('Response was not an HTML document', usage)
    await writeDesignHtml(sessionId, designId, html)
    await updateSession(sessionId, (s) => {
      const d = s.designs.find((x) => x.id === designId)!
      d.status = 'ready'
      d.traits = observeTraits(html)
      s.usage.push(usageEvent(usage, 'design', {designId, round: d.round}))
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await updateSession(sessionId, (s) => {
      const d = s.designs.find((x) => x.id === designId)
      if (d) {
        d.status = 'error'
        d.error = message
      }
      if (error instanceof CompletionError) {
        s.usage.push(
          usageEvent(error.usage, 'design', {
            designId,
            error: message,
            round: d?.round,
          }),
        )
      }
    }).catch(() => {})
    console.log({
      action: 'design.generate',
      status: 'error',
      error: message,
      designId,
    })
  } finally {
    runtime.inflight.delete(designId)
    runtime.partial.delete(designId)
  }
}

/** Generate everything that's pending. Safe to call repeatedly; resumes work after a restart. */
export async function runPending(sessionId: string) {
  if (!(await ensureContent(sessionId))) return
  const session = await loadSession(sessionId)
  if (!session) return
  const pending = session.designs.filter(
    (d) => d.status === 'pending' && !runtime.inflight.has(d.id),
  )
  await Promise.all(pending.map((d) => generateDesign(sessionId, d.id)))
}

/** True if something is pending that no one is working on (e.g. after a server restart). */
export function hasStalledWork(session: Session) {
  if (runtime.contentJobs.has(session.id)) return false
  if (!session.content && !session.contentError) return true
  return session.designs.some(
    (d) => d.status === 'pending' && !runtime.inflight.has(d.id),
  )
}

export async function choose(
  sessionId: string,
  roundIndex: number,
  choice: Choice,
) {
  return updateSession(sessionId, (session) => {
    const round = session.rounds[roundIndex]
    if (!round || round.choice || roundIndex !== session.rounds.length - 1) {
      throw new Error('This round is no longer open')
    }
    const a = session.designs.find((d) => d.id === round.aId)!
    const b = session.designs.find((d) => d.id === round.bId)!
    if (a.status !== 'ready' || b.status !== 'ready')
      throw new Error('Designs are not ready')
    if (choice.kind === 'pick') {
      const [winner, loser] = choice.winnerId === a.id ? [a, b] : [b, a]
      if (winner.id !== choice.winnerId) throw new Error('Unknown design')
      session.posterior = observePreference(
        session.posterior,
        designFeatures(winner),
        designFeatures(loser),
      )
    } else if (choice.kind === 'both') {
      session.posterior = observeLiked(
        observeLiked(session.posterior, designFeatures(a)),
        designFeatures(b),
      )
    } else {
      session.posterior = observeDisliked(
        observeDisliked(session.posterior, designFeatures(a)),
        designFeatures(b),
      )
    }
    round.choice = choice
    round.decidedAt = new Date().toISOString()
    nextRound(session)
    console.log({
      action: 'session.choose',
      status: 'ok',
      sessionId,
      round: roundIndex,
      choice: choice.kind,
      strategy: round.strategy,
    })
    return session
  })
}

export async function retry(sessionId: string) {
  return updateSession(sessionId, (session) => {
    delete session.contentError
    for (const d of session.designs) {
      if (d.status === 'error') {
        d.status = 'pending'
        delete d.error
      }
    }
    return session
  })
}

export async function rate(sessionId: string, rating: number) {
  await updateSession(sessionId, (session) => {
    session.rating = Math.max(1, Math.min(5, Math.round(rating)))
  })
}

export function champion(session: Session): Design | undefined {
  return rankDesigns(session)[0]
}

/** Designs the user picked or liked along the way: the emergent mood board. */
export function likedDesigns(session: Session): Design[] {
  const ids = new Set<string>()
  for (const r of session.rounds) {
    if (r.choice?.kind === 'pick') ids.add(r.choice.winnerId)
    if (r.choice?.kind === 'both') {
      ids.add(r.aId)
      ids.add(r.bId)
    }
  }
  return session.designs.filter((d) => ids.has(d.id))
}

export async function writeBrief(sessionId: string) {
  const session = await loadSession(sessionId)
  const best = session && champion(session)
  if (!session || !best) throw new Error('Nothing to summarize yet')
  const html = await readDesignHtml(sessionId, best.id)
  if (!html) throw new Error('Design is missing')
  const liked = likedDesigns(session).filter((d) => d.id !== best.id)
  try {
    const {text, usage} = await getProvider(session.provider).complete({
      effort: 'medium',
      maxTokens: 16000,
      model: session.model,
      prompt: briefPrompt(
        session.prompt,
        html,
        insights(session.posterior),
        liked.map((d) => d.genome),
      ),
      system: BRIEF_SYSTEM,
    })
    await updateSession(sessionId, (s) => {
      s.brief = text.trim()
      s.usage.push(usageEvent(usage, 'brief', {}))
    })
  } catch (error) {
    if (error instanceof CompletionError) {
      await updateSession(sessionId, (s) => {
        s.usage.push(usageEvent(error.usage, 'brief', {error: error.message}))
      })
    }
    throw error
  }
}
