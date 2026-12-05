import 'server-only'
import {createClient} from '@libsql/client'
import {migrate} from 'drizzle-orm/libsql/migrator'
import {drizzle} from 'drizzle-orm/libsql/node'
import * as schema from './schema'

if (!process.env.DB_FILE_NAME) throw new Error('DB_FILE_NAME is required')

const client = createClient({
  authToken: process.env.DB_AUTH_TOKEN,
  url: process.env.DB_FILE_NAME,
})

export const db = drizzle(client, {schema})

// Migrate when the app starts in production, but not during the build.
if (
  process.env.NODE_ENV === 'production' &&
  process.env.NEXT_PHASE !== 'phase-production-build' &&
  process.env.NO_MIGRATE !== 'true'
) {
  await migrate(db, {migrationsFolder: 'migrations'})
}
