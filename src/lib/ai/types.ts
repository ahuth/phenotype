export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export type CompletionRequest = {
  effort: Effort
  maxTokens: number
  model: string
  /** Called with the accumulated text as it streams, where the provider supports streaming. */
  onText?: (text: string) => void
  prompt: string
  system: string
}

export type CompletionUsage = {
  cacheReadTokens: number
  cacheWriteTokens: number
  costUsd: number | null
  inputTokens: number
  latencyMs: number
  model: string
  outputTokens: number
  provider: string
}

export type CompletionResult = {text: string; usage: CompletionUsage}

/** Thrown with whatever usage was incurred, so failed calls still get metered. */
export class CompletionError extends Error {
  constructor(
    message: string,
    readonly usage: CompletionUsage,
  ) {
    super(message)
  }
}

export type Provider = {
  complete(request: CompletionRequest): Promise<CompletionResult>
  name: string
}
