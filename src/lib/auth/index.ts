import 'server-only'
import {auth} from '@clerk/nextjs/server'
import {cache} from 'react'

/** The signed-in user's Clerk id. Redirects to sign-in (pages) or responds 404 (otherwise). */
export const requireUser = cache(async function requireUser() {
  const {userId} = await auth.protect()
  return userId
})
