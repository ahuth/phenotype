import {defineConfig} from 'drizzle-kit'
import {DEV_DATABASE_URL} from './src/db/config'

export default defineConfig({
  dbCredentials: {
    authToken: process.env.DB_AUTH_TOKEN,
    url: process.env.DB_FILE_NAME || DEV_DATABASE_URL,
  },
  dialect: 'turso',
  out: './migrations',
  schema: './src/db/schema.ts',
})
