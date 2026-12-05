/**
 * A Bayesian Bradley-Terry (probit) preference model over genes.
 *
 * Utility of a design is additive over its gene levels: u(x) = Σ w[gene:level]. Each weight has an
 * independent Gaussian posterior, updated after every comparison with assumed density filtering
 * (the same update TrueSkill uses). This gives us, cheaply and without any AI:
 * - a posterior mean (what the user seems to like),
 * - a posterior variance (what we still don't know), which drives which comparison to run next.
 */

import {
  GENE_KEYS,
  GENES,
  featuresOf,
  levelsOf,
  type GeneKey,
  type Genome,
} from '@/lib/genome'

export type Posterior = {mu: Record<string, number>; v: Record<string, number>}

const PRIOR_VAR = 1
// Observation noise. A choice between two designs that differ on many genes is a weak signal.
export const noise = {comparison: 0.5}
// "Both" / "neither" compare against an average design and are weaker evidence still.
const BASELINE_NOISE_VAR = 1.5

export function priorPosterior(): Posterior {
  const mu: Record<string, number> = {}
  const v: Record<string, number> = {}
  for (const gene of GENE_KEYS) {
    for (const lvl of levelsOf(gene)) {
      mu[`${gene}:${lvl}`] = 0
      v[`${gene}:${lvl}`] = PRIOR_VAR
    }
  }
  return {mu, v}
}

type Vector = Record<string, number>

function oneHot(genome: Genome): Vector {
  return Object.fromEntries(featuresOf(genome).map((f) => [f, 1]))
}

/** The "average design": every level of a gene equally weighted. */
function baseline(): Vector {
  const out: Vector = {}
  for (const gene of GENE_KEYS) {
    const levels = levelsOf(gene)
    for (const lvl of levels) out[`${gene}:${lvl}`] = 1 / levels.length
  }
  return out
}

function subtract(a: Vector, b: Vector): Vector {
  const out: Vector = {...a}
  for (const [k, val] of Object.entries(b)) out[k] = (out[k] ?? 0) - val
  return out
}

// Standard normal pdf / cdf.
export function pdf(x: number) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI)
}

export function cdf(x: number) {
  // Abramowitz & Stegun 7.1.26 via erf.
  const z = Math.abs(x) / Math.SQRT2
  const t = 1 / (1 + 0.3275911 * z)
  const erf =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-z * z)
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf)
}

function observe(post: Posterior, d: Vector, noise: number): Posterior {
  let m = 0
  let s2 = noise
  for (const [k, dk] of Object.entries(d)) {
    m += post.mu[k] * dk
    s2 += post.v[k] * dk * dk
  }
  const s = Math.sqrt(s2)
  const t = m / s
  const vf = pdf(t) / Math.max(cdf(t), 1e-12)
  const wf = vf * (vf + t)
  const mu = {...post.mu}
  const v = {...post.v}
  for (const [k, dk] of Object.entries(d)) {
    if (dk === 0) continue
    mu[k] += ((post.v[k] * dk) / s) * vf
    v[k] *= Math.max(1 - ((post.v[k] * dk * dk) / s2) * wf, 0.05)
  }
  return {mu, v}
}

export function observePreference(
  post: Posterior,
  winner: Genome,
  loser: Genome,
): Posterior {
  return observe(
    post,
    subtract(oneHot(winner), oneHot(loser)),
    noise.comparison,
  )
}

export function observeLiked(post: Posterior, genome: Genome): Posterior {
  return observe(post, subtract(oneHot(genome), baseline()), BASELINE_NOISE_VAR)
}

export function observeDisliked(post: Posterior, genome: Genome): Posterior {
  return observe(post, subtract(baseline(), oneHot(genome)), BASELINE_NOISE_VAR)
}

export function utility(
  post: Posterior,
  genome: Genome,
): {mean: number; variance: number} {
  let mean = 0
  let variance = 0
  for (const f of featuresOf(genome)) {
    mean += post.mu[f]
    variance += post.v[f]
  }
  return {mean, variance}
}

/** Mean and std-dev of u(a) - u(b). Shared genes cancel out. */
export function utilityDifference(post: Posterior, a: Genome, b: Genome) {
  let mean = 0
  let variance = 0
  for (const gene of GENE_KEYS) {
    if (a[gene] === b[gene]) continue
    const fa = `${gene}:${a[gene]}`
    const fb = `${gene}:${b[gene]}`
    mean += post.mu[fa] - post.mu[fb]
    variance += post.v[fa] + post.v[fb]
  }
  return {mean, sd: Math.sqrt(variance + noise.comparison)}
}

export function probabilityPrefers(
  post: Posterior,
  a: Genome,
  b: Genome,
): number {
  const {mean, sd} = utilityDifference(post, a, b)
  return cdf(mean / sd)
}

function gaussian() {
  const u = 1 - Math.random()
  const v = Math.random()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/**
 * Thompson sampling: draw one plausible "taste" from the posterior and return the genome that taste
 * would love most. Because utility is additive, the argmax is per-gene.
 */
export function thompsonGenome(post: Posterior): Genome {
  return Object.fromEntries(
    GENE_KEYS.map((gene) => {
      let best = ''
      let bestScore = -Infinity
      for (const lvl of levelsOf(gene)) {
        const f = `${gene}:${lvl}`
        const score = post.mu[f] + Math.sqrt(post.v[f]) * gaussian()
        if (score > bestScore) {
          bestScore = score
          best = lvl
        }
      }
      return [gene, best]
    }),
  ) as Genome
}

export type GeneInsight = {
  confidence: number // P(leading level beats the runner-up)
  gene: GeneKey
  geneLabel: string
  leading: string
  leadingLabel: string
  runnerUpLabel: string
  strength: number // spread of means across levels: how much this gene seems to matter
}

/** A plain-language read of the posterior, sorted by how strongly each gene seems to matter. */
export function insights(post: Posterior): GeneInsight[] {
  return GENE_KEYS.map((gene) => {
    const ranked = levelsOf(gene)
      .map((lvl) => ({
        lvl,
        mu: post.mu[`${gene}:${lvl}`],
        v: post.v[`${gene}:${lvl}`],
      }))
      .sort((a, b) => b.mu - a.mu)
    const [first, second] = ranked
    const levels = GENES[gene].levels as Record<string, {label: string}>
    return {
      confidence: cdf((first.mu - second.mu) / Math.sqrt(first.v + second.v)),
      gene,
      geneLabel: GENES[gene].label,
      leading: first.lvl,
      leadingLabel: levels[first.lvl].label,
      runnerUpLabel: levels[second.lvl].label,
      strength: first.mu - ranked[ranked.length - 1].mu,
    }
  }).sort((a, b) => b.strength - a.strength)
}
