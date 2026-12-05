import {index, integer, sqliteTable, text} from 'drizzle-orm/sqlite-core'
import {nanoid} from 'nanoid'
import type {Mode, SessionState} from '@/lib/session/types'

const timestamps = {
  createdAt: integer('created_at', {mode: 'timestamp'})
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', {mode: 'timestamp'})
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date()),
}

/**
 * One exploration. Columns hold what's listed, sorted or filtered on; everything the selection
 * algorithm reads and writes as a whole (designs, rounds, posterior, usage) is one JSON document.
 */
export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => nanoid()),
    clerkUserId: text('clerk_user_id').notNull(),
    prompt: text('prompt').notNull(),
    mode: text('mode').$type<Mode>().notNull(),
    provider: text('provider').notNull(),
    model: text('model').notNull(),
    /** 1-5, the user's own verdict at the end. */
    rating: integer('rating'),
    state: text('state', {mode: 'json'}).$type<SessionState>().notNull(),
    /** Incremented on every write, for optimistic concurrency across processes. */
    version: integer('version').notNull().default(0),
    ...timestamps,
  },
  (table) => [
    index('sessions_user_created_idx').on(table.clerkUserId, table.createdAt),
  ],
)

/**
 * Rendered HTML of a design, kept out of the session document because each is 40-60KB and only
 * needed when it's shown. The design's metadata lives in `sessions.state.designs`.
 */
export const designs = sqliteTable(
  'designs',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, {onDelete: 'cascade'}),
    html: text('html').notNull(),
    ...timestamps,
  },
  (table) => [index('designs_session_idx').on(table.sessionId)],
)
