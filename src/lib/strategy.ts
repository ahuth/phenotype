/**
 * Chooses what to show next. This is the "intelligence" of Phenotype, and it is entirely
 * conventional code: no AI is involved in deciding what to show.
 *
 * Library rounds compare specimens from a pre-built library: instant, free and broad, weighted
 * toward subjects like what's being designed. After a few choices, the person's own product starts
 * evolving in separate lines (see evolution.ts); once designs are ready, rounds alternate between the
 * library and the product. Every choice teaches the same model. A session ends after a fixed number
 * of choices on the product, which bounds its cost.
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
import {ARCHIVE_DISTANCE, heads} from '@/lib/evolution'
import type {Crop, Design, Round, RoundKind, Session} from '@/lib/session/types'
import {SUBJECTS, type SubjectId} from '@/lib/subjects'

/** Choices in a session before the reveal, library and product alike. */
export const SESSION_LENGTH = 30

/** Concepts made at once. */
export const CONCEPT_COUNT = 3

type Item = {features: string[]; genome: Genome; id: string}

/** What the preference model knows about a design: the genes it was made from, plus traits. */
export function features(item: {genome: Genome; traits?: string[]}): string[] {
  return [...featuresOf(item.genome), ...(item.traits ?? [])]
}

/** Genes about the whole page, which a close-up doesn't show. */
const PAGE_GENES = ['composition:', 'hierarchy:']

/**
 * What a choice in a round says something about: in a close-up, everything but the page's
 * composition and hierarchy.
 */
export function roundFeatures(
  round: Pick<Round, 'crop'>,
  x: {genome: Genome; traits?: string[]},
): string[] {
  const all = features(x)
  return round.crop
    ? all.filter((f) => !PAGE_GENES.some((g) => f.startsWith(g)))
    : all
}

function item(
  x: {genome: Genome; id: string; traits?: string[]},
  crop?: Crop,
): Item {
  return {features: roundFeatures({crop}, x), genome: x.genome, id: x.id}
}

/** Every third comparison of the product is a close-up. */
const CLOSE_UP_EVERY = 3

/**
 * Close-up regions of a first screen, taken in turn: the top left (logo, navigation), the top
 * middle (header, headline), the middle (main content), the left (sidebar) and the right (detail).
 */
const CLOSE_UPS: Crop[] = [
  {x: 0.2, y: 0.15},
  {x: 0.5, y: 0.2},
  {x: 0.5, y: 0.55},
  {x: 0.15, y: 0.55},
  {x: 0.8, y: 0.5},
]

/** The region of the next product comparison, if it's a close-up. */
function nextCrop(session: Session): Crop | undefined {
  const product = session.rounds.filter((r) => r.kind === 'product')
  if (product.length % CLOSE_UP_EVERY !== CLOSE_UP_EVERY - 1) return
  const closeUps = product.filter((r) => r.crop).length
  return CLOSE_UPS[closeUps % CLOSE_UPS.length]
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
  return (
    bestPairIn(session, unseen(session, items)) ?? bestPairIn(session, items)
  )
}

/** Items not shown yet. Nothing is shown twice while there are unseen ones to show instead. */
function unseen(session: Session, items: Item[]) {
  const shown = new Set(session.rounds.flatMap((r) => [r.aId, r.bId]))
  return items.filter((s) => !shown.has(s.id))
}

function bestPairIn(
  session: Session,
  pool: Item[],
  minDistance = 0,
): Pair | null {
  const compared = new Set(session.rounds.map((r) => pairKey(r.aId, r.bId)))
  let best: (Pair & {score: number}) | null = null
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const [a, b] = [pool[i], pool[j]]
      if (compared.has(pairKey(a.id, b.id))) continue
      if (minDistance && diffGenes(a.genome, b.genome).length < minDistance)
        continue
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
 * The next library comparison: two specimens of the same subject, so it's the same thing in two
 * styles. Every other library round is a subject like what's being designed (identified with the
 * product's content), while there are unseen ones; otherwise subjects take turns, least shown first,
 * so the whole library's variety shows up. Within a subject, it's the most informative unseen pair.
 */
function libraryPair(
  session: Session,
  specimens: Specimen[],
): {pair: Pair; subject: SubjectId} | null {
  const bySubject = new Map<SubjectId, Item[]>()
  const subjectOfId = new Map<string, SubjectId>()
  for (const s of specimens) {
    bySubject.set(s.subject, [...(bySubject.get(s.subject) ?? []), item(s)])
    subjectOfId.set(s.id, s.subject)
  }
  const shown = new Map<SubjectId, number>()
  for (const r of session.rounds) {
    const subject = subjectOfId.get(r.aId)
    if (subject) shown.set(subject, (shown.get(subject) ?? 0) + 1)
  }
  const relevant = session.content?.subjects ?? []
  const libraryRounds = session.rounds.filter((r) => r.kind !== 'product')
  const relevantTurn = libraryRounds.length % 2 === 1
  const first = (k: SubjectId) => (relevantTurn && relevant.includes(k) ? 0 : 1)
  const tiebreak = new Map([...bySubject.keys()].map((k) => [k, Math.random()]))
  const order = [...bySubject.keys()].sort(
    (a, b) =>
      first(a) - first(b) ||
      (shown.get(a) ?? 0) - (shown.get(b) ?? 0) ||
      tiebreak.get(a)! - tiebreak.get(b)!,
  )
  for (const pick of [unseen, (_: Session, items: Item[]) => items]) {
    for (const subject of order) {
      const pair = bestPairIn(session, pick(session, bySubject.get(subject)!))
      if (pair) return {pair, subject}
    }
  }
  return null
}

/** Choices made so far, library and product alike. */
export function decided(session: Session) {
  return session.rounds.filter((r) => r.choice).length
}

/**
 * Designs product rounds compare: in archive mode every ready design; in lines mode the latest of
 * each line (or, in older sessions, every ready design).
 */
export function contenders(session: Session): Design[] {
  if (session.evolution === 'archive')
    return session.designs.filter((d) => d.status === 'ready')
  const lines = heads(session)
  if (lines.length || session.designs.some((d) => d.line !== undefined))
    return lines
  return session.designs.filter((d) => d.status === 'ready')
}

/**
 * The next comparison of the product. Archive mode: a disambiguation test against the design it
 * varies, as soon as it's ready; otherwise the most informative pair that differs enough not to be
 * near-twins, unseen designs first. Lines mode: the most informative pair of the lines' latest.
 */
function productPair(session: Session, crop?: Crop): Pair | null {
  const ready = contenders(session)
  if (ready.length < 2) return null
  // A close-up is about the look, so it's the most informative pair in what a close-up shows.
  if (crop)
    return bestPair(
      session,
      ready.map((d) => item(d, crop)),
    )
  if (session.evolution !== 'archive')
    return bestPair(
      session,
      ready.map((d) => item(d)),
    )
  const compared = new Set(session.rounds.map((r) => pairKey(r.aId, r.bId)))
  for (const test of ready.filter((d) => d.kind === 'disambiguation')) {
    const parent = ready.find((d) => d.id === test.parentIds?.[0])
    if (!parent || compared.has(pairKey(test.id, parent.id))) continue
    const pair = bestPairIn(session, [item(parent), item(test)])
    if (pair) return pair
  }
  const items = ready.map((d) => item(d))
  return (
    bestPairIn(session, unseen(session, items), ARCHIVE_DISTANCE) ??
    bestPairIn(session, items, ARCHIVE_DISTANCE) ??
    bestPair(session, items)
  )
}

function describeDesign(d: Design) {
  const line = d.line === undefined ? '' : `line ${d.line + 1}`
  if (d.kind === 'mutation') return `${line}, edited (${d.change})`
  if (d.kind === 'crossover') return `${line}, combined (${d.change})`
  if (d.kind === 'newcomer') return `a newcomer (${line})`
  if (d.kind === 'concept') return `a concept (${line})`
  if (d.kind === 'disambiguation') return `a test (${d.change})`
  return line || 'a design'
}

/**
 * Add the next round to the session: alternate between the library and the person's own product
 * once product designs are ready. Returns false if the session is over (enough choices) or there's
 * nothing left to compare.
 */
export function nextRound(session: Session, specimens: Specimen[]): boolean {
  if (decided(session) >= session.choiceLimit) return false
  const library = libraryPair(session, specimens)
  const crop = nextCrop(session)
  const product = productPair(session, crop)
  const last = session.rounds.at(-1)?.kind
  const kind: RoundKind | null =
    product && (last !== 'product' || !library)
      ? 'product'
      : library
        ? 'library'
        : null
  if (!kind) return false
  const pair = kind === 'product' ? product! : library!.pair
  const differing = geneList(diffGenes(pair.a.genome, pair.b.genome))
  const odds = Math.round(Math.max(pair.p, 1 - pair.p) * 100)
  const guess = `The model's best guess is ${odds}/${100 - odds}, so your pick tests what it's least sure about.`
  const subject = library && SUBJECTS[library.subject]
  session.rounds.push({
    aId: pair.a.id,
    bId: pair.b.id,
    crop: kind === 'product' ? crop : undefined,
    flip: Math.random() < 0.5,
    index: session.rounds.length,
    kind,
    rationale:
      kind === 'product'
        ? `${kind === 'product' && crop ? 'A close-up of your product' : 'Your product'}: ${[pair.a, pair.b].map((x) => describeDesign(session.designs.find((d) => d.id === x.id)!)).join(' vs. ')}. They differ in ${differing}. ${guess}`
        : `Two designs of the same ${subject!.scope === 'element' ? 'element' : 'screen'} (${subject!.label}) from the library. They differ in ${differing}. ${guess}`,
    startedAt: new Date().toISOString(),
  })
  return true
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
export function distinctSamples(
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
 * Genomes for concepts: the model's best guess (the best level of every gene), then plausible
 * alternatives that differ from it and from the designs already made. In simulation this beats
 * anchoring concepts on the best design made so far and applying only confident genes (0.43 vs. 0.30
 * at round 20): even a weak preference is better evidence than none.
 */
export function conceptGenomes(
  session: Session,
  count = CONCEPT_COUNT,
): Genome[] {
  const guess = bestGenome(session.posterior)
  return [
    guess,
    ...distinctSamples(
      session.posterior,
      [guess, ...session.designs.map((d) => d.genome)],
      count - 1,
      3,
    ),
  ]
}

/** After this many choices, concepts are made, so they're ready at the reveal. */
export const CONCEPTS_AT = 20

/** Concepts to start now: once, after enough choices. */
export function conceptsDue(session: Session): Genome[] {
  if (
    decided(session) < CONCEPTS_AT ||
    session.designs.some((d) => d.kind === 'concept')
  )
    return []
  return conceptGenomes(session)
}
