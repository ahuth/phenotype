import {describe, expect, it} from 'vitest'
import {compare} from '@/lib/simulate'

describe('elicitation against a synthetic user', () => {
  it('learns taste from choices', {timeout: 180000}, () => {
    const rounds = 20
    const results = compare(['phenotype', 'library', 'random'], 300, rounds)
    const at = (mode: string, round: number) =>
      results.find((r) => r.mode === mode)!.match[round - 1]

    console.table(
      results.map((r) => ({
        mode: r.mode,
        'round 5': r.match[4].toFixed(3),
        'round 10': r.match[9].toFixed(3),
        'round 15': r.match[14].toFixed(3),
        'round 20': r.match[19].toFixed(3),
      })),
    )

    // More choices, better concepts (about 0.30 at round 5, 0.41 at round 20).
    expect(at('phenotype', 20)).toBeGreaterThan(at('phenotype', 5) + 0.05)
    // Product rounds vs. library only, and informative vs. random pairs: watch the table.
  })
})
