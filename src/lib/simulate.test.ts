import {describe, expect, it} from 'vitest'
import {compare} from '@/lib/simulate'

describe('comparison selection against a synthetic user', () => {
  it('finds a better taste match than random designs', {timeout: 60000}, () => {
    const rounds = 20
    const results = compare(['phenotype', 'naive', 'random'], 300, rounds)
    const at = (mode: string, round: number) =>
      results.find((r) => r.mode === mode)!.match[round - 1]

    console.table(
      results.map((r) => ({
        mode: r.mode,
        'round 5': r.match[4].toFixed(3),
        'round 10': r.match[9].toFixed(3),
        'round 15': r.match[14].toFixed(3),
        'round 20': r.match[19].toFixed(3),
        'designs generated': r.generationsPerSession.toFixed(1),
        'rounds waited': r.waitsPerSession.toFixed(1),
      })),
    )

    expect(at('phenotype', 20)).toBeGreaterThan(at('random', 20))
    // Phenotype vs. naive iteration is within a few points, too close to assert without
    // flakiness. Watch the table instead.
  })
})
