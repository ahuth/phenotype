# Phenotype

Design through selection. Describe what you want to design, then keep answering one question:
**which do you prefer?** Phenotype learns your taste from your choices and decides what to show next.

## Run it

```sh
npm install
cp .env.example .env.local   # optional
npm run db:migrate           # create the local database (after `npm run db:generate`)
npm run dev
```

Sign-in uses Clerk. With no Clerk keys, development runs in Clerk's keyless mode. Data is stored in
SQLite: `.data/phenotype.db` locally, or Turso when `DB_FILE_NAME` and `DB_AUTH_TOKEN` are set.

With no `ANTHROPIC_API_KEY`, Phenotype uses your logged-in Claude Code (`claude -p`). To use the API
instead, set `ANTHROPIC_API_KEY` (or run `ant auth login` and set `PHENOTYPE_PROVIDER=anthropic`).
`PHENOTYPE_MODEL` picks the model (default `claude-opus-5-5`; `claude-sonnet-5-5` is about half the cost).

## Using it

- `←` / `→` pick a side, `B` both are good, `N` neither, `F` view full size, `Space` flip between them.
- **Lab notes** shows what each round is testing, what's been learned, and what it has cost.
- **I like where this is going** shows your direction: the favorite design, your learned taste profile,
  extracted tokens, a mood board, and a design brief you can hand to a coding agent. Rate it 1-5.
- Start a **Naive baseline** exploration to compare against simple "iterate on the winner".

## Other commands

- `npm run simulate`: compare selection strategies against a synthetic user (no AI cost).
- `npm run validate`: format, lint, types and tests.
- `npm run db:generate` after changing `src/db/schema.ts`, then `npm run db:migrate`. Production
  migrates on startup.
