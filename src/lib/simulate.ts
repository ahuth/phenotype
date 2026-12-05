/**
 * Offline evaluation of comparison-selection strategies against a synthetic user with a hidden
 * taste. No AI calls: designs are "rendered" instantly. Answers "is there measurable value in
 * choosing comparisons intelligently?" before spending a cent.
 */

import {
  GENE_KEYS,
  featuresOf,
  levelsOf,
  randomGenome,
  type Genome,
} from '@/lib/genome'
import {
  observeDisliked,
  observeLiked,
  observePreference,
  priorPosterior,
} from '@/lib/preference'
import type {Choice, Mode, Session} from '@/lib/session/types'
import {applyPlan, planNextRound, rankDesigns, type Plan} from '@/lib/strategy'

export type SimMode = Mode | 'random'

type SimUser = {
  noise: number
  quirks: Map<string, number>
  quirkSd: number
  weights: Record<string, number>
}

function gaussian() {
  const u = 1 - Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random())
}

function makeUser(noise: number, quirkSd: number): SimUser {
  const weights: Record<string, number> = {}
  for (const gene of GENE_KEYS) {
    for (const lvl of levelsOf(gene)) weights[`${gene}:${lvl}`] = gaussian()
  }
  return {noise, quirks: new Map(), quirkSd, weights}
}

function genomeUtility(user: SimUser, genome: Genome) {
  return featuresOf(genome).reduce((sum, f) => sum + user.weights[f], 0)
}

/** 0 = the worst possible genome for this user, 1 = their ideal. */
function tasteMatch(user: SimUser, genome: Genome) {
  let min = 0
  let max = 0
  for (const gene of GENE_KEYS) {
    const values = levelsOf(gene).map((lvl) => user.weights[`${gene}:${lvl}`])
    min += Math.min(...values)
    max += Math.max(...values)
  }
  return (genomeUtility(user, genome) - min) / (max - min)
}

/** Felt utility of a specific rendered design: genome plus design-specific execution quality. */
function felt(user: SimUser, designId: string, genome: Genome) {
  if (!user.quirks.has(designId))
    user.quirks.set(designId, gaussian() * user.quirkSd)
  return genomeUtility(user, genome) + user.quirks.get(designId)!
}

function randomPlan(): Plan {
  const op = {kind: 'fresh'} as const
  return {
    a: {genome: randomGenome(), op},
    b: {genome: randomGenome(), op},
    rationale: '',
    strategy: 'explore',
  }
}

export function simulate(
  mode: SimMode,
  rounds: number,
  noise = 1,
  quirkSd = 1,
) {
  const user = makeUser(noise, quirkSd)
  const session: Session = {
    createdAt: '',
    designs: [],
    id: 'sim',
    mode: mode === 'random' ? 'adaptive' : mode,
    model: 'sim',
    posterior: priorPosterior(),
    prompt: '',
    provider: 'sim',
    rounds: [],
    usage: [],
    userId: 'sim',
  }
  const matchByRound: number[] = []
  let generations = 0
  for (let i = 0; i < rounds; i++) {
    const before = session.designs.length
    applyPlan(
      session,
      mode === 'random' && i > 0 ? randomPlan() : planNextRound(session),
    )
    generations += session.designs.length - before
    for (const d of session.designs) d.status = 'ready'

    const round = session.rounds.at(-1)!
    const a = session.designs.find((d) => d.id === round.aId)!
    const b = session.designs.find((d) => d.id === round.bId)!
    const ua = felt(user, a.id, a.genome) + gaussian() * user.noise
    const ub = felt(user, b.id, b.genome) + gaussian() * user.noise
    const ma = tasteMatch(user, a.genome)
    const mb = tasteMatch(user, b.genome)
    let choice: Choice
    if (ma < 0.3 && mb < 0.3) {
      choice = {kind: 'neither'}
      session.posterior = observeDisliked(
        observeDisliked(session.posterior, a.genome),
        b.genome,
      )
    } else if (ma > 0.8 && mb > 0.8) {
      choice = {kind: 'both'}
      session.posterior = observeLiked(
        observeLiked(session.posterior, a.genome),
        b.genome,
      )
    } else {
      const [winner, loser] = ua >= ub ? [a, b] : [b, a]
      choice = {kind: 'pick', winnerId: winner.id}
      session.posterior = observePreference(
        session.posterior,
        winner.genome,
        loser.genome,
      )
    }
    round.choice = choice
    const best = rankDesigns(session)[0]
    matchByRound.push(best ? tasteMatch(user, best.genome) : 0)
  }
  return {generations, matchByRound}
}

export function compare(modes: SimMode[], trials: number, rounds: number) {
  return modes.map((mode) => {
    const totals = new Array(rounds).fill(0)
    let generations = 0
    for (let t = 0; t < trials; t++) {
      const result = simulate(mode, rounds)
      result.matchByRound.forEach((m, i) => (totals[i] += m))
      generations += result.generations
    }
    return {
      generationsPerSession: generations / trials,
      match: totals.map((sum) => sum / trials),
      mode,
    }
  })
}
