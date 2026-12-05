# Database

- Never hand-write SQL migrations. Edit `schema.ts` and run `npm run db:generate` so the snapshots stay in sync.
- Every table has `createdAt` and `updatedAt`, and an opaque nanoid primary key.
- Every query on user data is scoped by `clerkUserId`. Background work may load a session by id
  only after an entry point has checked ownership.
- No unbounded growth: old sessions are deleted on demand when a user starts a new one.
