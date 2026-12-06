# Database

- Never hand-write SQL migrations. Edit `schema.ts` and run `npm run db:generate` so the snapshots stay in sync.
- Every table has `createdAt` and `updatedAt`, and an opaque nanoid primary key.
- Every function that queries user data takes the owner's Clerk user id (for sessions, a `SessionRef`
  of `{id, userId}`) and puts it in the query's `where` clause. Never load or change a row by its id
  alone, then check the owner in code: a row someone doesn't own must be impossible to find. Tables
  without `clerkUserId` (like `designs`) join to their owning table. An insert can't take a `where`,
  so check ownership with a scoped query first. Background work follows the same rule: it's given the
  owner when it's scheduled. When organizations come, the scope becomes the org, in the same place.
- No unbounded growth: old sessions are deleted on demand when a user starts a new one.
