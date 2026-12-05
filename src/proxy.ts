import {clerkMiddleware} from '@clerk/nextjs/server'

// No contentSecurityPolicy option: Clerk would set a CSP on every response, and the design route
// sets its own sandboxing CSP for untrusted HTML.
export default clerkMiddleware({
  authorizedParties: [process.env.APP_URL || 'http://localhost:3000'],
})

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
    // Always run for Clerk-specific frontend API routes
    '/__clerk/(.*)',
  ],
}
