import 'server-only'
import {nanoid} from 'nanoid'
import {config, extractHtml, extractJson, provider} from '@/lib/ai'
import {CompletionError, type CompletionUsage} from '@/lib/ai/types'
import type {FormFactor} from '@/lib/form-factors'
import {diffGenes, type Genome} from '@/lib/genome'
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
  ContentSchema,
  briefPrompt,
  conceptPrompt,
  contentPrompt,
  crossoverPrompt,
  designSystem,
  mutationPrompt,
  specimenPrompt,
} from '@/lib/prompts'
import {requireUser} from '@/lib/auth'
import {
  deleteStaleSessions,
  insertSession,
  loadSession,
  readDesignHtml,
  updateSession,
  writeDesignHtml,
  type SessionRef,
} from '@/lib/session/store'
import type {Choice, Design, Session, UsageEvent} from '@/lib/session/types'
import {conceptLines, evolve, seedsDue, type DesignPlan} from '@/lib/evolution'
import {
  SESSION_LENGTH,
  conceptGenomes,
  conceptsDue,
  contenders,
  decided,
  nextRound,
  rankDesigns,
  roundFeatures,
} from '@/lib/strategy'
import {observeTraits, steering} from '@/lib/traits'

/** Choices added when the person asks for more after the reveal. */
const EXTENSION = 10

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
  return loadSession({id, userId: await requireUser()})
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
    choiceLimit: SESSION_LENGTH,
    createdAt: new Date().toISOString(),
    designs: [],
    evolution: 'archive',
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

/** Prepare the session's screen content once, sharing one job between concurrent callers. */
function ensureContent(ref: SessionRef): Promise<boolean> {
  let job = runtime.contentJobs.get(ref.id)
  if (!job) {
    job = prepareContent(ref).finally(() => runtime.contentJobs.delete(ref.id))
    runtime.contentJobs.set(ref.id, job)
  }
  return job
}

async function prepareContent(ref: SessionRef): Promise<boolean> {
  const session = await loadSession(ref)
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
    await updateSession(ref, (s) => {
      s.content = content
      s.usage.push(usageEvent(usage, 'content', {}))
    })
    return true
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await updateSession(ref, (s) => {
      s.contentError = message
      if (error instanceof CompletionError)
        s.usage.push(usageEvent(error.usage, 'content', {error: message}))
    })
    return false
  }
}

/**
 * Seeds, newcomers and older explorations are styles to judge, like library specimens. Mutations and
 * crossovers edit their parents' actual HTML. Concepts are also told what was learned.
 */
async function designPrompt(
  ref: SessionRef,
  session: Session,
  design: Design,
): Promise<string> {
  const content = session.content!
  const parents = await Promise.all(
    (design.parentIds ?? []).map(async (id) => {
      const html = await readDesignHtml(ref, id)
      if (!html) throw new Error('A parent design is missing')
      return {
        genome: session.designs.find((d) => d.id === id)!.genome,
        html,
      }
    }),
  )
  if (design.kind === 'mutation' || design.kind === 'disambiguation') {
    const [parent] = parents
    return mutationPrompt(
      parent.html,
      diffGenes(parent.genome, design.genome).map((g) => [g, design.genome[g]]),
    )
  }
  if (design.kind === 'crossover')
    return crossoverPrompt(parents[0].html, parents[1].html)
  if (design.kind === 'concept')
    return conceptPrompt(
      content,
      design.genome,
      steering(traitInsights(session.posterior)),
      insights(session.posterior),
    )
  return specimenPrompt(content, design.genome)
}

async function generateDesign(ref: SessionRef, designId: string) {
  if (runtime.inflight.has(designId)) return
  runtime.inflight.add(designId)
  try {
    const session = await loadSession(ref)
    const design = session?.designs.find((d) => d.id === designId)
    if (!session?.content || !design) throw new Error('Session is not ready')
    const {text, usage} = await provider.complete({
      effort: config.designEffort,
      maxTokens: 32000,
      model: session.model,
      prompt: await designPrompt(ref, session, design),
      system: designSystem(session.formFactor),
    })
    const html = extractHtml(text)
    if (!/<\/html>/i.test(html))
      throw new CompletionError('Response was not an HTML document', usage)
    await writeDesignHtml(ref, designId, html)
    await updateSession(ref, (s) => {
      const d = s.designs.find((x) => x.id === designId)!
      d.status = 'ready'
      d.traits = observeTraits(html)
      s.usage.push(usageEvent(usage, 'design', {designId}))
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    await updateSession(ref, (s) => {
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
export async function runPending(ref: SessionRef) {
  if (!(await ensureContent(ref))) return
  const session = await loadSession(ref)
  if (!session) return
  const pending = session.designs.filter(
    (d) => d.status === 'pending' && !runtime.inflight.has(d.id),
  )
  await Promise.all(pending.map((d) => generateDesign(ref, d.id)))
}

/** True if something is pending that no one is working on (e.g. after a server restart). */
export function hasStalledWork(session: Session) {
  if (runtime.contentJobs.has(session.id)) return false
  if (!session.content && !session.contentError) return true
  return session.designs.some(
    (d) => d.status === 'pending' && !runtime.inflight.has(d.id),
  )
}

function addDesigns(session: Session, plans: DesignPlan[]) {
  for (const plan of plans) {
    session.designs.push({
      ...plan,
      createdAt: new Date().toISOString(),
      id: nanoid(10),
      status: 'pending',
    })
  }
}

export async function choose(
  ref: SessionRef,
  roundIndex: number,
  choice: Choice,
) {
  const current = await loadSession(ref)
  if (!current) throw new Error('Session not found')
  const {specimens} = await loadLibrary(current.formFactor)
  return updateSession(ref, (session) => {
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
        roundFeatures(round, winner),
        roundFeatures(round, loser),
      )
    } else if (choice.kind === 'both') {
      session.posterior = observeLiked(
        observeLiked(session.posterior, roundFeatures(round, a)),
        roundFeatures(round, b),
      )
    } else {
      session.posterior = observeDisliked(
        observeDisliked(session.posterior, roundFeatures(round, a)),
        roundFeatures(round, b),
      )
    }
    round.choice = choice
    round.decidedAt = new Date().toISOString()
    addDesigns(session, [
      ...evolve(session, round),
      ...seedsDue(session),
      ...conceptLines(session, conceptsDue(session)),
    ])
    nextRound(session, specimens)
    console.log({
      action: 'session.choose',
      status: 'ok',
      sessionId: ref.id,
      round: roundIndex,
      choice: choice.kind,
    })
    return session
  })
}

/** Make new concepts from everything learned so far. */
export async function makeConcepts(ref: SessionRef) {
  return updateSession(ref, (session) => {
    if (!session.rounds.some((r) => r.choice))
      throw new Error('Make a few choices first')
    if (
      session.designs.some(
        (d) => d.kind === 'concept' && d.status === 'pending',
      )
    )
      throw new Error('Concepts are already being made')
    addDesigns(session, conceptLines(session, conceptGenomes(session)))
    delete session.chosenDesignId
    delete session.brief
    return session
  })
}

/** Make concepts if the product has no designs yet (the person went to the reveal very early). */
export async function ensureConcepts(session: Session) {
  if (session.designs.length || !session.rounds.some((r) => r.choice))
    return session
  return makeConcepts(session)
}

/** Ten more choices, after the session ended. */
export async function extend(ref: SessionRef) {
  const current = await loadSession(ref)
  if (!current) throw new Error('Session not found')
  const {specimens} = await loadLibrary(current.formFactor)
  return updateSession(ref, (session) => {
    session.choiceLimit = decided(session) + EXTENSION
    const last = session.rounds.at(-1)
    if (!last || last.choice) nextRound(session, specimens)
    return session
  })
}

export async function retry(ref: SessionRef) {
  return updateSession(ref, (session) => {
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

export async function rate(ref: SessionRef, rating: number) {
  await updateSession(ref, (session) => {
    session.rating = Math.max(1, Math.min(5, Math.round(rating)))
  })
}

export async function chooseDesign(ref: SessionRef, designId: string) {
  await updateSession(ref, (session) => {
    const design = session.designs.find((d) => d.id === designId)
    if (design?.status !== 'ready') throw new Error('Design is not ready')
    session.chosenDesignId = designId
    delete session.brief
  })
}

/**
 * The designs of the person's product shown at the reveal: the latest designs of the lines the model
 * ranks best, then concepts in progress (or anything in progress, if nothing is ready yet).
 */
export function revealedDesigns(session: Session, count = 3): Design[] {
  const live = new Set(contenders(session))
  const top = rankDesigns(session).filter((d) => live.has(d))
  const pending = session.designs.filter(
    (d) => d.status !== 'ready' && (d.kind === 'concept' || !top.length),
  )
  return [...top.slice(0, count), ...pending]
}

/** The chosen design, or the one the model ranks best. */
export function currentDesign(session: Session): Design | undefined {
  return (
    session.designs.find((d) => d.id === session.chosenDesignId) ??
    revealedDesigns(session).find((d) => d.status === 'ready')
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

export async function writeBrief(ref: SessionRef) {
  const session = await loadSession(ref)
  const design = session && currentDesign(session)
  if (!session || !design) throw new Error('No design to summarize yet')
  const html = await readDesignHtml(ref, design.id)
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
    await updateSession(ref, (s) => {
      s.brief = text.trim()
      s.usage.push(usageEvent(usage, 'brief', {}))
    })
  } catch (error) {
    if (error instanceof CompletionError) {
      await updateSession(ref, (s) => {
        s.usage.push(usageEvent(error.usage, 'brief', {error: error.message}))
      })
    }
    throw error
  }
}
