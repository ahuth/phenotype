import 'server-only'
import {nanoid} from 'nanoid'
import {z} from 'zod'
import {config, extractHtml, extractJson, provider} from '@/lib/ai'
import {CompletionError, type CompletionUsage} from '@/lib/ai/types'
import type {FormFactor} from '@/lib/form-factors'
import type {Genome} from '@/lib/genome'
import {loadLibrary} from '@/lib/library'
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
  briefPrompt,
  conceptPrompt,
  contentPrompt,
  designSystem,
  specimenPrompt,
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
import type {
  Choice,
  Design,
  DesignKind,
  Session,
  UsageEvent,
} from '@/lib/session/types'
import {
  conceptGenomes,
  designsDue,
  features,
  nextRound,
  rankDesigns,
} from '@/lib/strategy'
import {observeTraits, steering} from '@/lib/traits'

type Runtime = {
  contentJobs: Map<string, Promise<boolean>>
  inflight: Set<string>
}

// In-memory generation state, on globalThis so dev-mode module reloads share it.
const runtime: Runtime = ((
  globalThis as {__phenotypeRuntime?: Runtime}
).__phenotypeRuntime ??= {
  contentJobs: new Map(),
  inflight: new Set(),
})

function usageEvent(
  usage: CompletionUsage,
  purpose: UsageEvent['purpose'],
  extra: {designId?: string; error?: string},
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

export async function createSession(
  prompt: string,
  formFactor: FormFactor,
): Promise<Session> {
  const userId = await requireUser()
  const {specimens} = await loadLibrary(formFactor)
  if (specimens.length < 2) {
    throw new Error(
      `There's no ${formFactor} library yet. Run: npm run library:build -- ${formFactor}`,
    )
  }
  await deleteStaleSessions(userId)
  const session: Session = {
    createdAt: new Date().toISOString(),
    designs: [],
    formFactor,
    id: nanoid(12),
    model: config.model,
    posterior: priorPosterior(),
    prompt,
    provider: provider.name,
    rounds: [],
    usage: [],
    userId,
  }
  nextRound(session, specimens)
  await insertSession(session)
  console.log({action: 'session.create', status: 'ok', sessionId: session.id})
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
    const {text, usage} = await provider.complete({
      effort: 'low',
      maxTokens: 8000,
      model: session.model,
      prompt: contentPrompt(session.prompt, session.formFactor),
      system: CONTENT_SYSTEM,
    })
    const content = ContentSchema.parse(extractJson(text))
    await updateSession(sessionId, (s) => {
      s.content = content
      s.usage.push(usageEvent(usage, 'content', {}))
    })
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await updateSession(sessionId, (s) => {
      s.contentError = message
      if (error instanceof CompletionError)
        s.usage.push(usageEvent(error.usage, 'content', {error: message}))
    })
    return false
  }
}

async function generateDesign(sessionId: string, designId: string) {
  if (runtime.inflight.has(designId)) return
  runtime.inflight.add(designId)
  try {
    const session = await loadSession(sessionId)
    const design = session?.designs.find((d) => d.id === designId)
    if (!session?.content || !design) throw new Error('Session is not ready')
    const {text, usage} = await provider.complete({
      effort: config.designEffort,
      maxTokens: 32000,
      model: session.model,
      // Explorations are styles to judge, like library specimens; concepts are told what was learned.
      prompt:
        design.kind === 'exploration'
          ? specimenPrompt(session.content, design.genome)
          : conceptPrompt(
              session.content,
              design.genome,
              steering(traitInsights(session.posterior)),
              insights(session.posterior),
            ),
      system: designSystem(session.formFactor),
    })
    const html = extractHtml(text)
    if (!/<\/html>/i.test(html))
      throw new CompletionError('Response was not an HTML document', usage)
    await writeDesignHtml(sessionId, designId, html)
    await updateSession(sessionId, (s) => {
      const d = s.designs.find((x) => x.id === designId)!
      d.status = 'ready'
      d.traits = observeTraits(html)
      s.usage.push(usageEvent(usage, 'design', {designId}))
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
          usageEvent(error.usage, 'design', {designId, error: message}),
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
  }
}

/** Prepare content and generate pending designs. Safe to call repeatedly; resumes after a restart. */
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

function addDesigns(
  session: Session,
  designs: {genome: Genome; kind: DesignKind}[],
) {
  for (const {genome, kind} of designs) {
    session.designs.push({
      createdAt: new Date().toISOString(),
      genome,
      id: nanoid(10),
      kind,
      status: 'pending',
    })
  }
}

export async function choose(
  sessionId: string,
  roundIndex: number,
  choice: Choice,
) {
  const current = await loadSession(sessionId)
  if (!current) throw new Error('Session not found')
  const {specimens} = await loadLibrary(current.formFactor)
  return updateSession(sessionId, (session) => {
    const round = session.rounds[roundIndex]
    if (!round || round.choice || roundIndex !== session.rounds.length - 1) {
      throw new Error('This round is no longer open')
    }
    const pool: {genome: Genome; id: string; traits?: string[]}[] =
      round.kind === 'product' ? session.designs : specimens
    const a = pool.find((x) => x.id === round.aId)
    const b = pool.find((x) => x.id === round.bId)
    if (!a || !b) throw new Error('A design is missing')
    if (choice.kind === 'pick') {
      const [winner, loser] = choice.winnerId === a.id ? [a, b] : [b, a]
      if (winner.id !== choice.winnerId) throw new Error('Unknown design')
      session.posterior = observePreference(
        session.posterior,
        features(winner),
        features(loser),
      )
    } else if (choice.kind === 'both') {
      session.posterior = observeLiked(
        observeLiked(session.posterior, features(a)),
        features(b),
      )
    } else {
      session.posterior = observeDisliked(
        observeDisliked(session.posterior, features(a)),
        features(b),
      )
    }
    round.choice = choice
    round.decidedAt = new Date().toISOString()
    addDesigns(session, designsDue(session))
    nextRound(session, specimens)
    console.log({
      action: 'session.choose',
      status: 'ok',
      sessionId,
      round: roundIndex,
      choice: choice.kind,
    })
    return session
  })
}

/** Make new concepts from everything learned so far. */
export async function makeConcepts(sessionId: string) {
  return updateSession(sessionId, (session) => {
    if (!session.rounds.some((r) => r.choice))
      throw new Error('Make a few choices first')
    if (
      session.designs.some(
        (d) => d.kind === 'concept' && d.status === 'pending',
      )
    )
      throw new Error('Concepts are already being made')
    addDesigns(
      session,
      conceptGenomes(session).map((genome) => ({genome, kind: 'concept'})),
    )
    delete session.chosenDesignId
    delete session.brief
    return session
  })
}

/** Make concepts if there are none yet (the person went to the reveal early). */
export async function ensureConcepts(session: Session) {
  if (
    session.designs.some((d) => d.kind === 'concept') ||
    !session.rounds.some((r) => r.choice)
  )
    return session
  return makeConcepts(session.id)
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

export async function chooseDesign(sessionId: string, designId: string) {
  await updateSession(sessionId, (session) => {
    const design = session.designs.find((d) => d.id === designId)
    if (design?.status !== 'ready') throw new Error('Design is not ready')
    session.chosenDesignId = designId
    delete session.brief
  })
}

/** The designs of the person's product shown at the reveal: the model's top picks, then any in progress. */
export function revealedDesigns(session: Session, count = 3): Design[] {
  return [
    ...rankDesigns(session).slice(0, count),
    ...session.designs.filter((d) => d.status !== 'ready'),
  ]
}

/** The chosen design, or the one the model ranks best. */
export function currentDesign(session: Session): Design | undefined {
  return (
    session.designs.find((d) => d.id === session.chosenDesignId) ??
    rankDesigns(session)[0]
  )
}

/** Specimens the person picked or liked along the way. */
export function likedSpecimenIds(session: Session): Set<string> {
  const ids = new Set<string>()
  for (const r of session.rounds) {
    if (r.choice?.kind === 'pick') ids.add(r.choice.winnerId)
    if (r.choice?.kind === 'both') {
      ids.add(r.aId)
      ids.add(r.bId)
    }
  }
  return ids
}

export async function writeBrief(sessionId: string) {
  const session = await loadSession(sessionId)
  const design = session && currentDesign(session)
  if (!session || !design) throw new Error('No design to summarize yet')
  const html = await readDesignHtml(sessionId, design.id)
  if (!html) throw new Error('Design is missing')
  try {
    const {text, usage} = await provider.complete({
      effort: 'medium',
      maxTokens: 16000,
      model: session.model,
      prompt: briefPrompt(
        session.prompt,
        html,
        insights(session.posterior),
        steering(traitInsights(session.posterior)),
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
