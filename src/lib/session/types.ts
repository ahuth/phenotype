import type {FormFactor} from '@/lib/form-factors'
import type {Genome} from '@/lib/genome'
import type {Posterior} from '@/lib/preference'

/**
 * exploration: a plausible but varied style, made early so the person judges their own product.
 * concept: the model's best guess (and alternatives) once it has learned enough.
 */
export type DesignKind = 'exploration' | 'concept'

/** A design of the person's own product, generated from their revealed taste. */
export type Design = {
  createdAt: string
  error?: string
  genome: Genome
  id: string
  kind: DesignKind
  status: 'pending' | 'ready' | 'error'
  /** Observed in the rendered HTML (see traits.ts), once ready. */
  traits?: string[]
}

export type Choice =
  {kind: 'pick'; winnerId: string} | {kind: 'both'} | {kind: 'neither'}

/** library: two specimens from the library. product: two designs of the person's product. */
export type RoundKind = 'library' | 'product'

/** One comparison of two designs. */
export type Round = {
  aId: string
  bId: string
  choice?: Choice
  decidedAt?: string
  /** If true, b is shown on the left. Randomized to cancel out position bias. */
  flip: boolean
  index: number
  kind: RoundKind
  rationale: string
  startedAt: string
}

export type ContentSpec = {
  content: string
  productName: string
  screenName: string
  summary: string
}

export type UsageEvent = {
  at: string
  cacheReadTokens: number
  cacheWriteTokens: number
  /** Null when the model has no known price. */
  costUsd: number | null
  designId?: string
  error?: string
  inputTokens: number
  latencyMs: number
  model: string
  outputTokens: number
  provider: string
  purpose: 'content' | 'design' | 'brief'
}

export type Session = {
  brief?: string
  /** The design the person picked on the reveal page. */
  chosenDesignId?: string
  content?: ContentSpec
  contentError?: string
  createdAt: string
  designs: Design[]
  formFactor: FormFactor
  id: string
  model: string
  posterior: Posterior
  prompt: string
  provider: string
  /** 1-5, the user's own verdict at the end. The main evaluation signal across sessions. */
  rating?: number
  rounds: Round[]
  usage: UsageEvent[]
  /** Clerk user id of the owner. */
  userId: string
}

/** The part of a session stored as one JSON document (`sessions.state`). */
export type SessionState = Pick<
  Session,
  | 'brief'
  | 'chosenDesignId'
  | 'content'
  | 'contentError'
  | 'designs'
  | 'formFactor'
  | 'posterior'
  | 'rounds'
  | 'usage'
>
