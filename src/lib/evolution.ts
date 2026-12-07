/**
 * Evolution of the person's own product, in separate lines (an "island model"), so it combines the
 * best ideas without collapsing onto one look.
 *
 * - A few choices in, several lines start from plausible styles far apart from each other.
 * - Product rounds compare the latest designs of two different lines, never two of the same line,
 *   so the person never judges near-twins.
 * - When a line wins, its design gets a child: an edit of the actual design, not a fresh one. It's
 *   either a mutation (a gene or two pushed where the model suspects the person's taste lies) or a
 *   crossover with another line (structure from one, look from the other, whichever combination
 *   the model prefers).
 * - When a line's design keeps losing, the line is retired and a newcomer replaces it: a new line far
 *   from the others. That's what keeps it out of a local optimum.
 *
 * All conventional code: the model only renders what this decides. Children are generated in the
 * background while the person keeps choosing, so nobody waits on a generation.
 */

import {
  GENES,
  GENE_KEYS,
  diffGenes,
  featuresOf,
  level,
  levelsOf,
  type GeneKey,
  type Genome,
} from '@/lib/genome'
import {thompsonGenome, utility} from '@/lib/preference'
import type {Design, DesignKind, Round, Session} from '@/lib/session/types'
import {distinctSamples, features} from '@/lib/strategy'

export const evolution = {
  /** Lines start after this many choices, so the seeds reflect a little taste. */
  seedAfter: 2,
  lines: 4,
  /** Seeds and newcomers differ from every other line in at least this many genes. */
  distance: 5,
  /** A line's design that loses this many comparisons retires the line. */
  retireAfterLosses: 2,
  /** At most this many designs of the product per session, to bound the cost. */
  maxDesigns: 16,
  /** Genes a mutation changes. */
  mutationGenes: 2,
}

/** Genes that make up a design's structure; the rest are its look. A crossover takes one of each. */
export const STRUCTURE: GeneKey[] = ['composition', 'density', 'hierarchy']

/** A design to make: everything but its id, timestamps and status. */
export type DesignPlan = Pick<
  Design,
  'change' | 'genome' | 'kind' | 'line' | 'parentIds'
>

/** The latest ready design of every line that isn't retired: what product rounds compare. */
export function heads(session: Session): Design[] {
  const latest = new Map<number, Design>()
  for (const d of session.designs) {
    if (d.status === 'ready' && d.line !== undefined) latest.set(d.line, d)
  }
  return [...latest.values()].filter((d) => !d.retired)
}

function nextLine(session: Session, plans: DesignPlan[] = []) {
  const lines = [...session.designs, ...plans].map((d) => d.line ?? -1)
  return Math.max(-1, ...lines) + 1
}

/** The starting lines, once the person has made a few choices. */
export function seedsDue(session: Session): DesignPlan[] {
  const decided = session.rounds.filter((r) => r.choice).length
  if (decided < evolution.seedAfter || session.designs.length) return []
  return distinctSamples(
    session.posterior,
    [],
    evolution.lines,
    evolution.distance,
  ).map((genome, line) => ({genome, kind: 'seed', line}))
}

/** How many comparisons a design has lost: the other was picked, or neither was. */
function losses(session: Session, design: Design) {
  return session.rounds.filter(
    (r) =>
      r.kind === 'product' &&
      (r.aId === design.id || r.bId === design.id) &&
      (r.choice?.kind === 'neither' ||
        (r.choice?.kind === 'pick' && r.choice.winnerId !== design.id)),
  ).length
}

/**
 * What a decided product round sets in motion: a child for the winning line, and a newcomer for a
 * line that keeps losing (which is retired). Mutates `session` to retire lines.
 */
export function evolve(
  session: Session,
  round: Round,
  mix: ModeMix = DEFAULT_MIX,
): DesignPlan[] {
  const choice = round.choice
  if (round.kind !== 'product' || !choice) return []
  if (session.evolution === 'archive') return planArchive(session, round, mix)
  const a = session.designs.find((d) => d.id === round.aId)
  const b = session.designs.find((d) => d.id === round.bId)
  if (!a || !b) return []
  const score = (d: Design) => utility(session.posterior, features(d)).mean
  const winners =
    choice.kind === 'pick'
      ? [choice.winnerId === a.id ? a : b]
      : choice.kind === 'both'
        ? [score(a) >= score(b) ? a : b]
        : []
  const losers =
    choice.kind === 'pick'
      ? [choice.winnerId === a.id ? b : a]
      : choice.kind === 'neither'
        ? [a, b]
        : []

  const plans: DesignPlan[] = []
  const budget = () =>
    evolution.maxDesigns - session.designs.length - plans.length
  const busy = (line?: number) =>
    session.designs.some((d) => d.line === line && d.status === 'pending')
  for (const winner of winners) {
    if (budget() > 0 && !busy(winner.line))
      plans.push(offspring(session, winner))
  }
  for (const loser of losers) {
    if (losses(session, loser) < evolution.retireAfterLosses) continue
    loser.retired = true
    if (budget() > 0) plans.push(newcomer(session, plans))
  }
  return plans
}

function describeLevels(genes: GeneKey[], genome: Genome) {
  return genes
    .map((g) => `${GENES[g].label}: ${level(g, genome[g]).label}`)
    .join(', ')
}

/** A child of a winning design: crossovers and mutations take turns, as long as there's a partner. */
function offspring(session: Session, parent: Design): DesignPlan {
  const children = session.designs.filter(
    (d) => d.kind === 'mutation' || d.kind === 'crossover',
  ).length
  const partner = heads(session)
    .filter((d) => d.line !== parent.line)
    .sort(
      (x, y) =>
        utility(session.posterior, features(y)).mean -
        utility(session.posterior, features(x)).mean,
    )[0]
  return children % 2 === 1 && partner
    ? crossover(session, parent, partner)
    : mutation(session, parent)
}

/**
 * Change a gene or two of the parent to where a plausible taste (a Thompson sample) differs from it:
 * the model's uncertainty decides what to try, so mutations explore what it's least sure of.
 */
function mutation(session: Session, parent: Design): DesignPlan {
  const sample = thompsonGenome(session.posterior)
  let genes = diffGenes(parent.genome, sample)
    .sort(() => Math.random() - 0.5)
    .slice(0, evolution.mutationGenes)
  const genome = {...parent.genome}
  if (genes.length) {
    for (const g of genes) genome[g] = sample[g]
  } else {
    // The sample agrees with the parent everywhere: change one gene at random.
    const g = GENE_KEYS[Math.floor(Math.random() * GENE_KEYS.length)]
    const others = levelsOf(g).filter((l) => l !== parent.genome[g])
    genome[g] = others[Math.floor(Math.random() * others.length)]
    genes = [g]
  }
  return {
    change: describeLevels(genes, genome),
    genome,
    kind: 'mutation',
    line: parent.line,
    parentIds: [parent.id],
  }
}

/**
 * Combine the winner with another line: its structure with the partner's look, or the partner's
 * structure with its look, whichever the model prefers. The child stays in the winner's line.
 */
function crossover(
  session: Session,
  winner: Design,
  partner: Design,
): DesignPlan {
  const mix = (structure: Genome, look: Genome) =>
    Object.fromEntries(
      GENE_KEYS.map((g) => [g, STRUCTURE.includes(g) ? structure[g] : look[g]]),
    ) as Genome
  const options = [
    {genome: mix(winner.genome, partner.genome), parents: [winner, partner]},
    {genome: mix(partner.genome, winner.genome), parents: [partner, winner]},
  ]
  const value = (g: Genome) => utility(session.posterior, featuresOf(g)).mean
  const best = value(options[0].genome) >= value(options[1].genome)
  const {genome, parents} = options[best ? 0 : 1]
  return {
    change:
      parents[0].line === undefined || parents[1].line === undefined
        ? `Structure of one favored design, look of another`
        : `Structure from line ${parents[0].line + 1}, look from line ${parents[1].line + 1}`,
    genome,
    kind: 'crossover',
    line: winner.line,
    parentIds: parents.map((p) => p.id),
  }
}

/** A new line, far from every live one, to keep exploring. */
function newcomer(session: Session, plans: DesignPlan[]): DesignPlan {
  const [genome] = distinctSamples(
    session.posterior,
    [...heads(session), ...plans].map((d) => d.genome),
    1,
    evolution.distance,
  )
  return {genome, kind: 'newcomer', line: nextLine(session, plans)}
}

/** Lines for concepts, which start their own lines so they can evolve too. */
export function conceptLines(
  session: Session,
  genomes: Genome[],
): DesignPlan[] {
  const plans: DesignPlan[] = []
  for (const genome of genomes)
    plans.push({genome, kind: 'concept', line: nextLine(session, plans)})
  return plans
}

export const DESIGN_KIND_LABELS: Record<DesignKind, string> = {
  concept: 'Concept',
  crossover: 'Combination',
  disambiguation: 'Test',
  exploration: 'Exploration',
  mutation: 'Edit',
  newcomer: 'Newcomer',
  seed: 'Starting point',
}

/*
 * Archive mode: no design dies and none becomes "the" basis. Every design of the product stays in an
 * archive the model scores; product rounds compare any two that differ enough. After each choice on
 * the product, a planner (conventional code) makes one new design in one of four modes:
 *
 * - disambiguate: the person picked A over B, and they differ in genes the model can't tell apart.
 *   Make A with the one gene the model is least sure about taken from B, and compare it with A. The
 *   answer says whether that gene decided the choice.
 * - explore: a design far from everything in the archive, to discover unknown preferences.
 * - recombine: the two best-scoring designs that are strong in different ways, combined.
 * - exploit: the best-scoring design, edited where the model suspects the person's taste lies.
 */

/**
 * Relative weights of the modes, among those that apply. In simulation (500 synthetic users, 30
 * rounds), the best design made reached 0.45 exploring only, 0.43 with this mix, and 0.40 with equal
 * weights; disambiguation made no measurable difference to learning. Exploration leads, and the other
 * modes stay in play because the simulation can't judge what live sessions can: whether an edit of a
 * design the person liked looks better than a fresh one.
 */
export type ModeMix = Record<
  'disambiguate' | 'explore' | 'exploit' | 'recombine',
  number
>

export const DEFAULT_MIX: ModeMix = {
  disambiguate: 0.15,
  explore: 0.5,
  exploit: 0.2,
  recombine: 0.15,
}

/** Archive pairs differ in at least this many genes, except a disambiguation and its parent. */
export const ARCHIVE_DISTANCE = 3

/** Ready designs, best-scoring first. */
function ranked(session: Session): Design[] {
  const score = (d: Design) => utility(session.posterior, features(d)).mean
  return session.designs
    .filter((d) => d.status === 'ready')
    .sort((x, y) => score(y) - score(x))
}

function planArchive(
  session: Session,
  round: Round,
  mix: ModeMix,
): DesignPlan[] {
  if (session.designs.length >= evolution.maxDesigns) return []
  const [best, second] = ranked(session).filter(
    (d, i, all) =>
      i === 0 || diffGenes(all[0].genome, d.genome).length >= ARCHIVE_DISTANCE,
  )
  const options: [keyof ModeMix, () => DesignPlan | null][] = [
    ['disambiguate', () => disambiguation(session, round)],
    ['explore', () => explorer(session)],
    [
      'recombine',
      () => (best && second ? crossover(session, best, second) : null),
    ],
    ['exploit', () => (best ? mutation(session, best) : null)],
  ]
  const applicable = options
    .map(([mode, make]) => ({mode, plan: make()}))
    .filter((o) => o.plan && mix[o.mode] > 0)
  const total = applicable.reduce((sum, o) => sum + mix[o.mode], 0)
  let roll = Math.random() * total
  for (const o of applicable) {
    roll -= mix[o.mode]
    if (roll <= 0) return [o.plan!]
  }
  return applicable.length ? [applicable.at(-1)!.plan!] : []
}

/**
 * After a pick between designs that differ in several genes: the winner with the one gene the model
 * is least sure decided it (the smallest standardized difference) taken from the loser.
 */
function disambiguation(session: Session, round: Round): DesignPlan | null {
  const choice = round.choice
  if (choice?.kind !== 'pick') return null
  const winner = session.designs.find((d) => d.id === choice.winnerId)
  const loserId = round.aId === choice.winnerId ? round.bId : round.aId
  const loser = session.designs.find((d) => d.id === loserId)
  if (!winner || !loser) return null
  const genes = diffGenes(winner.genome, loser.genome)
  if (genes.length < ARCHIVE_DISTANCE) return null
  const {mu, v} = session.posterior
  const doubt = (g: GeneKey) => {
    const [w, l] = [`${g}:${winner.genome[g]}`, `${g}:${loser.genome[g]}`]
    return Math.abs(mu[w] - mu[l]) / Math.sqrt(v[w] + v[l])
  }
  const gene = genes.reduce((x, y) => (doubt(y) < doubt(x) ? y : x))
  const genome = {...winner.genome, [gene]: loser.genome[gene]}
  return {
    change: describeLevels([gene], genome),
    genome,
    kind: 'disambiguation',
    parentIds: [winner.id],
  }
}

/** A design far from everything in the archive. */
function explorer(session: Session): DesignPlan {
  const [genome] = distinctSamples(
    session.posterior,
    session.designs.map((d) => d.genome),
    1,
    evolution.distance,
  )
  return {genome, kind: 'newcomer'}
}
