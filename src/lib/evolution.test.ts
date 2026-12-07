import {describe, expect, it} from 'vitest'
import {evolution, evolve, heads, seedsDue} from '@/lib/evolution'
import {diffGenes, levelsOf, randomGenome} from '@/lib/genome'
import {priorPosterior} from '@/lib/preference'
import type {Choice, Design, Session} from '@/lib/session/types'

function session(): Session {
  return {
    choiceLimit: 30,
    createdAt: '',
    designs: [],
    formFactor: 'desktop',
    id: 'test',
    model: 'test',
    posterior: priorPosterior(),
    prompt: '',
    provider: 'test',
    rounds: [],
    usage: [],
    userId: 'test',
  }
}

/** Seed four ready lines. */
function seeded(): Session {
  const s = session()
  for (let i = 0; i < evolution.seedAfter; i++)
    s.rounds.push({
      aId: `x${i}`,
      bId: `y${i}`,
      choice: {kind: 'neither'},
      flip: false,
      index: i,
      kind: 'library',
      rationale: '',
      startedAt: '',
    })
  s.designs = seedsDue(s).map((plan, i) => ({
    ...plan,
    createdAt: '',
    id: `seed${i}`,
    status: 'ready',
  }))
  return s
}

/** Decide a product round between two designs and add (and complete) what it sets in motion. */
function decide(s: Session, a: Design, b: Design, choice: Choice) {
  const round = {
    aId: a.id,
    bId: b.id,
    choice,
    flip: false,
    index: s.rounds.length,
    kind: 'product' as const,
    rationale: '',
    startedAt: '',
  }
  s.rounds.push(round)
  const plans = evolve(s, round)
  for (const plan of plans)
    s.designs.push({
      ...plan,
      createdAt: '',
      id: `d${s.designs.length}`,
      status: 'ready',
    })
  return plans
}

describe('evolution in lines', () => {
  it('starts several lines far apart after a few choices', () => {
    const s = seeded()
    expect(s.designs).toHaveLength(evolution.lines)
    expect(new Set(s.designs.map((d) => d.line)).size).toBe(evolution.lines)
    expect(seedsDue(s)).toEqual([])
    // Thompson samples from the prior are random, so far apart is likely, not guaranteed.
    const [a, b] = s.designs
    expect(diffGenes(a.genome, b.genome).length).toBeGreaterThan(2)
  })

  it('edits the winner, then combines it with another line', () => {
    const s = seeded()
    const [a, b, c] = s.designs
    const [first] = decide(s, a, b, {kind: 'pick', winnerId: a.id})
    expect(first.kind).toBe('mutation')
    expect(first.line).toBe(a.line)
    expect(first.parentIds).toEqual([a.id])
    expect(diffGenes(a.genome, first.genome).length).toBeLessThanOrEqual(
      evolution.mutationGenes,
    )
    const child = s.designs.at(-1)!
    const [second] = decide(s, child, c, {kind: 'pick', winnerId: child.id})
    expect(second.kind).toBe('crossover')
    expect(second.line).toBe(child.line)
    expect(second.parentIds).toHaveLength(2)
  })

  it('retires a line that keeps losing, and starts a newcomer', () => {
    const s = seeded()
    const [a, b, c] = s.designs
    decide(s, a, b, {kind: 'neither'})
    const plans = decide(s, a, c, {kind: 'pick', winnerId: c.id})
    expect(a.retired).toBe(true)
    expect(plans.some((p) => p.kind === 'newcomer')).toBe(true)
    expect(heads(s).some((d) => d.line === a.line)).toBe(false)
  })

  it('never makes more than the session budget of designs', () => {
    const s = seeded()
    s.designs.push(
      ...Array.from({length: evolution.maxDesigns}, (_, i) => ({
        createdAt: '',
        genome: randomGenome(),
        id: `filler${i}`,
        kind: 'seed' as const,
        status: 'error' as const,
      })),
    )
    const [a, b] = s.designs
    expect(decide(s, a, b, {kind: 'pick', winnerId: a.id})).toEqual([])
  })
})

describe('evolution in an archive', () => {
  function archive(): Session {
    const s = seeded()
    s.evolution = 'archive'
    return s
  }

  it('disambiguates a pick between designs that differ in several genes', () => {
    const s = archive()
    const [a, b] = s.designs
    b.genome = {...a.genome}
    for (const g of ['composition', 'typography', 'hue', 'shape'] as const)
      b.genome[g] = levelsOf(g).find((l) => l !== a.genome[g])!
    const mix = {disambiguate: 1, explore: 0, exploit: 0, recombine: 0}
    const round = {
      aId: a.id,
      bId: b.id,
      choice: {kind: 'pick' as const, winnerId: a.id},
      flip: false,
      index: s.rounds.length,
      kind: 'product' as const,
      rationale: '',
      startedAt: '',
    }
    s.rounds.push(round)
    const [test] = evolve(s, round, mix)
    expect(test.kind).toBe('disambiguation')
    expect(test.parentIds).toEqual([a.id])
    // The winner, with exactly one of the genes it differed in taken from the loser.
    const changed = diffGenes(a.genome, test.genome)
    expect(changed).toHaveLength(1)
    expect(test.genome[changed[0]]).toBe(b.genome[changed[0]])
  })

  it('keeps every design: losers are never retired', () => {
    const s = archive()
    const [a, b, c] = s.designs
    decide(s, a, b, {kind: 'neither'})
    decide(s, a, c, {kind: 'pick', winnerId: c.id})
    expect(s.designs.some((d) => d.retired)).toBe(false)
  })

  it('makes one design per choice on the product, in one of the modes', () => {
    const s = archive()
    const [a, b] = s.designs
    const plans = decide(s, a, b, {kind: 'pick', winnerId: a.id})
    expect(plans).toHaveLength(1)
    expect(['crossover', 'disambiguation', 'mutation', 'newcomer']).toContain(
      plans[0].kind,
    )
  })
})
