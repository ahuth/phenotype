import type {Session} from '@/lib/session/types'

export type CostSummary = {
  avgConceptLatencyMs: number | null
  cacheReadTokens: number
  calls: number
  comparisons: number
  /** Everything the session spent, per comparison. Comparisons themselves are free (library). */
  costPerComparisonUsd: number | null
  failedCalls: number
  inputTokens: number
  outputTokens: number
  /** False if any call used a model without a known price. */
  priced: boolean
  totalUsd: number
}

export function summarizeUsage(session: Session): CostSummary {
  const comparisons = session.rounds.filter((r) => r.choice).length
  const concepts = session.usage.filter(
    (u) => u.purpose === 'concept' && !u.error,
  )
  const sum = (f: (u: Session['usage'][number]) => number) =>
    session.usage.reduce((total, u) => total + f(u), 0)
  const totalUsd = sum((u) => u.costUsd ?? 0)
  return {
    avgConceptLatencyMs: concepts.length
      ? concepts.reduce((total, u) => total + u.latencyMs, 0) / concepts.length
      : null,
    cacheReadTokens: sum((u) => u.cacheReadTokens),
    calls: session.usage.length,
    comparisons,
    costPerComparisonUsd: comparisons ? totalUsd / comparisons : null,
    failedCalls: session.usage.filter((u) => u.error).length,
    inputTokens: sum((u) => u.inputTokens),
    outputTokens: sum((u) => u.outputTokens),
    priced: session.usage.every((u) => u.costUsd !== null),
    totalUsd,
  }
}

export function formatUsd(value: number | null) {
  if (value === null) return '—'
  return value < 1 ? `$${value.toFixed(3)}` : `$${value.toFixed(2)}`
}

export function formatTokens(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(value)
}
