import 'server-only'
import {and, desc, eq, lt} from 'drizzle-orm'
import {db} from '@/db'
import {designs, sessions} from '@/db/schema'
import type {Session, SessionState} from '@/lib/session/types'

/**
 * Sessions are rows in `sessions`, with the algorithm's working state as one JSON document. Design
 * HTML lives in `designs`. Functions that take a userId enforce ownership; the others are for
 * background work on a session whose ownership was already checked.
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
    chosenDesignId: session.chosenDesignId,
    content: session.content,
    contentError: session.contentError,
    designs: session.designs,
    formFactor: session.formFactor,
    posterior: session.posterior,
    rounds: session.rounds,
    usage: session.usage,
  }
}

async function loadRow(id: string) {
  const [row] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, id))
    .limit(1)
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

/** Load a session without an ownership check. Only for background work. */
export async function loadSession(id: string): Promise<Session | null> {
  const row = await loadRow(id)
  return row ? toSession(row) : null
}

/** Load a session if it belongs to the user. */
export async function loadOwnedSession(
  id: string,
  userId: string,
): Promise<Session | null> {
  const session = await loadSession(id)
  return session?.userId === userId ? session : null
}

/**
 * Read-modify-write a session. Writes are conditional on the version that was read, so concurrent
 * writers (two designs finishing at once, or several server instances) retry instead of
 * overwriting each other. `fn` may run more than once.
 */
export async function updateSession<T>(
  id: string,
  fn: (session: Session) => T,
): Promise<T> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const row = await loadRow(id)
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
      .where(and(eq(sessions.id, id), eq(sessions.version, row.version)))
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

export async function readDesignHtml(
  sessionId: string,
  designId: string,
): Promise<string | null> {
  const [row] = await db
    .select({html: designs.html})
    .from(designs)
    .where(and(eq(designs.id, designId), eq(designs.sessionId, sessionId)))
    .limit(1)
  return row?.html ?? null
}

export async function writeDesignHtml(
  sessionId: string,
  designId: string,
  html: string,
) {
  await db
    .insert(designs)
    .values({html, id: designId, sessionId})
    .onConflictDoUpdate({set: {html}, target: designs.id})
}
