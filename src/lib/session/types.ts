import type {FormFactor} from '@/lib/form-factors'
import type {Genome} from '@/lib/genome'
import type {Posterior} from '@/lib/preference'

/** A design for the person's own product, generated from their revealed taste. */
export type Concept = {
  /** Concepts are made in batches; the reveal page shows the latest one. */
  batch: number
  createdAt: string
  error?: string
  genome: Genome
  id: string
  status: 'pending' | 'ready' | 'error'
}

export type Choice =
  {kind: 'pick'; winnerId: string} | {kind: 'both'} | {kind: 'neither'}

/** One comparison of two library specimens. */
export type Round = {
  aId: string
  bId: string
  choice?: Choice
  decidedAt?: string
  /** If true, b is shown on the left. Randomized to cancel out position bias. */
  flip: boolean
  index: number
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
  purpose: 'content' | 'concept' | 'brief'
}

export type Session = {
  brief?: string
  /** The concept the person picked on the reveal page. */
  chosenConceptId?: string
  concepts: Concept[]
  content?: ContentSpec
  contentError?: string
  createdAt: string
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
  | 'chosenConceptId'
  | 'concepts'
  | 'content'
  | 'contentError'
  | 'formFactor'
  | 'posterior'
  | 'rounds'
  | 'usage'
>
