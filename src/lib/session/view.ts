import 'server-only'
import type {FormFactor} from '@/lib/form-factors'
import {GENES, diffGenes} from '@/lib/genome'
import type {Specimen} from '@/lib/library'
import {insights, traitInsights, type GeneInsight} from '@/lib/preference'
import {CONCEPTS_AFTER} from '@/lib/session'
import type {Session} from '@/lib/session/types'
import {traitLabel} from '@/lib/traits'
import {summarizeUsage, type CostSummary} from '@/lib/usage'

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
  /** Choices after which the reveal is suggested (concepts start being made). */
  conceptsAfter: number
  cost: CostSummary
  decided: number
  differing: string[]
  formFactor: FormFactor
  insights: GeneInsight[]
  /** Null when every pair in the library has been compared. */
  round: {
    index: number
    left: string
    rationale: string
    right: string
  } | null
  sessionId: string
  traits: TraitView[]
}

export function arenaState(
  session: Session,
  specimens: Specimen[],
): ArenaState {
  const round = session.rounds.at(-1)
  const open = round && !round.choice ? round : null
  const byId = new Map(specimens.map((s) => [s.id, s]))
  const a = open && byId.get(open.aId)
  const b = open && byId.get(open.bId)
  const decided = session.rounds.filter((r) => r.choice).length
  return {
    conceptsAfter: CONCEPTS_AFTER,
    cost: summarizeUsage(session),
    decided,
    differing:
      a && b ? diffGenes(a.genome, b.genome).map((g) => GENES[g].label) : [],
    formFactor: session.formFactor,
    insights: decided ? insights(session.posterior) : [],
    round: open
      ? {
          index: open.index,
          left: open.flip ? open.bId : open.aId,
          rationale: open.rationale,
          right: open.flip ? open.aId : open.bId,
        }
      : null,
    sessionId: session.id,
    traits: decided ? traitViews(session) : [],
  }
}
