# Phenotype

Design through selection. Describe what you want to design, then keep answering one question:
**which do you prefer?** Your choices reveal your taste; Phenotype then designs concepts for your
product in that taste.

## Run it

```sh
npm install
cp .env.example .env
npm run db:migrate   # create the local database (after `npm run db:generate`)
npm run library:build -- desktop 100   # once per form factor; also `mobile`
npm run dev
```

Sign-in uses Clerk. With no Clerk keys, development runs in Clerk's keyless mode. Data is stored in
SQLite at `DB_FILE_NAME`: `sqlite.db` locally, or Turso with `DB_AUTH_TOKEN`.

Designs are rendered by your logged-in Claude Code (`claude -p`), so usage counts against your Claude
plan. There's no API key support. `PHENOTYPE_MODEL` picks the model (`claude-sonnet-5-5` in
`.env.example`; `claude-opus-5-5` is about twice the cost).

## Using it

- `←` / `→` pick a side, `B` both are good, `N` neither, `F` view full size, `Space` flip between them.
- Comparisons are instant: they come from a pre-built library of design languages (`library/`). After
  4 choices, six versions of your own product are designed in the background, in varied styles that fit
  your picks; once ready, rounds alternate between the library and your product.
- **Lab notes** shows what each round is testing and what's been learned.
- **Reveal my taste** shows what your choices revealed and the three designs of your product that best
  fit it (concepts start in the background after 12 choices). Choose one, rate it 1-5, take its tokens, or write a brief for a
  coding agent.

## Other commands

- `npm run library:build -- <desktop|mobile> [count]`: build or top up a specimen library: whole pages
  and UI elements of many subjects (`src/lib/subjects.ts`), balanced automatically. About $0.05-0.10
  per design on Sonnet. Use `--model` to pick the model.
- `npm run simulate`: test the elicitation strategy against synthetic users (no AI cost).
- `npm run validate`: format, lint, types and tests.
- `npm run db:generate` after changing `src/db/schema.ts`, then `npm run db:migrate`. Production
  migrates on startup.
