import {defineConfig} from 'drizzle-kit'

export default defineConfig({
  dbCredentials: {
    authToken: process.env.DB_AUTH_TOKEN,
    url: process.env.DB_FILE_NAME!,
  },
  dialect: 'turso',
  out: './migrations',
  schema: './src/db/schema.ts',
})
