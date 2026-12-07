/**
 * Offline evaluation of the elicitation strategy against synthetic users with a hidden taste. No AI
 * calls. Answers "do these comparisons reveal what the person likes?" before spending a cent.
 *
 * A synthetic user is a stand-in for a person, made of code:
 * - A hidden weight for every gene level (how much they like "serif", "dark", ...).
 * - Interactions: some pairs of levels are liked or disliked together ("serif, but only on dark").
 * - Rendering drift: each library specimen may have come out differently than its genes say, and
 *   the user judges what was rendered. Some rendered genes are observable, like the real app's
 *   measured traits.
 * - Execution quality: each specimen has its own "quirk" the genes can't see.
 * - Noise: the same user doesn't always make the same choice.
 *
 * - Product designs: from a few choices in, Phenotype designs the person's own product and mixes
 *   those designs into the comparisons. They arrive a few rounds after they're requested (generation
 *   takes a while and people choose fast), and render with drift and quirks like specimens.
 *
 * The metric is the taste match of the best of the 3 concepts Phenotype would generate from what it
 * learned: 0 = an average random design, 1 = the best design local search can find for the user.
 */

import {
  GENE_KEYS,
  levelsOf,
  randomGenome,
  type GeneKey,
  type Genome,
} from '@/lib/genome'
import {coveringGenomes, type Specimen} from '@/lib/library'
import {
  observeDisliked,
  observeLiked,
  observePreference,
  priorPosterior,
} from '@/lib/preference'
import type {Choice, Design, Session} from '@/lib/session/types'
import {
  DEFAULT_MIX,
  STRUCTURE,
  conceptLines,
  evolve,
  seedsDue,
  type ModeMix,
} from '@/lib/evolution'
import {
  conceptGenomes,
  conceptsDue,
  nextRound,
  roundFeatures,
} from '@/lib/strategy'

/**
 * phenotype: the real strategy, library and product rounds. library: library rounds only.
 * random: a random pair of unseen specimens every round.
 */
export type SimMode = 'archive' | 'library' | 'lines' | 'random'

export type SimOptions = {
  /** Archive mode: relative weights of disambiguate, explore, exploit and recombine. */
  mix: ModeMix
  /** Rounds between requesting a product design and being able to show it. */
  designLatency: number
  /** Probability that each gene of a specimen rendered as a different level than requested. */
  drift: number
  /** Number of interacting pairs of gene levels in the user's taste. */
  interactions: number
  /** Std-dev of the interaction weights (main effects have std-dev 1). */
  interactionSd: number
  /** Specimens in the library. */
  librarySize: number
  /** Genes whose rendered level is observable, as "measured:" traits. */
  measured: GeneKey[]
  noise: number
  quirkSd: number
}

export const defaultSimOptions: SimOptions = {
  mix: DEFAULT_MIX,
  designLatency: 6,
  drift: 0.15,
  interactions: 25,
  interactionSd: 1.5,
  librarySize: 50,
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

type Rendering = {quirk: number; rendered: Genome; traits: string[]}

/** How a genome came out: drifted genes, a quirk, and measured traits of what was rendered. */
function render(genome: Genome, options: SimOptions): Rendering {
  const rendered = {...genome}
  for (const gene of GENE_KEYS) {
    if (Math.random() < options.drift) rendered[gene] = pick(levelsOf(gene))
  }
  return {
    quirk: gaussian() * options.quirkSd,
    rendered,
    traits: options.measured.map((g) => `measured:${g}:${rendered[g]}`),
  }
}

/**
 * How a design of the product came out. An edit keeps what it doesn't change, mostly including its
 * execution: genes it inherits unchanged render as they did in the parent, and only changed genes can
 * drift. A crossover inherits structure from its first parent and look from its second.
 */
function renderChild(
  design: Design,
  parents: {genome: Genome; rendering: Rendering}[],
  options: SimOptions,
): Rendering {
  const fresh = render(design.genome, options)
  if (!parents.length) return fresh
  const rendered = {...fresh.rendered}
  for (const gene of GENE_KEYS) {
    const source =
      design.kind === 'crossover' && !STRUCTURE.includes(gene)
        ? parents[1]
        : parents[0]
    if (source.genome[gene] === design.genome[gene])
      rendered[gene] = source.rendering.rendered[gene]
  }
  const inherited =
    parents.reduce((sum, p) => sum + p.rendering.quirk, 0) / parents.length
  return {
    quirk: inherited * 0.7 + fresh.quirk * 0.3,
    rendered,
    traits: options.measured.map((g) => `measured:${g}:${rendered[g]}`),
  }
}

type SimSpecimen = Specimen & Rendering

/** A library like the real one: covering genomes, rendered with drift, with measured traits. */
function makeLibrary(options: SimOptions): SimSpecimen[] {
  return coveringGenomes([], options.librarySize).map((genome, i) => ({
    subject: 'dashboard',
    createdAt: '',
    genome,
    id: `s${i}`,
    model: 'sim',
    ...render(genome, options),
  }))
}

function randomRound(session: Session, library: SimSpecimen[]) {
  const shown = new Set(session.rounds.flatMap((r) => [r.aId, r.bId]))
  const unseen = library.filter((s) => !shown.has(s.id))
  const pool = unseen.length >= 2 ? unseen : library
  const a = pick(pool)
  const b = pick(pool.filter((s) => s !== a))
  session.rounds.push({
    aId: a.id,
    bId: b.id,
    flip: false,
    index: session.rounds.length,
    kind: 'library',
    rationale: '',
    startedAt: '',
  })
}

export function simulate(
  mode: SimMode,
  rounds: number,
  options: SimOptions = defaultSimOptions,
) {
  const user = makeUser(options)
  const library = makeLibrary(options)
  const byId = new Map<string, Rendering>(library.map((s) => [s.id, s]))
  const session: Session = {
    // The simulation runs a fixed number of rounds instead of ending the session.
    choiceLimit: Infinity,
    createdAt: '',
    designs: [],
    evolution: mode === 'archive' ? 'archive' : 'lines',
    formFactor: 'desktop',
    id: 'sim',
    model: 'sim',
    posterior: priorPosterior(),
    prompt: '',
    provider: 'sim',
    rounds: [],
    usage: [],
    userId: 'sim',
  }
  const readyAt = new Map<Design, number>()
  const matchByRound: number[] = []
  const bestDesignByRound: number[] = []
  for (let i = 0; i < rounds; i++) {
    for (const [design, at] of readyAt) {
      if (at > i || design.status === 'ready') continue
      const parents = (design.parentIds ?? []).map((id) => ({
        genome: session.designs.find((d) => d.id === id)!.genome,
        rendering: byId.get(id)!,
      }))
      const rendering = renderChild(design, parents, options)
      design.status = 'ready'
      design.traits = rendering.traits
      byId.set(design.id, rendering)
    }
    if (mode === 'random') randomRound(session, library)
    else nextRound(session, library)
    const round = session.rounds.at(-1)!
    const pool = round.kind === 'product' ? session.designs : library
    const [a, b] = [round.aId, round.bId].map((id) => ({
      ...pool.find((x) => x.id === id)!,
      ...byId.get(id)!,
    }))
    const felt = (s: Rendering) =>
      tasteUtility(user, s.rendered) + s.quirk + gaussian() * options.noise
    const pa = tasteMatch(user, a.rendered)
    const pb = tasteMatch(user, b.rendered)
    let choice: Choice
    if (pa < -0.2 && pb < -0.2) {
      choice = {kind: 'neither'}
      session.posterior = observeDisliked(
        observeDisliked(session.posterior, roundFeatures(round, a)),
        roundFeatures(round, b),
      )
    } else if (pa > 0.7 && pb > 0.7) {
      choice = {kind: 'both'}
      session.posterior = observeLiked(
        observeLiked(session.posterior, roundFeatures(round, a)),
        roundFeatures(round, b),
      )
    } else {
      const [winner, loser] = felt(a) >= felt(b) ? [a, b] : [b, a]
      choice = {kind: 'pick', winnerId: winner.id}
      session.posterior = observePreference(
        session.posterior,
        roundFeatures(round, winner),
        roundFeatures(round, loser),
      )
    }
    round.choice = choice
    if (mode === 'archive' || mode === 'lines') {
      const plans = [
        ...evolve(session, round, options.mix),
        ...seedsDue(session),
      ]
      plans.push(...conceptLines(session, conceptsDue(session)))
      for (const plan of plans) {
        const design: Design = {
          ...plan,
          createdAt: '',
          id: `d${session.designs.length}`,
          status: 'pending',
        }
        session.designs.push(design)
        readyAt.set(design, i + 1 + options.designLatency)
      }
    }
    // The best design of the product actually made so far (none: NaN).
    const made = session.designs.filter((d) => d.status === 'ready')
    bestDesignByRound.push(
      made.length
        ? Math.max(
            ...made.map((d) => tasteMatch(user, byId.get(d.id)!.rendered)),
          )
        : NaN,
    )
    // The person takes away the best of the concepts made from what was learned.
    matchByRound.push(
      Math.max(...conceptGenomes(session).map((g) => tasteMatch(user, g))),
    )
  }
  return {bestDesignByRound, matchByRound}
}

export function compare(
  modes: SimMode[],
  trials: number,
  rounds: number,
  options: SimOptions = defaultSimOptions,
) {
  return modes.map((mode) => {
    const match = new Array(rounds).fill(0)
    const best = new Array(rounds).fill(0)
    for (let t = 0; t < trials; t++) {
      const run = simulate(mode, rounds, options)
      run.matchByRound.forEach((m, i) => (match[i] += m / trials))
      // No design of the product yet counts as an average design (0).
      run.bestDesignByRound.forEach(
        (m, i) => (best[i] += (Number.isNaN(m) ? 0 : m) / trials),
      )
    }
    return {best, match, mode}
  })
}
