# Phenotype

Phenotype is design through selection: the user describes what they're designing, then repeatedly picks
which of two designs they prefer. The choices reveal their taste; the system then designs concepts for
their product in that taste. Comparisons start from a pre-built specimen library (`library/`), so they
are instant and free; after a few choices, designs of the user's own product (generated in the
background) join the comparisons.
See [docs/approach.md](docs/approach.md) for the concept, the algorithm and open questions.

Product principles:

- The primary interaction is visual comparison and selection. Never require the user to articulate
  something they could communicate through selection. This is not a chat app.
- Design quality and diversity matter more than algorithm sophistication. A clever choice between two
  mediocre designs is worthless.
- This is a prototype to test a hypothesis. Prefer the shortest path to experiencing the idea. Accounts
  exist (Clerk) so data is owned from the start, but no billing, project management or editors.
- Instrument every model call (tokens, cost, latency). Cost per comparison and per session are
  first-class results of the experiment.

Technical principles:

- Use AI only to render designs and write prose. Choosing comparisons, learning preferences, mutation,
  crossover and token extraction are conventional code.
- Models run through the local, logged-in Claude Code (`claude -p`). No API keys. Keep the integration
  replaceable (`src/lib/ai`): a provider implements one `complete()` call.
- Generated HTML is untrusted: always render it sandboxed (no scripts) and serve it with a restrictive CSP.
- Tune the selection strategy with `npm run simulate` (synthetic user, no AI cost) before trying it live.
- Channel YAGNI. Fight for the smallest system that makes the behavior unsurprising.

Code organization (same conventions as ~/workspace/prism):

- Alphabetize imports (by path) and React component props.
- `src/app` contains only routes, layouts and CSS. `src/components` holds all other components. Business
  logic lives in `src/lib`. Internal URLs go in `src/paths.ts`.
- Prefer server components; use client components only for interactivity, at the lowest level possible.
- Use structured logging in server actions: `console.log({action, status, error?})` before returning.
- Data lives in SQLite via Drizzle (`src/db`): Turso in production, `sqlite.db` locally.
  See [src/db/AGENTS.md](src/db/AGENTS.md).
- Every user is signed in with Clerk. Ownership is enforced in the database: every query on user data
  takes the user id and scopes its `where` clause by it. See [src/db/AGENTS.md](src/db/AGENTS.md).
- Generation state (in-flight concepts) is in memory, so generation assumes
  one server process.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
