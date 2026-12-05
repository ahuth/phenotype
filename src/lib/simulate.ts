/**
 * Offline evaluation of comparison strategies against a synthetic user with a hidden taste. No AI
 * calls: designs are "rendered" instantly. Answers "does choosing comparisons this way find what the
 * user likes?" before spending a cent.
 *
 * The synthetic user is deliberately harder than a linear model of the genes:
 * - Interactions: some pairs of gene levels are liked or disliked together ("serif, but only on
 *   dark"). This creates local optima that hill-climbing can get stuck in.
 * - Rendering drift: the generator doesn't always deliver what was asked. Each gene may come out as
 *   a different level, and the user judges what was rendered.
 * - Observable traits: some rendered genes can be measured from the HTML (like the real app's
 *   measured CSS features), so a model that uses them learns from what the user actually saw.
 * - Execution quality: each design has its own "quirk" the genes can't see.
 * - Noise: the same user doesn't always make the same choice.
 */

import {
  GENE_KEYS,
  levelsOf,
  mutate,
  randomGenome,
  type GeneKey,
  type Genome,
} from '@/lib/genome'
import {
  observeDisliked,
  observeLiked,
  observePreference,
  priorPosterior,
} from '@/lib/preference'
import type {Choice, Design, Operation, Session} from '@/lib/session/types'
import {designFeatures, nextRound, rankDesigns} from '@/lib/strategy'

/**
 * phenotype: the real strategy. The others are baselines that exist only here:
 * naive: keep the last pick and show a random variation of it (naive iteration).
 * random: two random designs every round.
 */
export type SimMode = 'phenotype' | 'naive' | 'random'

export type SimOptions = {
  /** Probability that each gene renders as a different level than requested. */
  drift: number
  /** Number of interacting pairs of gene levels in the user's taste. */
  interactions: number
  /** Std-dev of the interaction weights (main effects have std-dev 1). */
  interactionSd: number
  /**
   * Rounds a background generation takes. A design takes ~100s to generate and a choice ~10-20s,
   * so a design bred now is ready several rounds later.
   */
  latencyRounds: number
  /** Genes whose rendered level is observable, as "measured:" traits. */
  measured: GeneKey[]
  noise: number
  quirkSd: number
}

export const defaultSimOptions: SimOptions = {
  drift: 0.15,
  interactions: 25,
  interactionSd: 1.5,
  latencyRounds: 5,
  measured: ['palette', 'typography', 'shape', 'density'],
  noise: 1,
  quirkSd: 1,
}

type SimUser = {
  interactions: {a: string; b: string; w: number}[]
  /** Best utility found by local search: our estimate of the user's ideal. */
  best: number
  /** Average utility of a random design. */
  average: number
  weights: Record<string, number>
}

function gaussian() {
  const u = 1 - Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random())
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

function makeUser(options: SimOptions): SimUser {
  const weights: Record<string, number> = {}
  for (const gene of GENE_KEYS) {
    for (const lvl of levelsOf(gene)) weights[`${gene}:${lvl}`] = gaussian()
  }
  const interactions = []
  for (let i = 0; i < options.interactions; i++) {
    const [g1, g2] = [pick(GENE_KEYS), pick(GENE_KEYS)]
    if (g1 === g2) continue
    interactions.push({
      a: `${g1}:${pick(levelsOf(g1))}`,
      b: `${g2}:${pick(levelsOf(g2))}`,
      w: gaussian() * options.interactionSd,
    })
  }
  const user: SimUser = {average: 0, best: 0, interactions, weights}
  let sum = 0
  for (let i = 0; i < 500; i++) sum += tasteUtility(user, randomGenome())
  user.average = sum / 500
  user.best = Math.max(
    ...Array.from({length: 20}, () => localOptimum(user, randomGenome())),
  )
  return user
}

/** Coordinate ascent from a start genome. Returns the utility of the local optimum it reaches. */
function localOptimum(user: SimUser, start: Genome) {
  const genome = {...start}
  let current = tasteUtility(user, genome)
  for (let improved = true; improved;) {
    improved = false
    for (const gene of GENE_KEYS) {
      for (const lvl of levelsOf(gene)) {
        const next = {...genome, [gene]: lvl}
        const u = tasteUtility(user, next)
        if (u > current + 1e-9) {
          genome[gene] = lvl
          current = u
          improved = true
        }
      }
    }
  }
  return current
}

function tasteUtility(user: SimUser, genome: Genome) {
  const features = new Set(GENE_KEYS.map((g) => `${g}:${genome[g]}`))
  let u = 0
  for (const f of features) u += user.weights[f]
  for (const {a, b, w} of user.interactions) {
    if (features.has(a) && features.has(b)) u += w
  }
  return u
}

/** How good a genome is for this user: 0 = an average random design, 1 = their ideal. */
function tasteMatch(user: SimUser, genome: Genome) {
  return (
    (tasteUtility(user, genome) - user.average) / (user.best - user.average)
  )
}

type Rendered = {genome: Genome; quirk: number}

function render(design: Design, options: SimOptions): Rendered {
  const genome = {...design.genome}
  for (const gene of GENE_KEYS) {
    if (Math.random() < options.drift) genome[gene] = pick(levelsOf(gene))
  }
  design.traits = options.measured.map((g) => `measured:${g}:${genome[g]}`)
  design.status = 'ready'
  return {genome, quirk: gaussian() * options.quirkSd}
}

function addDesign(session: Session, genome: Genome, op: Operation) {
  const design: Design = {
    createdAt: '',
    genome,
    id: `d${session.designs.length}`,
    op,
    round: session.rounds.length,
    status: 'pending',
  }
  session.designs.push(design)
  return design.id
}

function pushRound(session: Session, aId: string, bId: string) {
  session.rounds.push({
    aId,
    bId,
    flip: false,
    index: session.rounds.length,
    rationale: '',
    startedAt: '',
    strategy: 'compare',
  })
}

function randomRound(session: Session) {
  const fresh = {kind: 'fresh'} as const
  pushRound(
    session,
    addDesign(session, randomGenome(), fresh),
    addDesign(session, randomGenome(), fresh),
  )
}

/** Naive iteration: the last pick against a random variation of it. */
function naiveRound(session: Session) {
  const last = session.rounds.at(-1)
  if (!last || last.choice?.kind === 'neither') return randomRound(session)
  const keep = last.choice?.kind === 'pick' ? last.choice.winnerId : last.aId
  const parent = session.designs.find((d) => d.id === keep)!
  const child = mutate(parent.genome, 1 + Math.floor(Math.random() * 3))
  pushRound(
    session,
    keep,
    addDesign(session, child, {kind: 'mutate', parentId: keep}),
  )
}

export function simulate(
  mode: SimMode,
  rounds: number,
  options: SimOptions = defaultSimOptions,
) {
  const user = makeUser(options)
  const session: Session = {
    createdAt: '',
    designs: [],
    id: 'sim',
    model: 'sim',
    posterior: priorPosterior(),
    prompt: '',
    provider: 'sim',
    rounds: [],
    usage: [],
    userId: 'sim',
  }
  const rendered = new Map<string, Rendered>()
  const bornAt = new Map<string, number>()
  const renderPending = (round: number, only?: Set<string>) => {
    for (const d of session.designs) {
      if (!bornAt.has(d.id)) bornAt.set(d.id, round)
      const done = round - bornAt.get(d.id)! >= options.latencyRounds
      if (d.status === 'pending' && (done || only?.has(d.id)))
        rendered.set(d.id, render(d, options))
    }
  }
  const matchByRound: number[] = []
  let waits = 0
  for (let i = 0; i < rounds; i++) {
    // Designs bred a few rounds ago have finished generating by now.
    renderPending(i)
    if (mode === 'phenotype') nextRound(session)
    else if (mode === 'naive') naiveRound(session)
    else randomRound(session)
    const round = session.rounds.at(-1)!
    const waiting = session.designs.filter(
      (d) =>
        (d.id === round.aId || d.id === round.bId) && d.status === 'pending',
    )
    if (waiting.length) waits++
    // The user waits for the pair on screen; other designs keep generating in the background.
    renderPending(i, new Set([round.aId, round.bId]))

    const a = session.designs.find((d) => d.id === round.aId)!
    const b = session.designs.find((d) => d.id === round.bId)!
    const ra = rendered.get(a.id)!
    const rb = rendered.get(b.id)!
    const felt = (r: Rendered) =>
      tasteUtility(user, r.genome) + r.quirk + gaussian() * options.noise
    const pa = tasteMatch(user, ra.genome)
    const pb = tasteMatch(user, rb.genome)
    let choice: Choice
    if (pa < -0.2 && pb < -0.2) {
      choice = {kind: 'neither'}
      session.posterior = observeDisliked(
        observeDisliked(session.posterior, designFeatures(a)),
        designFeatures(b),
      )
    } else if (pa > 0.7 && pb > 0.7) {
      choice = {kind: 'both'}
      session.posterior = observeLiked(
        observeLiked(session.posterior, designFeatures(a)),
        designFeatures(b),
      )
    } else {
      const [winner, loser] = felt(ra) >= felt(rb) ? [a, b] : [b, a]
      choice = {kind: 'pick', winnerId: winner.id}
      session.posterior = observePreference(
        session.posterior,
        designFeatures(winner),
        designFeatures(loser),
      )
    }
    round.choice = choice
    const best = rankDesigns(session)[0]
    matchByRound.push(
      best ? tasteMatch(user, rendered.get(best.id)!.genome) : 0,
    )
  }
  return {generations: session.designs.length, matchByRound, waits}
}

export function compare(
  modes: SimMode[],
  trials: number,
  rounds: number,
  options: SimOptions = defaultSimOptions,
) {
  return modes.map((mode) => {
    const totals = new Array(rounds).fill(0)
    let generations = 0
    let waits = 0
    for (let t = 0; t < trials; t++) {
      const result = simulate(mode, rounds, options)
      result.matchByRound.forEach((m, i) => (totals[i] += m))
      generations += result.generations
      waits += result.waits
    }
    return {
      generationsPerSession: generations / trials,
      /** Rounds in which the user had to wait for a design to be generated. */
      waitsPerSession: waits / trials,
      match: totals.map((sum) => sum / trials),
      mode,
    }
  })
}
