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

- `←` / `→` pick a side, `↑` both are good, `↓` neither, `F` view full size, `Space` flip between them.
- Comparisons are instant: they come from a pre-built library of design languages (`library/`). After
  2 choices, your own product starts evolving in the background; once ready, rounds alternate between
  the library and your product. Every design stays in an archive, and each choice on your product
  makes one more: something new, an edit of the best, a combination of two good ones, or a test of
  what decided your last pick. Every third pair of your product is a close-up of one region of both.
- A session ends after 30 choices.
- **Lab notes** shows what each round is testing and what's been learned.
- **Reveal my taste** shows what your choices revealed and the best designs of your product, and three concepts designed from what was learned (after 20 choices). Choose
  one, rate it 1-5, take its tokens, write a brief for a coding agent, or make 10 more choices.
- Product designs use `PHENOTYPE_MODEL` from `.env`. Sonnet (`claude-sonnet-5-5`) matches the library's
  quality at about $0.07 per design; Haiku is much cheaper and visibly weaker.

## Other commands

- `npm run library:build -- <desktop|mobile> [count] [--subject <id>]`: build or top up a specimen
  library: whole pages and UI elements of many subjects (`src/lib/subjects.ts`), balanced
  automatically, or only `--subject` (up to `count` of it). About $0.05-0.10
  per design on Sonnet. Use `--model` to pick the model.
- `npm run simulate`: test the elicitation strategy against synthetic users (no AI cost).
- `npm run validate`: format, lint, types and tests.
- `npm run db:generate` after changing `src/db/schema.ts`, then `npm run db:migrate`. Production
  migrates on startup.
