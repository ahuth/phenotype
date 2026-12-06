/**
 * Chooses what to show next. This is the "intelligence" of Phenotype, and it is entirely
 * conventional code: no AI is involved in deciding what to show.
 *
 * Elicitation, not evolution. Early rounds compare specimens from a fixed library of design
 * languages: instant, free and broad. After a few choices, versions of the person's own product are
 * designed in the background in plausible but varied styles; once ready, rounds alternate between
 * the library and the product. Every choice teaches the same model, and what converges is its
 * picture of the person, not the designs shown.
 *
 * The hypotheses are the preference model's weights (see preference.ts): one per gene level and
 * observed trait, each with an uncertainty. The most informative pair is the one whose outcome
 * the model can't predict, on the features it's least sure about.
 */

import {
  GENES,
  GENE_KEYS,
  diffGenes,
  featuresOf,
  levelsOf,
  type GeneKey,
  type Genome,
} from '@/lib/genome'
import type {Specimen} from '@/lib/library'
import {
  cdf,
  thompsonGenome,
  utility,
  utilityDifference,
  type Posterior,
} from '@/lib/preference'
import type {Design, DesignKind, RoundKind, Session} from '@/lib/session/types'

/** When designs of the person's own product are made. */
export const schedule = {
  /** After this many choices, design the product in several plausible, varied styles. */
  explorationsAfter: 4,
  explorations: 6,
  /** After this many choices, design concepts: the best guess and alternatives. */
  conceptsAfter: 12,
  concepts: 3,
}

type Item = {features: string[]; genome: Genome; id: string}

/** What the preference model knows about a design: the genes it was made from, plus traits. */
export function features(item: {genome: Genome; traits?: string[]}): string[] {
  return [...featuresOf(item.genome), ...(item.traits ?? [])]
}

function item(x: {genome: Genome; id: string; traits?: string[]}): Item {
  return {features: features(x), genome: x.genome, id: x.id}
}

function pairKey(a: string, b: string) {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

function geneList(genes: GeneKey[]) {
  const labels = genes.map((g) => GENES[g].label.toLowerCase())
  if (labels.length <= 2) return labels.join(' and ')
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`
}

type Pair = {a: Item; b: Item; p: number}

/** The most informative comparison among `items` that hasn't been made yet. */
function bestPair(session: Session, items: Item[]): Pair | null {
  const shown = new Set(session.rounds.flatMap((r) => [r.aId, r.bId]))
  const compared = new Set(session.rounds.map((r) => pairKey(r.aId, r.bId)))
  // Never show a design twice while there are unseen ones to show instead.
  const unseen = items.filter((s) => !shown.has(s.id))
  const pool = unseen.length >= 2 ? unseen : items
  let best: (Pair & {score: number}) | null = null
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const [a, b] = [pool[i], pool[j]]
      if (compared.has(pairKey(a.id, b.id))) continue
      const {mean, sd} = utilityDifference(
        session.posterior,
        a.features,
        b.features,
      )
      const p = cdf(mean / sd)
      // Expected information: large when the outcome is a coin flip and the weights involved are
      // uncertain. Small random jitter breaks ties between equally informative pairs.
      const score = sd * (1 - Math.abs(2 * p - 1)) + Math.random() * 0.01
      if (!best || score > best.score) best = {a, b, p, score}
    }
  }
  return best
}

/**
 * Add the next round to the session: alternate between the library and the person's own product
 * once product designs are ready. Returns false if there's nothing left to compare.
 */
export function nextRound(session: Session, specimens: Specimen[]): boolean {
  const ready = session.designs.filter((d) => d.status === 'ready')
  const library = bestPair(session, specimens.map(item))
  const product = ready.length >= 2 ? bestPair(session, ready.map(item)) : null
  const last = session.rounds.at(-1)?.kind
  const kind: RoundKind | null =
    product && (last !== 'product' || !library)
      ? 'product'
      : library
        ? 'library'
        : null
  if (!kind) return false
  const pair = (kind === 'product' ? product : library)!
  const differing = geneList(diffGenes(pair.a.genome, pair.b.genome))
  const odds = Math.round(Math.max(pair.p, 1 - pair.p) * 100)
  const guess = `The model's best guess is ${odds}/${100 - odds}, so your pick tests what it's least sure about.`
  session.rounds.push({
    aId: pair.a.id,
    bId: pair.b.id,
    flip: Math.random() < 0.5,
    index: session.rounds.length,
    kind,
    rationale:
      kind === 'product'
        ? `Two versions of your product, in styles that fit your choices so far. They differ in ${differing}. ${guess}`
        : session.rounds.length
          ? `Two design languages from the library. They differ in ${differing}. ${guess}`
          : `Two design languages that are as different as possible, to find out roughly where your taste lives.`,
    startedAt: new Date().toISOString(),
  })
  return true
}

/** Designs of the person's product to start making now, given how many choices they've made. */
export function designsDue(
  session: Session,
): {genome: Genome; kind: DesignKind}[] {
  const decided = session.rounds.filter((r) => r.choice).length
  const has = (kind: DesignKind) => session.designs.some((d) => d.kind === kind)
  if (decided >= schedule.conceptsAfter && !has('concept'))
    return conceptGenomes(session).map((genome) => ({genome, kind: 'concept'}))
  if (decided >= schedule.explorationsAfter && !has('exploration'))
    return distinctSamples(session.posterior, [], schedule.explorations, 4).map(
      (genome) => ({genome, kind: 'exploration'}),
    )
  return []
}

/** Library specimens the person has judged, best first by what the model has learned. */
export function rankSpecimens(
  session: Session,
  specimens: Specimen[],
): Specimen[] {
  const judged = new Set(
    session.rounds
      .filter((r) => r.choice && r.kind !== 'product')
      .flatMap((r) => [r.aId, r.bId]),
  )
  const score = (s: Specimen) => utility(session.posterior, features(s)).mean
  return specimens
    .filter((s) => judged.has(s.id))
    .sort((a, b) => score(b) - score(a))
}

/** Ready designs of the person's product, best first by what the model has learned. */
export function rankDesigns(session: Session): Design[] {
  const score = (d: Design) => utility(session.posterior, features(d)).mean
  return session.designs
    .filter((d) => d.status === 'ready')
    .sort((a, b) => score(b) - score(a))
}

/** The genome the model thinks the person likes most: the best level of every gene. */
export function bestGenome(posterior: Posterior): Genome {
  return Object.fromEntries(
    GENE_KEYS.map((gene) => {
      const levels = levelsOf(gene)
      const mean = (lvl: string) => posterior.mu[`${gene}:${lvl}`] ?? 0
      return [gene, levels.reduce((a, b) => (mean(b) > mean(a) ? b : a))]
    }),
  ) as Genome
}

/** Plausible tastes (Thompson samples) that differ from each other and from `existing`. */
function distinctSamples(
  posterior: Posterior,
  existing: Genome[],
  count: number,
  minDistance: number,
): Genome[] {
  const out: Genome[] = []
  while (out.length < count) {
    const others = [...existing, ...out]
    let best: {genome: Genome; distance: number} | null = null
    for (let i = 0; i < 40; i++) {
      const genome = thompsonGenome(posterior)
      const distance = Math.min(
        ...others.map((g) => diffGenes(g, genome).length),
        GENE_KEYS.length,
      )
      if (!best || distance > best.distance) best = {genome, distance}
      if (distance >= minDistance) break
    }
    out.push(best!.genome)
  }
  return out
}

/**
 * Genomes for concepts: the model's best guess, then plausible alternatives that differ from it and
 * from the product designs already made, so they're distinct interpretations of the same taste.
 */
export function conceptGenomes(session: Session): Genome[] {
  const guess = bestGenome(session.posterior)
  return [
    guess,
    ...distinctSamples(
      session.posterior,
      [guess, ...session.designs.map((d) => d.genome)],
      schedule.concepts - 1,
      3,
    ),
  ]
}
