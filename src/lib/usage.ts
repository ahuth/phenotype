import type {Session} from '@/lib/session/types'

export type CostSummary = {
  avgDesignLatencyMs: number | null
  calls: number
  comparisons: number
  costPerComparisonUsd: number | null
  currentRoundUsd: number
  failedCalls: number
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  /** False if any call used a model without a known price. */
  priced: boolean
  totalUsd: number
}

export function summarizeUsage(session: Session): CostSummary {
  const comparisons = session.rounds.filter((r) => r.choice).length
  const currentRound = session.rounds.length - 1
  const designCalls = session.usage.filter(
    (u) => u.purpose === 'design' && !u.error,
  )
  let totalUsd = 0
  let currentRoundUsd = 0
  let priced = true
  for (const u of session.usage) {
    if (u.costUsd === null) priced = false
    totalUsd += u.costUsd ?? 0
    if (u.round === currentRound) currentRoundUsd += u.costUsd ?? 0
  }
  // Design work spent on rounds that have been decided, excluding the brief.
  const explorationUsd = session.usage
    .filter((u) => u.purpose !== 'brief' && (u.round ?? Infinity) < comparisons)
    .reduce((sum, u) => sum + (u.costUsd ?? 0), 0)
  return {
    avgDesignLatencyMs: designCalls.length
      ? designCalls.reduce((sum, u) => sum + u.latencyMs, 0) /
        designCalls.length
      : null,
    cacheReadTokens: session.usage.reduce(
      (sum, u) => sum + u.cacheReadTokens,
      0,
    ),
    calls: session.usage.length,
    comparisons,
    costPerComparisonUsd: comparisons ? explorationUsd / comparisons : null,
    currentRoundUsd,
    failedCalls: session.usage.filter((u) => u.error).length,
    inputTokens: session.usage.reduce((sum, u) => sum + u.inputTokens, 0),
    outputTokens: session.usage.reduce((sum, u) => sum + u.outputTokens, 0),
    priced,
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
