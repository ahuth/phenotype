/**
 * Chooses the next comparison. This is the "intelligence" of Phenotype, and it is entirely
 * conventional code: no AI is involved in deciding what to show, only in rendering it.
 *
 * Every round is champion vs. challenger whenever possible, which means one generation per round
 * instead of two (the champion's HTML is reused), like an eye exam's "1 or 2?".
 */

import {nanoid} from 'nanoid'
import {
  GENES,
  GENE_KEYS,
  levelsOf,
  crossover,
  describeChange,
  diffGenes,
  genomeKey,
  mutate,
  oppositeGenome,
  randomGenome,
  randomInfluence,
  type GeneKey,
  type Genome,
} from '@/lib/genome'
import {
  probabilityPrefers,
  thompsonGenome,
  utility,
  utilityDifference,
} from '@/lib/preference'
import type {Design, Operation, Session, Strategy} from '@/lib/session/types'

type NewDesign = {genome: Genome; op: Operation}

export type Slot = {existingId: string} | NewDesign

export type Plan = {a: Slot; b: Slot; rationale: string; strategy: Strategy}

/**
 * Knobs, tuned with the synthetic-user simulation (simulate.test.ts). Disambiguation and wildcards
 * cost a little in simulation, but the simulation can't see what they're for: attributing a
 * preference after a highly confounded pick, and escaping the generic aesthetic.
 */
export const tuning = {
  disambiguate: true,
  /** Only disambiguate a pick between designs that differed on at least this many genes. */
  disambiguateMinGenes: 5,
  kappaDecay: 0.12,
  kappaMin: 0.4,
  kappaStart: 1.6,
  optimistic: true,
  optimisticKappa: 1,
  wildcardEvery: 8,
  /** Extra rank for designs by their own win record, beyond what their genes predict. */
  winBonus: 0,
}

/** Wins minus losses for each design, from decided rounds. Design-specific evidence the genome misses. */
function record(session: Session): Map<string, number> {
  const out = new Map<string, number>()
  const bump = (id: string, n: number) => out.set(id, (out.get(id) ?? 0) + n)
  for (const round of session.rounds) {
    const choice = round.choice
    if (!choice) continue
    if (choice.kind === 'pick') {
      bump(choice.winnerId, 1)
      bump(choice.winnerId === round.aId ? round.bId : round.aId, -1)
    } else {
      const n = choice.kind === 'both' ? 0.5 : -1
      bump(round.aId, n)
      bump(round.bId, n)
    }
  }
  return out
}

/** Shown designs ranked by posterior utility plus their own win record. */
export function rankDesigns(session: Session): Design[] {
  const wins = record(session)
  const shown = session.designs.filter(
    (d) => d.status === 'ready' && wins.has(d.id),
  )
  const score = (d: Design) =>
    utility(session.posterior, d.genome).mean +
    tuning.winBonus * wins.get(d.id)!
  return shown.sort((a, b) => score(b) - score(a))
}

function fresh(genome: Genome, influence?: string): NewDesign {
  return {genome, op: {kind: 'fresh', influence}}
}

function geneList(genes: GeneKey[]) {
  const labels = genes.map((g) => GENES[g].label.toLowerCase())
  if (labels.length <= 2) return labels.join(' and ')
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`
}

function opening(): Plan {
  const a = randomGenome()
  return {
    a: fresh(a),
    b: fresh(oppositeGenome(a)),
    rationale:
      'Opening: two interpretations that differ on every gene, to find out roughly where in the design space you live.',
    strategy: 'opening',
  }
}

function explore(session: Session): Plan {
  const a = thompsonGenome(session.posterior)
  return {
    a: fresh(a),
    b: fresh(oppositeGenome(a), randomInfluence()),
    rationale:
      'You rejected both, so this round starts over: one design drawn from what we think you like, one deliberately far from it.',
    strategy: 'explore',
  }
}

function naive(session: Session, last: Session['rounds'][number]): Plan {
  const choice = last.choice!
  if (choice.kind === 'neither') return {...opening(), strategy: 'naive'}
  const champion = choice.kind === 'pick' ? choice.winnerId : last.aId
  const genome = session.designs.find((d) => d.id === champion)!.genome
  const child = mutate(genome, 1 + Math.floor(Math.random() * 3))
  return {
    a: {existingId: champion},
    b: {genome: child, op: {kind: 'mutate', parentId: champion}},
    rationale: `Baseline mode: a random variation of your last pick (${geneList(diffGenes(genome, child))}).`,
    strategy: 'naive',
  }
}

function disambiguate(
  session: Session,
  winner: Design,
  loser: Design,
): Plan | null {
  const differing = diffGenes(winner.genome, loser.genome)
  if (differing.length < tuning.disambiguateMinGenes) return null
  // Swap back the gene whose influence we are least sure about: the single-gene swap whose outcome
  // is closest to a coin flip, weighted by how uncertain the weights are.
  let best: {gene: GeneKey; score: number; genome: Genome} | null = null
  for (const gene of differing) {
    const genome = {...winner.genome, [gene]: loser.genome[gene]}
    const p = probabilityPrefers(session.posterior, winner.genome, genome)
    const {sd} = utilityDifference(session.posterior, winner.genome, genome)
    const score = sd * (1 - Math.abs(2 * p - 1))
    if (!best || score > best.score) best = {gene, score, genome}
  }
  if (!best) return null
  return {
    a: {existingId: winner.id},
    b: {genome: best.genome, op: {kind: 'mutate', parentId: winner.id}},
    rationale: `Your last pick differed in ${differing.length} ways. Was it the ${GENES[best.gene].label.toLowerCase()}? Same design, only ${describeChange(best.gene, winner.genome[best.gene], loser.genome[best.gene])}.`,
    strategy: 'disambiguate',
  }
}

function hybrid(session: Session, a: Design, b: Design): Plan | null {
  const child = crossover(a.genome, b.genome)
  if (!child) return null
  const [keep, other] =
    utility(session.posterior, a.genome).mean >=
    utility(session.posterior, b.genome).mean
      ? [a, b]
      : [b, a]
  const fromOther = diffGenes(keep.genome, child)
  return {
    a: {existingId: keep.id},
    b: {genome: child, op: {kind: 'crossover', parentIds: [keep.id, other.id]}},
    rationale: `You liked both, so this is a hybrid: the stronger one, borrowing ${geneList(fromOther)} from the other.`,
    strategy: 'crossover',
  }
}

function wildcard(session: Session, champion: Design): Plan {
  const genome = mutate(thompsonGenome(session.posterior), 3)
  const influence = randomInfluence()
  return {
    a: {existingId: champion.id},
    b: fresh(genome, influence),
    rationale: `Wildcard: challenging the current favorite with something you probably wouldn't have asked for, loosely inspired by ${influence}.`,
    strategy: 'wildcard',
  }
}

function evolve(session: Session, ranked: Design[]): Plan {
  const champion = ranked[0]
  const runnerUp = ranked[1]
  const shown = new Set(session.designs.map((d) => genomeKey(d.genome)))
  const candidates: NewDesign[] = []
  const fromChampion = (genome: Genome): NewDesign => ({
    genome,
    op: {kind: 'mutate', parentId: champion.id},
  })
  for (let i = 0; i < 12; i++)
    candidates.push(fromChampion(mutate(champion.genome, 1)))
  for (let i = 0; i < 12; i++)
    candidates.push(fromChampion(mutate(champion.genome, 2)))
  for (let i = 0; i < 6; i++)
    candidates.push(fromChampion(mutate(champion.genome, 3)))
  for (let i = 0; i < 10; i++) {
    const genome = thompsonGenome(session.posterior)
    candidates.push(
      diffGenes(champion.genome, genome).length <= 4
        ? fromChampion(genome)
        : fresh(genome),
    )
  }
  if (tuning.optimistic) {
    // Optimistic steps: move the champion toward the most promising level of its k most promising
    // genes (coordinate-wise upper confidence bound).
    const kappaStep = tuning.optimisticKappa
    const steps = GENE_KEYS.map((gene) => {
      const current = session.posterior.mu[`${gene}:${champion.genome[gene]}`]
      let bestLevel = champion.genome[gene]
      let bestGain = -Infinity
      for (const lvl of levelsOf(gene)) {
        if (lvl === champion.genome[gene]) continue
        const f = `${gene}:${lvl}`
        const gain =
          session.posterior.mu[f] +
          kappaStep * Math.sqrt(session.posterior.v[f]) -
          current
        if (gain > bestGain) {
          bestGain = gain
          bestLevel = lvl
        }
      }
      return {gain: bestGain, gene, level: bestLevel}
    }).sort((a, b) => b.gain - a.gain)
    for (let k = 1; k <= 3; k++) {
      const genome = {...champion.genome}
      for (const step of steps.slice(0, k)) genome[step.gene] = step.level
      candidates.push(fromChampion(genome))
    }
  }
  if (runnerUp) {
    for (let i = 0; i < 4; i++) {
      const child = crossover(champion.genome, runnerUp.genome)
      if (child) {
        candidates.push({
          genome: child,
          op: {kind: 'crossover', parentIds: [champion.id, runnerUp.id]},
        })
      }
    }
  }

  // Upper confidence bound on beating the champion. Early on we favor uncertain challengers
  // (learning); later we favor likely improvements (refinement).
  const decided = session.rounds.filter((r) => r.choice).length
  const kappa = Math.max(
    tuning.kappaMin,
    tuning.kappaStart - tuning.kappaDecay * decided,
  )
  let best: {slot: NewDesign; score: number} | null = null
  for (const slot of candidates) {
    if (shown.has(genomeKey(slot.genome))) continue
    if (diffGenes(champion.genome, slot.genome).length === 0) continue
    const {mean, sd} = utilityDifference(
      session.posterior,
      slot.genome,
      champion.genome,
    )
    const score = mean + kappa * sd
    if (!best || score > best.score) best = {slot, score}
  }
  if (!best) return wildcard(session, champion)

  const changed = diffGenes(champion.genome, best.slot.genome)
  const p = Math.round(
    probabilityPrefers(session.posterior, best.slot.genome, champion.genome) *
      100,
  )
  const strategy: Strategy =
    best.slot.op.kind === 'crossover'
      ? 'crossover'
      : changed.length === 1
        ? 'refine'
        : 'evolve'
  const what =
    changed.length === 1
      ? describeChange(
          changed[0],
          champion.genome[changed[0]],
          best.slot.genome[changed[0]],
        )
      : `changing ${geneList(changed)}`
  return {
    a: {existingId: champion.id},
    b: best.slot,
    rationale: `${strategy === 'crossover' ? 'Crossing your two favorites' : 'Challenging your favorite'}: ${what}. The model gives the challenger a ${p}% chance.`,
    strategy,
  }
}

/** Turn a plan into a round, creating pending designs for anything that needs generating. */
export function applyPlan(session: Session, plan: Plan) {
  const index = session.rounds.length
  const resolve = (slot: Plan['a']) => {
    if ('existingId' in slot) return slot.existingId
    const design: Design = {
      createdAt: new Date().toISOString(),
      genome: slot.genome,
      id: nanoid(10),
      op: slot.op,
      round: index,
      status: 'pending',
    }
    session.designs.push(design)
    return design.id
  }
  session.rounds.push({
    aId: resolve(plan.a),
    bId: resolve(plan.b),
    flip: Math.random() < 0.5,
    index,
    rationale: plan.rationale,
    startedAt: new Date().toISOString(),
    strategy: plan.strategy,
  })
}

export function planNextRound(session: Session): Plan {
  const decided = session.rounds.filter((r) => r.choice)
  const last = decided.at(-1)
  if (!last) return opening()
  if (session.mode === 'naive') return naive(session, last)

  const choice = last.choice!
  const ranked = rankDesigns(session)
  if (choice.kind === 'neither' || ranked.length === 0) return explore(session)

  const a = session.designs.find((d) => d.id === last.aId)!
  const b = session.designs.find((d) => d.id === last.bId)!
  if (choice.kind === 'both') {
    const plan = hybrid(session, a, b)
    if (plan) return plan
  }
  if (
    tuning.wildcardEvery > 0 &&
    decided.length % tuning.wildcardEvery === tuning.wildcardEvery - 1
  )
    return wildcard(session, ranked[0])
  if (
    tuning.disambiguate &&
    choice.kind === 'pick' &&
    last.strategy !== 'disambiguate'
  ) {
    const [winner, loser] = choice.winnerId === a.id ? [a, b] : [b, a]
    // Only worth it if the winner is still the frontrunner; otherwise we'd be studying a has-been.
    if (winner.id === ranked[0].id) {
      const plan = disambiguate(session, winner, loser)
      if (plan) return plan
    }
  }
  return evolve(session, ranked)
}

export function strategyLabel(strategy: Strategy): string {
  return {
    crossover: 'Crossover',
    disambiguate: 'Disambiguate',
    evolve: 'Evolve',
    explore: 'Explore',
    naive: 'Baseline',
    opening: 'Opening',
    refine: 'Refine',
    wildcard: 'Wildcard',
  }[strategy]
}
