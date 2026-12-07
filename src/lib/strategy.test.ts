import {describe, expect, it} from 'vitest'
import {randomGenome} from '@/lib/genome'
import type {Specimen} from '@/lib/library'
import {priorPosterior} from '@/lib/preference'
import type {Session} from '@/lib/session/types'
import {nextRound, roundFeatures} from '@/lib/strategy'
import type {SubjectId} from '@/lib/subjects'

function specimens(subject: SubjectId, count: number): Specimen[] {
  return Array.from({length: count}, (_, i) => ({
    createdAt: '',
    genome: randomGenome(),
    id: `${subject}-${i}`,
    model: 'test',
    subject,
    traits: [],
  }))
}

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

/** Play `count` rounds, always picking the first design, and return each round's two subjects. */
function play(library: Specimen[], count: number) {
  const s = session()
  const subjectOf = new Map(library.map((x) => [x.id, x.subject]))
  return Array.from({length: count}, () => {
    nextRound(s, library)
    const round = s.rounds.at(-1)!
    round.choice = {kind: 'pick', winnerId: round.aId}
    return [subjectOf.get(round.aId), subjectOf.get(round.bId)]
  })
}

describe('library rounds', () => {
  it('compares two specimens of the same subject', () => {
    const library = [
      ...specimens('data-table', 6),
      ...specimens('landing-page', 6),
    ]
    for (const [a, b] of play(library, 10)) expect(a).toBe(b)
  })

  it('takes turns between subjects, even when one dominates the library', () => {
    const library = [
      ...specimens('dashboard', 50),
      ...specimens('data-table', 4),
      ...specimens('nav-sidebar', 4),
    ]
    const first = play(library, 6).map(([a]) => a)
    // Each subject comes up twice in the first six rounds, not mostly dashboards.
    for (const subject of ['dashboard', 'data-table', 'nav-sidebar'])
      expect(first.filter((s) => s === subject)).toHaveLength(2)
  })

  it('keeps going once every specimen has been seen', () => {
    const rounds = play(specimens('chat-thread', 4), 5)
    expect(rounds).toHaveLength(5)
    for (const [a] of rounds) expect(a).toBe('chat-thread')
  })
})

describe('product rounds', () => {
  it('makes every third comparison of the product a close-up that ignores the page layout', () => {
    const s = session()
    s.evolution = 'archive'
    s.designs = Array.from({length: 6}, (_, i) => ({
      createdAt: '',
      genome: randomGenome(),
      id: `d${i}`,
      kind: 'seed' as const,
      status: 'ready' as const,
    }))
    const crops = Array.from({length: 6}, () => {
      nextRound(s, [])
      const round = s.rounds.at(-1)!
      round.choice = {kind: 'neither'}
      return !!round.crop
    })
    expect(crops).toEqual([false, false, true, false, false, true])
    const closeUp = s.rounds[2]
    const features = roundFeatures(closeUp, s.designs[0])
    expect(features.some((f) => f.startsWith('composition:'))).toBe(false)
    expect(features.some((f) => f.startsWith('typography:'))).toBe(true)
  })

  it('ends the session after its number of choices, library and product alike', () => {
    const s = session()
    s.choiceLimit = 3
    const library = specimens('data-table', 10)
    for (let i = 0; i < 3; i++) {
      expect(nextRound(s, library)).toBe(true)
      s.rounds.at(-1)!.choice = {kind: 'neither'}
    }
    expect(nextRound(s, library)).toBe(false)
  })
})
