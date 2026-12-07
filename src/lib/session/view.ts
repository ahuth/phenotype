import 'server-only'
import type {FormFactor} from '@/lib/form-factors'
import {GENES, diffGenes} from '@/lib/genome'
import type {Specimen} from '@/lib/library'
import {insights, traitInsights, type GeneInsight} from '@/lib/preference'
import type {Crop, RoundKind, Session} from '@/lib/session/types'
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
  cost: CostSummary
  decided: number
  differing: string[]
  formFactor: FormFactor
  insights: GeneInsight[]
  /** Choices in the session; it ends at the reveal after this many. */
  limit: number
  /** Designs of the person's own product by status. */
  product: {pending: number; ready: number}
  /** Null when every pair has been compared. */
  round: {
    crop?: Crop
    index: number
    kind: RoundKind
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
  const byId = new Map(
    [...specimens, ...session.designs].map((d) => [d.id, d] as const),
  )
  const a = open && byId.get(open.aId)
  const b = open && byId.get(open.bId)
  const decided = session.rounds.filter((r) => r.choice).length
  return {
    cost: summarizeUsage(session),
    decided,
    differing:
      a && b ? diffGenes(a.genome, b.genome).map((g) => GENES[g].label) : [],
    formFactor: session.formFactor,
    insights: decided ? insights(session.posterior) : [],
    limit: session.choiceLimit,
    product: {
      pending: session.designs.filter((d) => d.status === 'pending').length,
      ready: session.designs.filter((d) => d.status === 'ready').length,
    },
    round: open
      ? {
          crop: open.crop,
          index: open.index,
          kind: open.kind ?? 'library',
          left: open.flip ? open.bId : open.aId,
          rationale: open.rationale,
          right: open.flip ? open.aId : open.bId,
        }
      : null,
    sessionId: session.id,
    traits: decided ? traitViews(session) : [],
  }
}
