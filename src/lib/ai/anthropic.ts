import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import {
  CompletionError,
  type CompletionRequest,
  type CompletionUsage,
  type Provider,
} from '@/lib/ai/types'
import {estimateCost} from '@/lib/ai/pricing'

// Resolves ANTHROPIC_API_KEY, or the profile from `ant auth login`.
let client: Anthropic | undefined

function usageOf(
  model: string,
  started: number,
  usage?: {
    cache_creation_input_tokens: number | null
    cache_read_input_tokens: number | null
    input_tokens: number
    output_tokens: number
  },
): CompletionUsage {
  const tokens = {
    cacheRead: usage?.cache_read_input_tokens ?? 0,
    cacheWrite: usage?.cache_creation_input_tokens ?? 0,
    input: usage?.input_tokens ?? 0,
    output: usage?.output_tokens ?? 0,
  }
  return {
    cacheReadTokens: tokens.cacheRead,
    cacheWriteTokens: tokens.cacheWrite,
    costUsd: estimateCost(model, tokens),
    inputTokens: tokens.input,
    latencyMs: Date.now() - started,
    model,
    outputTokens: tokens.output,
    provider: 'anthropic',
  }
}

export const anthropicProvider: Provider = {
  name: 'anthropic',
  async complete(request: CompletionRequest) {
    client ??= new Anthropic()
    const started = Date.now()
    const stream = client.beta.messages.stream({
      betas: ['server-side-fallback-2026-07-01'],
      // If a safety classifier declines, the API retries on a suitable fallback model in-call.
      fallbacks: 'default',
      max_tokens: request.maxTokens,
      messages: [{content: request.prompt, role: 'user'}],
      model: request.model,
      output_config: {effort: request.effort},
      // The system prompt is identical across a session's design calls, so cache it.
      system: [
        {
          cache_control: {type: 'ephemeral'},
          text: request.system,
          type: 'text',
        },
      ],
    })
    let text = ''
    stream.on('text', (delta) => {
      text += delta
      request.onText?.(text)
    })
    let message
    try {
      message = await stream.finalMessage()
    } catch (error) {
      throw new CompletionError(
        error instanceof Anthropic.APIError
          ? `${error.status}: ${error.message}`
          : String(error),
        usageOf(request.model, started),
      )
    }
    const usage = usageOf(message.model, started, message.usage)
    if (message.stop_reason === 'refusal') {
      throw new CompletionError(
        'The model declined to generate this design.',
        usage,
      )
    }
    if (message.stop_reason === 'max_tokens') {
      throw new CompletionError('Output hit the max_tokens limit.', usage)
    }
    text = message.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('')
    return {text, usage}
  },
}
