/** USD per million tokens, Anthropic first-party API list prices. Cache writes are 1.25x input. */
const PRICES: Record<
  string,
  {cacheRead: number; input: number; output: number}
> = {
  'claude-fable-5-2': {cacheRead: 0.2, input: 8, output: 40},
  'claude-haiku-5-5': {cacheRead: 0.01, input: 0.1, output: 0.5},
  'claude-opus-5': {cacheRead: 0.5, input: 5, output: 25},
  'claude-opus-5-5': {cacheRead: 0.2, input: 4, output: 20},
  'claude-sonnet-5': {cacheRead: 0.2, input: 2, output: 10},
  'claude-sonnet-5-5': {cacheRead: 0.1, input: 2, output: 10},
}

export function estimateCost(
  model: string,
  tokens: {
    cacheRead: number
    cacheWrite: number
    input: number
    output: number
  },
): number | null {
  const price = PRICES[model]
  if (!price) return null
  return (
    (tokens.input * price.input +
      tokens.cacheWrite * price.input * 1.25 +
      tokens.cacheRead * price.cacheRead +
      tokens.output * price.output) /
    1_000_000
  )
}
