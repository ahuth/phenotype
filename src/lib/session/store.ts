import 'server-only'
import {and, desc, eq, lt} from 'drizzle-orm'
import {db} from '@/db'
import {designs, sessions} from '@/db/schema'
import type {Session, SessionState} from '@/lib/session/types'
import {SESSION_LENGTH} from '@/lib/strategy'

/**
 * Sessions are rows in `sessions`, with the algorithm's working state as one JSON document. Design
 * HTML lives in `designs`. Every function takes the owner and scopes its queries by it, including
 * background work, so there's no way to read or write another user's data by id alone.
 */

/** Sessions untouched for this long are deleted when their owner starts a new one. */
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000

/** How many times a write is retried when another write to the same session got there first. */
const MAX_ATTEMPTS = 20

type SessionRow = typeof sessions.$inferSelect

function toSession(row: SessionRow): Session {
  return {
    ...row.state,
    // Sessions from before product designs had concepts instead; start them without any.
    designs: row.state.designs ?? [],
    choiceLimit: row.state.choiceLimit ?? SESSION_LENGTH,
    createdAt: row.createdAt.toISOString(),
    id: row.id,
    model: row.model,
    prompt: row.prompt,
    provider: row.provider,
    rating: row.rating ?? undefined,
    userId: row.clerkUserId,
  }
}

function toState(session: Session): SessionState {
  return {
    brief: session.brief,
    choiceLimit: session.choiceLimit,
    chosenDesignId: session.chosenDesignId,
    content: session.content,
    contentError: session.contentError,
    designs: session.designs,
    evolution: session.evolution,
    formFactor: session.formFactor,
    posterior: session.posterior,
    rounds: session.rounds,
    usage: session.usage,
  }
}

/**
 * Identifies a session and its owner. Every query on user data takes the owner and puts it in the
 * `where` clause, so a session (or its designs) can never be found or changed through another
 * user's id. A loaded `Session` is itself a `SessionRef`.
 */
export type SessionRef = Pick<Session, 'id' | 'userId'>

function owned(ref: SessionRef) {
  return and(eq(sessions.id, ref.id), eq(sessions.clerkUserId, ref.userId))
}

async function loadRow(ref: SessionRef) {
  const [row] = await db.select().from(sessions).where(owned(ref)).limit(1)
  return row
}

export async function insertSession(session: Session) {
  await db.insert(sessions).values({
    clerkUserId: session.userId,
    createdAt: new Date(session.createdAt),
    id: session.id,
    model: session.model,
    prompt: session.prompt,
    provider: session.provider,
    state: toState(session),
  })
}

/** The session, or null if it doesn't exist or belongs to someone else. */
export async function loadSession(ref: SessionRef): Promise<Session | null> {
  const row = await loadRow(ref)
  return row ? toSession(row) : null
}

/**
 * Read-modify-write a session. Writes are conditional on the version that was read, so concurrent
 * writers (two designs finishing at once, or several server instances) retry instead of
 * overwriting each other. `fn` may run more than once.
 */
export async function updateSession<T>(
  ref: SessionRef,
  fn: (session: Session) => T,
): Promise<T> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const row = await loadRow(ref)
    if (!row) throw new Error('Session not found')
    const session = toSession(row)
    const result = fn(session)
    const written = await db
      .update(sessions)
      .set({
        rating: session.rating ?? null,
        state: toState(session),
        version: row.version + 1,
      })
      .where(and(owned(ref), eq(sessions.version, row.version)))
      .returning({id: sessions.id})
    if (written.length) return result
  }
  throw new Error('Session is busy. Try again.')
}

export async function listSessions(userId: string): Promise<Session[]> {
  const rows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.clerkUserId, userId))
    .orderBy(desc(sessions.createdAt))
  return rows.map(toSession)
}

/** Delete the user's sessions that haven't been touched within the retention period. */
export async function deleteStaleSessions(userId: string) {
  await db
    .delete(sessions)
    .where(
      and(
        eq(sessions.clerkUserId, userId),
        lt(sessions.updatedAt, new Date(Date.now() - RETENTION_MS)),
      ),
    )
}

/** A design's HTML, or null if it doesn't exist or its session belongs to someone else. */
export async function readDesignHtml(
  ref: SessionRef,
  designId: string,
): Promise<string | null> {
  const [row] = await db
    .select({html: designs.html})
    .from(designs)
    .innerJoin(sessions, eq(designs.sessionId, sessions.id))
    .where(and(eq(designs.id, designId), owned(ref)))
    .limit(1)
  return row?.html ?? null
}

export async function writeDesignHtml(
  ref: SessionRef,
  designId: string,
  html: string,
) {
  // An insert can't have a where clause, so check ownership first. The update on conflict is also
  // limited to this session's own design.
  if (!(await loadRow(ref))) throw new Error('Session not found')
  await db
    .insert(designs)
    .values({html, id: designId, sessionId: ref.id})
    .onConflictDoUpdate({
      set: {html},
      setWhere: eq(designs.sessionId, ref.id),
      target: designs.id,
    })
}
