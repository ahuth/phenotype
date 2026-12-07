import {describe, expect, it} from 'vitest'
import {compare} from '@/lib/simulate'

describe('elicitation against a synthetic user', () => {
  it('learns taste from choices', {timeout: 300000}, () => {
    // About 30 rounds: 15 choices on the product, interleaved with library rounds.
    const rounds = 30
    const results = compare(
      ['archive', 'lines', 'library', 'random'],
      300,
      rounds,
    )
    const at = (mode: string, round: number) =>
      results.find((r) => r.mode === mode)!.match[round - 1]

    // concepts: taste match of the best of 3 concepts made from what was learned. best design: the
    // best design of the product actually made so far (library and random make none).
    console.table(
      results.flatMap((r) => [
        {
          mode: r.mode,
          metric: 'concepts',
          ...Object.fromEntries(
            [10, 20, 30].map((n) => [`round ${n}`, r.match[n - 1].toFixed(3)]),
          ),
        },
        {
          mode: r.mode,
          metric: 'best design',
          ...Object.fromEntries(
            [10, 20, 30].map((n) => [`round ${n}`, r.best[n - 1].toFixed(3)]),
          ),
        },
      ]),
    )

    // More choices, better concepts.
    expect(at('archive', 30)).toBeGreaterThan(at('archive', 5) + 0.05)
    expect(at('lines', 30)).toBeGreaterThan(at('lines', 5) + 0.05)
  })
})
