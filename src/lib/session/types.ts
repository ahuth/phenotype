import type {Genome} from '@/lib/genome'
import type {Posterior} from '@/lib/preference'

export type Mode = 'adaptive' | 'naive'

/** How a design's HTML was (or will be) produced from its parents. */
export type Operation =
  | {kind: 'fresh'; influence?: string}
  | {kind: 'mutate'; parentId: string}
  | {kind: 'crossover'; parentIds: [string, string]}

export type Design = {
  createdAt: string
  error?: string
  genome: Genome
  id: string
  op: Operation
  round: number
  status: 'pending' | 'ready' | 'error'
}

export type Strategy =
  | 'opening'
  | 'evolve'
  | 'refine'
  | 'disambiguate'
  | 'crossover'
  | 'wildcard'
  | 'explore'
  | 'naive'

export type Choice =
  {kind: 'pick'; winnerId: string} | {kind: 'both'} | {kind: 'neither'}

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
  strategy: Strategy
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
  round?: number
}

export type Session = {
  brief?: string
  content?: ContentSpec
  contentError?: string
  createdAt: string
  designs: Design[]
  id: string
  mode: Mode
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
  | 'content'
  | 'contentError'
  | 'designs'
  | 'posterior'
  | 'rounds'
  | 'usage'
>
