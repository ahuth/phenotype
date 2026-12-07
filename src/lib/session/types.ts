import type {FormFactor} from '@/lib/form-factors'
import type {Genome} from '@/lib/genome'
import type {Posterior} from '@/lib/preference'
import type {SubjectId} from '@/lib/subjects'

/**
 * How a design of the person's product came about (see evolution.ts):
 * - seed: the start of a line, in a plausible style far from the other lines.
 * - mutation: an edit of the line's winning design, changing a gene or two.
 * - crossover: the line's winning design combined with another line's.
 * - newcomer: the start of a new line, replacing one that kept losing.
 * - disambiguation: a favored design with one gene taken from the design it beat, to test which
 *   difference decided the choice (archive mode).
 * - concept: designed from scratch from the model's best guess.
 * - exploration: older sessions, before lines.
 */
export type DesignKind =
  | 'concept'
  | 'crossover'
  | 'disambiguation'
  | 'exploration'
  | 'mutation'
  | 'newcomer'
  | 'seed'

/** lines: separate lineages that replace their losers. archive: every design stays, four modes. */
export type EvolutionMode = 'archive' | 'lines'

/** A design of the person's own product. */
export type Design = {
  /** What a mutation or crossover changed, in plain language. */
  change?: string
  createdAt: string
  error?: string
  genome: Genome
  id: string
  kind: DesignKind
  /** The lineage it belongs to. Product rounds compare the latest design of different lines. */
  line?: number
  /** Mutations have one parent; crossovers two: structure from the first, look from the second. */
  parentIds?: string[]
  /** Set when it lost too often: its line stops being compared. */
  retired?: boolean
  status: 'pending' | 'ready' | 'error'
  /** Observed in the rendered HTML (see traits.ts), once ready. */
  traits?: string[]
}

export type Choice =
  {kind: 'pick'; winnerId: string} | {kind: 'both'} | {kind: 'neither'}

/** library: two specimens from the library. product: two designs of the person's product. */
export type RoundKind = 'library' | 'product'

/** One comparison of two designs. */
/** The center of a close-up, as fractions of the width and height of the design's first screen. */
export type Crop = {x: number; y: number}

export type Round = {
  aId: string
  bId: string
  choice?: Choice
  /** A close-up: both designs zoomed in on the same region. Unset: whole designs. */
  crop?: Crop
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
  /** Library subjects closest to what's being designed, most relevant first. */
  subjects?: SubjectId[]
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
  /** How the product's designs evolve (see evolution.ts). Unset: lines. */
  evolution?: EvolutionMode
  /** Choices before the session ends at the reveal, library and product alike. Can be extended. */
  choiceLimit: number
  rounds: Round[]
  usage: UsageEvent[]
  /** Clerk user id of the owner. */
  userId: string
}

/** The part of a session stored as one JSON document (`sessions.state`). */
export type SessionState = Pick<
  Session,
  | 'brief'
  | 'choiceLimit'
  | 'chosenDesignId'
  | 'content'
  | 'contentError'
  | 'designs'
  | 'evolution'
  | 'formFactor'
  | 'posterior'
  | 'rounds'
  | 'usage'
>
