import 'server-only'
import {nanoid} from 'nanoid'
import {z} from 'zod'
import {config, extractHtml, extractJson, provider} from '@/lib/ai'
import {CompletionError, type CompletionUsage} from '@/lib/ai/types'
import type {FormFactor} from '@/lib/form-factors'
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
import type {Choice, Concept, Session, UsageEvent} from '@/lib/session/types'
import {conceptGenomes, nextRound, specimenFeatures} from '@/lib/strategy'
import {steering} from '@/lib/traits'

/** Concepts per batch. */
const CONCEPT_COUNT = 3

/** Start making concepts in the background after this many choices, so they're ready at the reveal. */
export const CONCEPTS_AFTER = 10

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
    concepts: [],
    createdAt: new Date().toISOString(),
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

async function generateConcept(sessionId: string, conceptId: string) {
  if (runtime.inflight.has(conceptId)) return
  runtime.inflight.add(conceptId)
  try {
    const session = await loadSession(sessionId)
    const concept = session?.concepts.find((c) => c.id === conceptId)
    if (!session?.content || !concept) throw new Error('Session is not ready')
    const {text, usage} = await provider.complete({
      effort: config.designEffort,
      maxTokens: 32000,
      model: session.model,
      prompt: conceptPrompt(
        session.content,
        concept.genome,
        steering(traitInsights(session.posterior)),
        insights(session.posterior),
      ),
      system: designSystem(session.formFactor),
    })
    const html = extractHtml(text)
    if (!/<\/html>/i.test(html))
      throw new CompletionError('Response was not an HTML document', usage)
    await writeDesignHtml(sessionId, conceptId, html)
    await updateSession(sessionId, (s) => {
      const c = s.concepts.find((x) => x.id === conceptId)!
      c.status = 'ready'
      s.usage.push(usageEvent(usage, 'concept', {designId: conceptId}))
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await updateSession(sessionId, (s) => {
      const c = s.concepts.find((x) => x.id === conceptId)
      if (c) {
        c.status = 'error'
        c.error = message
      }
      if (error instanceof CompletionError) {
        s.usage.push(
          usageEvent(error.usage, 'concept', {
            designId: conceptId,
            error: message,
          }),
        )
      }
    }).catch(() => {})
    console.log({
      action: 'concept.generate',
      status: 'error',
      error: message,
      conceptId,
    })
  } finally {
    runtime.inflight.delete(conceptId)
  }
}

/** Prepare content and generate pending concepts. Safe to call repeatedly; resumes after a restart. */
export async function runPending(sessionId: string) {
  if (!(await ensureContent(sessionId))) return
  const session = await loadSession(sessionId)
  if (!session) return
  const pending = session.concepts.filter(
    (c) => c.status === 'pending' && !runtime.inflight.has(c.id),
  )
  await Promise.all(pending.map((c) => generateConcept(sessionId, c.id)))
}

/** True if something is pending that no one is working on (e.g. after a server restart). */
export function hasStalledWork(session: Session) {
  if (runtime.contentJobs.has(session.id)) return false
  if (!session.content && !session.contentError) return true
  return session.concepts.some(
    (c) => c.status === 'pending' && !runtime.inflight.has(c.id),
  )
}

function addConcepts(session: Session) {
  const batch = (session.concepts.at(-1)?.batch ?? -1) + 1
  for (const genome of conceptGenomes(session.posterior, CONCEPT_COUNT)) {
    session.concepts.push({
      batch,
      createdAt: new Date().toISOString(),
      genome,
      id: nanoid(10),
      status: 'pending',
    })
  }
  delete session.chosenConceptId
  delete session.brief
}

export async function choose(
  sessionId: string,
  roundIndex: number,
  choice: Choice,
) {
  const current = await loadSession(sessionId)
  if (!current) throw new Error('Session not found')
  const {specimens} = await loadLibrary(current.formFactor)
  const byId = new Map(specimens.map((s) => [s.id, s]))
  return updateSession(sessionId, (session) => {
    const round = session.rounds[roundIndex]
    if (!round || round.choice || roundIndex !== session.rounds.length - 1) {
      throw new Error('This round is no longer open')
    }
    const a = byId.get(round.aId)
    const b = byId.get(round.bId)
    if (!a || !b) throw new Error('A specimen is missing from the library')
    if (choice.kind === 'pick') {
      const [winner, loser] = choice.winnerId === a.id ? [a, b] : [b, a]
      if (winner.id !== choice.winnerId) throw new Error('Unknown design')
      session.posterior = observePreference(
        session.posterior,
        specimenFeatures(winner),
        specimenFeatures(loser),
      )
    } else if (choice.kind === 'both') {
      session.posterior = observeLiked(
        observeLiked(session.posterior, specimenFeatures(a)),
        specimenFeatures(b),
      )
    } else {
      session.posterior = observeDisliked(
        observeDisliked(session.posterior, specimenFeatures(a)),
        specimenFeatures(b),
      )
    }
    round.choice = choice
    round.decidedAt = new Date().toISOString()
    const decided = session.rounds.length
    if (decided === CONCEPTS_AFTER && session.concepts.length === 0)
      addConcepts(session)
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

/** Make a new batch of concepts from everything learned so far. */
export async function makeConcepts(sessionId: string) {
  return updateSession(sessionId, (session) => {
    if (!session.rounds.some((r) => r.choice))
      throw new Error('Make a few choices first')
    if (session.concepts.some((c) => c.status === 'pending'))
      throw new Error('Concepts are already being made')
    addConcepts(session)
    return session
  })
}

/** Make concepts if there are none yet (the person went to the reveal early). */
export async function ensureConcepts(session: Session) {
  if (session.concepts.length || !session.rounds.some((r) => r.choice))
    return session
  return makeConcepts(session.id)
}

export async function retry(sessionId: string) {
  return updateSession(sessionId, (session) => {
    delete session.contentError
    for (const c of session.concepts) {
      if (c.status === 'error') {
        c.status = 'pending'
        delete c.error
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

export async function chooseConcept(sessionId: string, conceptId: string) {
  await updateSession(sessionId, (session) => {
    const concept = session.concepts.find((c) => c.id === conceptId)
    if (concept?.status !== 'ready') throw new Error('Concept is not ready')
    session.chosenConceptId = conceptId
    delete session.brief
  })
}

export function latestConcepts(session: Session): Concept[] {
  const batch = session.concepts.at(-1)?.batch
  return session.concepts.filter((c) => c.batch === batch)
}

/** The chosen concept, or the first ready one of the latest batch. */
export function currentConcept(session: Session): Concept | undefined {
  return (
    session.concepts.find((c) => c.id === session.chosenConceptId) ??
    latestConcepts(session).find((c) => c.status === 'ready')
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
  const concept = session && currentConcept(session)
  if (!session || !concept) throw new Error('No concept to summarize yet')
  const html = await readDesignHtml(sessionId, concept.id)
  if (!html) throw new Error('Concept is missing')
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
