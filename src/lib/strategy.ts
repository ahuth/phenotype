/**
 * Chooses what to show next. This is the "intelligence" of Phenotype, and it is entirely
 * conventional code: no AI is involved in deciding what to show, only in rendering it.
 *
 * There is no champion. A pool of designs is kept alive; each round shows the pair whose
 * outcome would teach the preference model the most, among promising designs. New designs are bred
 * in the background from what has been learned (Thompson samples, guided crossovers, pushes along
 * promising genes) plus deliberately novel ones, so the pool never collapses into one style.
 *
 * Comparing two existing designs costs nothing, and breeding runs while the user compares, so most
 * rounds don't wait for a generation.
 */

import {nanoid} from 'nanoid'
import {
  GENES,
  GENE_KEYS,
  crossover,
  diffGenes,
  featuresOf,
  genomeKey,
  levelsOf,
  mutate,
  randomGenome,
  randomInfluence,
  type GeneKey,
  type Genome,
} from '@/lib/genome'
import {cdf, thompsonGenome, utility, utilityDifference} from '@/lib/preference'
import type {Design, Operation, Session, Strategy} from '@/lib/session/types'

/** Knobs, tuned with the synthetic-user simulation (simulate.test.ts). */
export const tuning = {
  /** Designs bred up front. The first round compares the two most different. */
  seeds: 4,
  /** Keep at least this many never-shown designs ready or breeding. */
  buffer: 4,
  /** Never breed more than this many at once. */
  maxPending: 4,
  /** Active designs; beyond this the least promising shown design is retired. */
  size: 8,
  /** Pair score: weight of the pair's expected utility (compare promising designs). */
  quality: 1,
  /** Pair score: bonus per ready, never-shown design in the pair. */
  freshness: 2,
  /** Pair score: penalty per design still being generated (the user would have to wait). */
  pending: 3,
  /** Breeding: weight of a candidate's uncertainty (optimism in the face of the unknown). */
  optimism: 0.5,
  /** Breeding: bonus per gene of distance from the nearest active design. */
  diversity: 0.1,
  /** Every nth bred design is deliberately far from the whole population. */
  noveltyEvery: 5,
}

/** Every round a design took part in, as wins minus losses. Includes designs with no wins. */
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

/** What the preference model knows about a design: the genes we asked for, plus observed traits. */
export function designFeatures(design: Design): string[] {
  return [
    ...featuresOf(design.genome),
    ...(design.traits ?? []),
    ...lineage(design).map((id) => `design:${id}`),
  ]
}

/**
 * A design and its parents. Each design has its own weight for everything the genes and traits
 * miss: execution quality, and interactions ("serif, but only on dark"). Children inherit their
 * parents' weights, since mutations and crossovers are made from the parents' HTML.
 */
function lineage(design: Design): string[] {
  if (design.op.kind === 'mutate') return [design.id, design.op.parentId]
  if (design.op.kind === 'crossover') return [design.id, ...design.op.parentIds]
  return [design.id]
}

/** Designs the user has judged, best first by posterior utility. */
export function rankDesigns(session: Session): Design[] {
  const judged = record(session)
  const score = (d: Design) =>
    utility(session.posterior, designFeatures(d)).mean
  return session.designs
    .filter((d) => d.status === 'ready' && judged.has(d.id))
    .sort((a, b) => score(b) - score(a))
}

export function strategyLabel(strategy: Strategy): string {
  return {compare: 'Compare', opening: 'Opening'}[strategy]
}

type Bred = {genome: Genome; note: string; op: Operation}

function geneList(genes: GeneKey[]) {
  const labels = genes.map((g) => GENES[g].label.toLowerCase())
  if (labels.length <= 2) return labels.join(' and ')
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`
}

function active(session: Session) {
  return session.designs.filter((d) => d.status !== 'error' && !d.retired)
}

function shownIds(session: Session) {
  return new Set(session.rounds.flatMap((r) => [r.aId, r.bId]))
}

function pairKey(a: string, b: string) {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

function gaussian() {
  const u = 1 - Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random())
}

/** The genome among `count` random ones that is farthest from every existing genome. */
function farthestGenome(existing: Genome[], count = 60): Genome {
  let best = randomGenome()
  let bestDistance = -1
  for (let i = 0; i < count; i++) {
    const genome = randomGenome()
    const distance = Math.min(
      ...existing.map((g) => diffGenes(g, genome).length),
      GENE_KEYS.length,
    )
    if (distance > bestDistance) {
      best = genome
      bestDistance = distance
    }
  }
  return best
}

/** Crossover that, for each gene the parents disagree on, takes the level a sampled taste prefers. */
function guidedCrossover(
  session: Session,
  a: Design,
  b: Design,
): Genome | null {
  const differing = diffGenes(a.genome, b.genome)
  if (differing.length < 2) return null
  const child = {...a.genome}
  const {mu, v} = session.posterior
  const sample = (f: string) => (mu[f] ?? 0) + Math.sqrt(v[f] ?? 1) * gaussian()
  for (const gene of differing) {
    if (
      sample(`${gene}:${b.genome[gene]}`) > sample(`${gene}:${a.genome[gene]}`)
    )
      child[gene] = b.genome[gene]
  }
  const fromB = diffGenes(a.genome, child).length
  return fromB === 0 || fromB === differing.length
    ? crossover(a.genome, b.genome)
    : child
}

/** Push a design toward the most promising level of its k most promising genes (optimistic UCB). */
function push(session: Session, design: Design, k: number): Genome {
  const {mu, v} = session.posterior
  const steps = GENE_KEYS.map((gene) => {
    const current = mu[`${gene}:${design.genome[gene]}`] ?? 0
    let level = design.genome[gene]
    let gain = -Infinity
    for (const lvl of levelsOf(gene)) {
      if (lvl === design.genome[gene]) continue
      const f = `${gene}:${lvl}`
      const g = (mu[f] ?? 0) + Math.sqrt(v[f] ?? 1) - current
      if (g > gain) {
        gain = g
        level = lvl
      }
    }
    return {gain, gene, level}
  }).sort((a, b) => b.gain - a.gain)
  const genome = {...design.genome}
  for (const step of steps.slice(0, k)) genome[step.gene] = step.level
  return genome
}

function nearest(designs: Design[], genome: Genome) {
  let best: {design: Design; distance: number} | null = null
  for (const design of designs) {
    const distance = diffGenes(design.genome, genome).length
    if (!best || distance < best.distance) best = {design, distance}
  }
  return best
}

/** One new design for the population. */
function breed(session: Session, hint?: 'both' | 'neither'): Bred {
  const ranked = rankDesigns(session).filter((d) => !d.retired)
  const parents = active(session).filter((d) => d.status === 'ready')
  const bredSoFar = session.designs.length - tuning.seeds
  const existing = session.designs.map((d) => d.genome)

  const novel = (): Bred => {
    const influence = randomInfluence()
    return {
      genome: farthestGenome(existing),
      note: `Something different, loosely inspired by ${influence}`,
      op: {kind: 'fresh', influence},
    }
  }
  const sampled = (): Bred => {
    const genome = thompsonGenome(session.posterior)
    const near = nearest(parents, genome)
    if (near && near.distance <= 3 && near.distance > 0) {
      return {
        genome,
        note: `A plausible version of your taste, adapted from an earlier design (${geneList(diffGenes(near.design.genome, genome))})`,
        op: {kind: 'mutate', parentId: near.design.id},
      }
    }
    return {
      genome,
      note: 'A plausible version of your taste so far',
      op: {kind: 'fresh'},
    }
  }
  const crossed = (a: Design, b: Design, note: string): Bred | null => {
    const genome = guidedCrossover(session, a, b)
    return genome
      ? {genome, note, op: {kind: 'crossover', parentIds: [a.id, b.id]}}
      : null
  }
  const pushed = (): Bred | null => {
    const top = ranked[0]
    if (!top) return null
    const genome = push(session, top, 1 + Math.floor(Math.random() * 2))
    return {
      genome,
      note: `A promising design, pushed further on ${geneList(diffGenes(top.genome, genome))}`,
      op: {kind: 'mutate', parentId: top.id},
    }
  }

  if (hint === 'neither') return novel()
  if (hint === 'both') {
    const last = session.rounds.at(-1)!
    const [a, b] = [last.aId, last.bId].map((id) =>
      session.designs.find((d) => d.id === id)!,
    )
    const child = crossed(a, b, 'A hybrid of two designs you liked')
    if (child) return child
  }
  if (bredSoFar % tuning.noveltyEvery === tuning.noveltyEvery - 1)
    return novel()

  // Propose many offspring with every operator, then render only the most promising one:
  // optimistic about what we don't know yet, and rewarded for being unlike the population.
  const candidates: Bred[] = []
  for (let i = 0; i < 12; i++) candidates.push(sampled())
  const top = ranked.slice(0, 4)
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      const child = crossed(top[i], top[j], 'Crossing two of your favorites')
      if (child) candidates.push(child)
    }
  }
  for (let i = 0; i < 8; i++) {
    const child = pushed()
    if (child) candidates.push(child)
  }
  const taken = new Set(existing.map(genomeKey))
  const pool = active(session).map((d) => d.genome)
  const t = tuning
  let best: {bred: Bred; score: number} | null = null
  for (const bred of candidates) {
    if (taken.has(genomeKey(bred.genome))) continue
    const {mean, variance} = utility(session.posterior, featuresOf(bred.genome))
    const distance = Math.min(
      ...pool.map((g) => diffGenes(g, bred.genome).length),
      GENE_KEYS.length,
    )
    const score =
      mean + t.optimism * Math.sqrt(variance) + t.diversity * distance
    if (!best || score > best.score) best = {bred, score}
  }
  return best?.bred ?? novel()
}

function addDesign(session: Session, bred: Bred): Design {
  const taken = new Set(session.designs.map((d) => genomeKey(d.genome)))
  let genome = bred.genome
  for (let i = 0; taken.has(genomeKey(genome)) && i < 20; i++)
    genome = mutate(genome, 1)
  const design: Design = {
    createdAt: new Date().toISOString(),
    genome,
    id: nanoid(10),
    note: bred.note,
    op: bred.op,
    round: session.rounds.length,
    status: 'pending',
  }
  session.designs.push(design)
  return design
}

type Pair = {a: Design; b: Design; p: number; score: number}

/** The most informative comparison among promising designs that haven't been compared yet. */
function bestPair(session: Session): Pair | null {
  const pool = active(session)
  const shown = shownIds(session)
  const compared = new Set(session.rounds.map((r) => pairKey(r.aId, r.bId)))
  const t = tuning
  let best: Pair | null = null
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const [a, b] = [pool[i], pool[j]]
      if (compared.has(pairKey(a.id, b.id))) continue
      const fa = designFeatures(a)
      const fb = designFeatures(b)
      const {mean, sd} = utilityDifference(session.posterior, fa, fb)
      const p = cdf(mean / sd)
      // Expected information: large when the outcome is uncertain and the weights are too.
      const info = sd * (1 - Math.abs(2 * p - 1))
      const quality =
        (utility(session.posterior, fa).mean +
          utility(session.posterior, fb).mean) /
        2
      const isFresh = (d: Design) => d.status === 'ready' && !shown.has(d.id)
      const fresh = Number(isFresh(a)) + Number(isFresh(b))
      const pending =
        Number(a.status === 'pending') + Number(b.status === 'pending')
      const score =
        info + t.quality * quality + t.freshness * fresh - t.pending * pending
      if (!best || score > best.score) best = {a, b, p, score}
    }
  }
  return best
}

/** Retire the least promising shown designs beyond the population size. */
function cull(session: Session, keep: Set<string>) {
  const ranked = rankDesigns(session).filter((d) => !d.retired)
  while (active(session).length > tuning.size) {
    const victim = ranked.filter((d) => !keep.has(d.id)).pop()
    if (!victim) return
    victim.retired = true
    ranked.splice(ranked.indexOf(victim), 1)
  }
}

function rationale(session: Session, pair: Pair): string {
  const differing = diffGenes(pair.a.genome, pair.b.genome)
  const shown = shownIds(session)
  const odds = Math.round(Math.max(pair.p, 1 - pair.p) * 100)
  const parts = [
    `These differ in ${geneList(differing)}. The model's best guess is only ${odds}/${100 - odds}, so your pick will teach it the most.`,
  ]
  for (const d of [pair.a, pair.b]) {
    if (!shown.has(d.id) && d.note) parts.push(`New: ${d.note}.`)
  }
  return parts.join(' ')
}

/** Choose the next pair, then breed so the population stays stocked. Mutates the session. */
export function nextRound(session: Session) {
  const t = tuning
  const last = session.rounds.at(-1)
  const hint =
    last?.choice?.kind === 'both' || last?.choice?.kind === 'neither'
      ? last.choice.kind
      : undefined

  if (!last) {
    const genomes: Genome[] = []
    for (let i = 0; i < t.seeds; i++) genomes.push(farthestGenome(genomes))
    const seeds = genomes.map((genome, i) =>
      addDesign(session, {
        genome,
        note: 'An opening direction, deliberately unlike the others',
        op:
          i === t.seeds - 1
            ? {kind: 'fresh', influence: randomInfluence()}
            : {kind: 'fresh'},
      }),
    )
    pushRound(session, {a: seeds[0], b: seeds[1], p: 0.5, score: 0}, 'opening')
    return
  }

  if (hint === 'neither') {
    for (const id of [last.aId, last.bId]) {
      const d = session.designs.find((x) => x.id === id)
      if (d) d.retired = true
    }
  }
  if (hint) addDesign(session, breed(session, hint))

  let pair = bestPair(session)
  // Everything has been compared: breed until there's something new to show.
  while (!pair) {
    addDesign(session, breed(session))
    pair = bestPair(session)
  }

  const inPair = new Set([pair.a.id, pair.b.id])
  const shown = shownIds(session)
  const pendingCount = () =>
    session.designs.filter((d) => d.status === 'pending').length
  const unshown = () =>
    active(session).filter((d) => !shown.has(d.id) && !inPair.has(d.id)).length
  while (unshown() < t.buffer && pendingCount() < t.maxPending)
    addDesign(session, breed(session))
  cull(session, inPair)
  pushRound(session, pair, 'compare')
}

function pushRound(
  session: Session,
  pair: Pair,
  strategy: 'compare' | 'opening',
) {
  session.rounds.push({
    aId: pair.a.id,
    bId: pair.b.id,
    flip: Math.random() < 0.5,
    index: session.rounds.length,
    rationale:
      strategy === 'opening'
        ? 'Opening: four directions that are as different from each other as possible. Two are shown now; the others are being made.'
        : rationale(session, pair),
    startedAt: new Date().toISOString(),
    strategy,
  })
}
