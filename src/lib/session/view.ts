import 'server-only'
import {GENES, diffGenes, type GeneKey} from '@/lib/genome'
import {insights, traitInsights, type GeneInsight} from '@/lib/preference'
import {partialHtml} from '@/lib/session'
import type {Design, Session} from '@/lib/session/types'
import {strategyLabel} from '@/lib/strategy'
import {traitLabel} from '@/lib/traits'
import {summarizeUsage, type CostSummary} from '@/lib/usage'

export type DesignView = {
  error?: string
  id: string
  /** Partial HTML streamed so far while pending. */
  partial?: string
  status: Design['status']
}

export type TraitView = {
  /** How sure the model is of the direction, 0.5-1. */
  confidence: number
  label: string
  /** Positive: drawn to it. Negative: drawn away from it. */
  mean: number
}

/** Observed traits the model has a confident read on, strongest first. */
export function traitViews(session: Session, limit = 8): TraitView[] {
  return traitInsights(session.posterior)
    .filter((t) => t.confidence >= 0.7)
    .slice(0, limit)
    .map((t) => ({
      confidence: t.confidence,
      label: traitLabel(t.feature),
      mean: t.mean,
    }))
}

export type ArenaState = {
  contentError?: string
  cost: CostSummary
  decided: number
  differing: string[]
  insights: GeneInsight[]
  /** Designs in the pool, and how many are being made. */
  population: {active: number; breeding: number}
  round: {
    index: number
    left: DesignView
    rationale: string
    right: DesignView
    strategy: string
  }
  sessionId: string
  traits: TraitView[]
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
    population: {
      active: session.designs.filter((d) => d.status === 'ready' && !d.retired)
        .length,
      breeding: session.designs.filter((d) => d.status === 'pending').length,
    },
    round: {
      index: round.index,
      left: designView(session, leftId),
      rationale: round.rationale,
      right: designView(session, rightId),
      strategy: strategyLabel(round.strategy),
    },
    sessionId: session.id,
    traits: decided ? traitViews(session) : [],
    working:
      (!session.content && !session.contentError) ||
      session.designs.some((d) => d.status === 'pending'),
  }
}
