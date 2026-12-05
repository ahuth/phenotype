import 'server-only'
import {mkdirSync} from 'node:fs'
import {createClient} from '@libsql/client'
import {migrate} from 'drizzle-orm/libsql/migrator'
import {drizzle} from 'drizzle-orm/libsql/node'
import {DEV_DATABASE_URL} from './config'
import * as schema from './schema'

const url = databaseUrl()

const client = createClient({authToken: process.env.DB_AUTH_TOKEN, url})

export const db = drizzle(client, {schema})

// Migrate when the app starts in production, but not during the build.
if (
  process.env.NODE_ENV === 'production' &&
  process.env.NEXT_PHASE !== 'phase-production-build' &&
  process.env.NO_MIGRATE !== 'true'
) {
  await migrate(db, {migrationsFolder: 'migrations'})
}

/** DB_FILE_NAME, or a local file under .data/ in development. */
function databaseUrl() {
  if (process.env.DB_FILE_NAME) return process.env.DB_FILE_NAME
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.NEXT_PHASE !== 'phase-production-build'
  )
    throw new Error('DB_FILE_NAME is required')
  mkdirSync('.data', {recursive: true})
  return DEV_DATABASE_URL
}
