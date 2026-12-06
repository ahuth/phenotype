import {describe, expect, it} from 'vitest'
import {randomGenome} from '@/lib/genome'
import type {Specimen} from '@/lib/library'
import {priorPosterior} from '@/lib/preference'
import type {Session} from '@/lib/session/types'
import {nextRound} from '@/lib/strategy'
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
