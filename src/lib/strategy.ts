/**
 * Chooses what to show next. This is the "intelligence" of Phenotype, and it is entirely
 * conventional code: no AI is involved in deciding what to show.
 *
 * Elicitation, not evolution: every round compares two specimens from a fixed library of design
 * languages, chosen to test the model's current hypotheses about the person's taste. The pairs
 * don't converge or get more similar over time; what converges is the model's picture of the
 * person. Concepts for their own product are generated from that picture at the end.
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
import type {Session} from '@/lib/session/types'

/** What the preference model knows about a specimen: the genes it was made from, plus traits. */
export function specimenFeatures(specimen: Specimen): string[] {
  return [...featuresOf(specimen.genome), ...specimen.traits]
}

function pairKey(a: string, b: string) {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

function geneList(genes: GeneKey[]) {
  const labels = genes.map((g) => GENES[g].label.toLowerCase())
  if (labels.length <= 2) return labels.join(' and ')
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`
}

type Pair = {a: Specimen; b: Specimen; p: number}

/** The most informative comparison that hasn't been made yet. */
export function bestPair(session: Session, specimens: Specimen[]): Pair | null {
  const shown = new Set(session.rounds.flatMap((r) => [r.aId, r.bId]))
  const compared = new Set(session.rounds.map((r) => pairKey(r.aId, r.bId)))
  // Never show a specimen twice while there are unseen ones to show instead.
  const unseen = specimens.filter((s) => !shown.has(s.id))
  const pool = unseen.length >= 2 ? unseen : specimens
  const features = new Map(pool.map((s) => [s.id, specimenFeatures(s)]))
  let best: (Pair & {score: number}) | null = null
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const [a, b] = [pool[i], pool[j]]
      if (compared.has(pairKey(a.id, b.id))) continue
      const {mean, sd} = utilityDifference(
        session.posterior,
        features.get(a.id)!,
        features.get(b.id)!,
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

/** Add the next round to the session. Returns false if the library has nothing left to compare. */
export function nextRound(session: Session, specimens: Specimen[]): boolean {
  const pair = bestPair(session, specimens)
  if (!pair) return false
  const differing = diffGenes(pair.a.genome, pair.b.genome)
  const odds = Math.round(Math.max(pair.p, 1 - pair.p) * 100)
  session.rounds.push({
    aId: pair.a.id,
    bId: pair.b.id,
    flip: Math.random() < 0.5,
    index: session.rounds.length,
    rationale: session.rounds.length
      ? `These differ in ${geneList(differing)}. The model's best guess is ${odds}/${100 - odds}, so your pick tests what it's least sure about.`
      : `Two design languages that are as different as possible, to find out roughly where your taste lives.`,
    startedAt: new Date().toISOString(),
  })
  return true
}

/** Specimens the person has judged, best first by what the model has learned. */
export function rankSpecimens(
  session: Session,
  specimens: Specimen[],
): Specimen[] {
  const judged = new Set(
    session.rounds.filter((r) => r.choice).flatMap((r) => [r.aId, r.bId]),
  )
  const score = (s: Specimen) =>
    utility(session.posterior, specimenFeatures(s)).mean
  return specimens
    .filter((s) => judged.has(s.id))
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

/**
 * Genomes for concepts: the model's best guess, then plausible alternatives (Thompson samples)
 * that differ from the others enough to be distinct interpretations of the same taste.
 */
export function conceptGenomes(posterior: Posterior, count: number): Genome[] {
  const out = [bestGenome(posterior)]
  while (out.length < count) {
    let best: {genome: Genome; distance: number} | null = null
    for (let i = 0; i < 40; i++) {
      const genome = thompsonGenome(posterior)
      const distance = Math.min(...out.map((g) => diffGenes(g, genome).length))
      if (!best || distance > best.distance) best = {genome, distance}
      if (distance >= 3) break
    }
    out.push(best!.genome)
  }
  return out
}
