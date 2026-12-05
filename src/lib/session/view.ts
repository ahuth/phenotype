import 'server-only'
import {GENES, diffGenes, type GeneKey} from '@/lib/genome'
import {insights, type GeneInsight} from '@/lib/preference'
import {partialHtml} from '@/lib/session'
import type {Design, Session} from '@/lib/session/types'
import {strategyLabel} from '@/lib/strategy'
import {summarizeUsage, type CostSummary} from '@/lib/usage'

export type DesignView = {
  error?: string
  id: string
  /** Partial HTML streamed so far while pending. */
  partial?: string
  status: Design['status']
}

export type ArenaState = {
  contentError?: string
  cost: CostSummary
  decided: number
  differing: string[]
  insights: GeneInsight[]
  round: {
    index: number
    left: DesignView
    rationale: string
    right: DesignView
    strategy: string
  }
  sessionId: string
  working: boolean
}

function designView(session: Session, id: string): DesignView {
  const design = session.designs.find((d) => d.id === id)!
  return {
    error: design.error,
    id: design.id,
    partial: design.status === 'pending' ? partialHtml(design.id) : undefined,
    status: design.status,
  }
}

export function arenaState(session: Session): ArenaState {
  const round = session.rounds.at(-1)!
  const [leftId, rightId] = round.flip
    ? [round.bId, round.aId]
    : [round.aId, round.bId]
  const a = session.designs.find((d) => d.id === round.aId)!
  const b = session.designs.find((d) => d.id === round.bId)!
  const decided = session.rounds.filter((r) => r.choice).length
  return {
    contentError: session.contentError,
    cost: summarizeUsage(session),
    decided,
    differing: diffGenes(a.genome, b.genome).map(
      (g: GeneKey) => GENES[g].label,
    ),
    insights: decided ? insights(session.posterior) : [],
    round: {
      index: round.index,
      left: designView(session, leftId),
      rationale: round.rationale,
      right: designView(session, rightId),
      strategy: strategyLabel(round.strategy),
    },
    sessionId: session.id,
    working:
      (!session.content && !session.contentError) ||
      session.designs.some((d) => d.status === 'pending'),
  }
}
