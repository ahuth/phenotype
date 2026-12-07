# Approach

How the Phenotype prototype works, why it's built this way, and what's still open.

## The idea: reveal taste, then design

Phenotype is an eye exam for design taste. Choosing between two designs, again and again, reveals
preferences the person may not be able to name. The comparisons exist to _reveal_ the taste, not to
evolve a design: they stay diverse throughout instead of converging on one look. What converges is the
model's picture of the person. Concepts for their own product are designed from that picture at the end.

An earlier version evolved designs (champion vs. challenger, then a bred population). It converged on
one look too early, every round waited on generation, and it repeated near-identical designs. It's in
git history.

## The loop

1. **Describe.** One sentence about what you're designing, and the form factor (desktop web app or
   mobile app).
2. **Compare.** Two design languages side by side from a pre-built library. Pick one, both, or neither.
   Instant and free: nothing is generated while you wait. Sides are randomized to cancel position bias,
   and you never see a design twice while there are unseen ones left.
3. **Learn, then choose the next pair.** Conventional code, no AI.
4. **Meanwhile**, in the background: the product's screen content is written (one cheap call, which
   also names the library subjects most like it, so every other library round shows one); after 2
   choices, your product starts evolving in four _lines_ (below).
5. **Your product joins the comparisons.** Once designs of two lines are ready, rounds alternate between
   library pairs and pairs of your product. Every third pair of your product is a _close-up_: both
   designs zoomed in on the same region of the first screen (the navigation, the headline, the main
   content), a crop at no generation cost. A close-up teaches the look (type, color, shape, surface),
   not the page's composition and hierarchy. Both kinds of choice teach the same model. After 20
   choices, three _concepts_ are designed from what was learned.
6. **Reveal**, automatically after 30 choices. What your choices revealed (design qualities and observed traits), the closest library
   designs, and the best designs of your product: the lines' latest and the concepts. Choose one, rate
   it, take its tokens, get a brief for a coding agent, or make 10 more choices.

## The specimen library

Design languages rendered once per form factor and shared by every session. They're about taste in
general, not your product: a calendar designer judges landing pages and data tables too, on the bet
that taste carries across products. Your own product shows up in the product rounds instead.

Each specimen has a **subject** (`src/lib/subjects.ts`): either a whole page (dashboard, agent IDE,
landing page, messaging app, storefront, terminal app) or a single UI element (data table, navigation
sidebar, chat thread, command palette, metrics and charts, pricing, settings form). The model invents
each specimen's content within its subject. Elements are cheaper to make and quicker to judge, and
show type, shape, surface and color clearly; only whole pages show composition, hierarchy and density.
A subject can carry a constraint of its medium: terminal apps are drawn as a monospace character grid.

A library round always compares two specimens of the same subject: the same thing in two styles.
Subjects take turns, least shown first, so the library's variety shows up even though it's lopsided
(the first library was 50 dashboards); within the subject, it's the most informative unseen pair.
Every choice updates the same model of genes and traits, whatever the subject.

Built and topped up with one command, `npm run library:build -- desktop 100`, through the local
`claude -p`. Each new specimen goes to the subject with the fewest specimens. Files live in
`library/<formFactor>/`: a manifest (every specimen with its subject, genome and traits) plus one HTML
file per specimen.

Specimens are chosen to cover the design space: each new one is the genome farthest from everything
already in the library. Every 5th also gets a cross-domain influence ("a 1980s scientific instrument
panel") to escape the generic AI aesthetic.

Judging specimens of other products rather than your own is the bet that makes comparisons instant
and free. It needs testing: does taste revealed on a landing page or a data table transfer to your
product? Product rounds measure it: do your picks there agree with what library rounds predicted?

## Genotype and phenotype

A design's **genotype** is 10 categorical genes of art direction, not tokens: composition, density,
typography, color strategy, hue family, shape, surface and depth, hierarchy, personality, and graphic
devices (53 levels in total). Each level is a sentence of direction, such as "Editorial: magazine-like
composition with asymmetric columns, big headlines, and content as the hero".

The **phenotype** is the HTML/CSS the model renders from it. The model interprets the genes freely, so
the genome steers without constraining. The genes are coarse enough to allow fundamentally different
compositions, which keeps this from being a design-token optimizer.

## Learning preferences: the hypotheses

A Bayesian Bradley-Terry (probit) model over a design's _features_. Each feature has a Gaussian weight;
a design's utility is the sum of its features' weights. Each choice updates the weights with assumed
density filtering (the TrueSkill update). "Both" and "neither" are weaker observations against an
average design.

These weights are the hypotheses about the person's taste, explicit in the code: "prefers serif type"
is a weight with a mean (which way it leans) and a variance (how sure we are). They're never shown as
hypotheses, but the reveal page is a readout of them.

A design's features are:

- **Genes**: what the library asked the model for ("typography:serif").
- **Observed traits**: what the model actually rendered, which isn't always what was asked for.
  - _Measured_ from the CSS, deterministically: dark/light/mid background, how much saturated color,
    serif/mono/sans-only type, sharp/soft/round corners, flat vs. shadows (`src/lib/traits.ts`).
  - _Described_ by the generator, which ends each design with 4-8 words from a fixed vocabulary
    ("editorial", "playful", "austere"). These catch qualities CSS statistics can't.

## Choosing the next pair

The pair whose outcome the model can't predict, on the features it's least sure about: expected
information, scored as `sd × (1 − |2p − 1|)` of the utility difference, among designs you haven't seen
yet. The first pair is simply the two most different designs. No pair is ever shown twice.

## Designs of your product: evolution

Judging only the library leaves two gaps: the person never sees their own product until the end, and
it's untested whether taste judged on other products transfers. So the product joins the comparisons,
and evolves (`src/lib/evolution.ts`). An earlier single-population version converged on one look and
showed near-twins. Two versions avoid that; new sessions use the archive.

**Archive (default).** No design dies, and none becomes "the" basis: every design of the product stays
in an archive the model scores. After 2 choices, four seeds start far apart (Thompson samples at least
5 genes apart). Product rounds compare any two archived designs that differ in at least 3 genes,
unseen ones first. After each choice on the product, a planner (conventional code) makes one new design
in one of four modes, weighted among those that apply:

- **Explore** (50%): a design far from everything in the archive, to discover unknown preferences.
- **Exploit** (20%): the best-scoring design, edited in 1-2 genes where a Thompson sample differs from
  it (what the model is unsure of).
- **Recombine** (15%): the two best-scoring designs that differ, combined: the structure of one with
  the look of the other, whichever combination the model prefers.
- **Disambiguate** (15%): after a pick between designs that differ in several genes, the winner with the
  one gene the model is least sure decided it taken from the loser. It's compared with the winner as
  soon as it's ready: a near-twin on purpose, to learn which difference mattered.

Edits and combinations rework the parents' actual HTML rather than generating from scratch.

**Lines.** Four separate lineages (an island model). Product rounds compare the latest designs of two
lines; a winning line gets an edit or a combination with another line; a line whose design loses twice
is retired and a newcomer far from the others replaces it.

**Concepts** (after 10 choices on the product, 3 of them): the best level of every gene (the model's
best guess), then two Thompson samples at least 3 genes from it and every design made. They join the
comparisons too. At most 16 designs per session plus concepts, which bounds the cost.

Every ready design is measured for traits like a specimen, so it has the same features. The reveal
shows the best-scoring designs. Generation takes 20-60 seconds and people choose in a few seconds, so
designs arrive while the person keeps choosing in the library. Nobody waits on a generation.

## Does it work? Simulation

`npm run simulate` runs the real strategy against 300 _synthetic users_: stand-ins for a person, made
of code, so the strategy can be tested over hundreds of sessions at no AI cost. Each synthetic user has:

- A hidden weight for every gene level, and about 25 hidden _interactions_ between pairs of levels
  ("serif, but only on dark").
- A library like the real one, where each specimen may have rendered differently than its genes say
  (15% per gene), and some rendered genes are observable, like the measured traits.
- A per-specimen "execution quality" the genes can't see, and noise in every choice.

- Designs of the product, requested on the real schedule and shown 6 rounds after they're requested.
  Edits keep how their parent rendered what they don't change, including most of its execution
  quality; only changed genes can drift.

The metric is the taste match of the best of the 3 concepts made from what was learned: 0 = an average
random design, 1 = the best design local search can find for that user.

Two metrics, over 30 rounds (a session's length, library and product rounds interleaved):
_concepts_, the best of 3 concepts made from what was learned, and _best design_, the best design of
the product actually made so far (library-only and random make none).

| Strategy                         | Metric      | Round 10 | Round 20 | Round 30 |
| -------------------------------- | ----------- | -------- | -------- | -------- |
| Archive (library + product)      | concepts    | 0.35     | 0.42     | 0.47     |
|                                  | best design | 0.25     | 0.32     | 0.41     |
| Lines (library + product)        | concepts    | 0.34     | 0.41     | 0.46     |
|                                  | best design | 0.24     | 0.31     | 0.39     |
| Library only (informative pairs) | concepts    | 0.35     | 0.42     | 0.47     |
| Random pairs of unseen specimens | concepts    | 0.35     | 0.41     | 0.46     |

Archive mixes (500 users each), best design at round 30: explore only 0.45, explore-heavy (the
default) 0.43, explore plus disambiguate 0.43, equal-ish weights 0.40. Concepts were 0.47-0.48 for
every mix.

Honest reading:

- Revealing taste on a fixed library and designing at the end works at least as well as every evolving
  version did (0.36-0.43 at round 20), with no generation and no waiting during the comparisons.
- Choosing pairs "intelligently" is indistinguishable from random pairs of unseen designs (runs vary by
  ±0.02). A library built to cover the design space makes almost every pair informative. The value is
  in the library and the model, not the pair selection. Keep the selection simple unless live sessions
  show otherwise.
- A 25-design library does worse than 50; 100 is no better than 50.
- Product rounds teach the model about as much as library rounds (within noise). The simulation can't
  model their real purpose: letting the person judge their own product, and testing whether library
  taste transfers to it.
- **Evolution doesn't beat designing from the model, in simulation.** Concepts from the model's best
  guess (0.47) beat the best design evolution made (0.41) by round 30, so the reveal shows both. Fresh
  designs informed by the model beat edits: exploring only made the best designs. Whether edits and
  combinations of a design the person liked _look_ better than fresh ones is exactly what the
  simulation can't tell (it has no notion of rendered quality), so that's for live sessions.
- **Disambiguation doesn't speed up learning**, in simulation (within noise). Pairs that differ in
  several genes already separate their effects over a session, as in choice-based conjoint.
- **Archive vs. lines**: the archive is slightly better on both metrics (within noise), and is simpler
  to reason about: nothing is thrown away.
- **Concepts should use the best guess even where it's weak.** Anchoring concepts on the best design
  made so far and applying only confidently learned genes scored 0.30 vs. 0.43: a weak preference is
  still better evidence than none.

## Cost and latency

Every call is metered (model, tokens, estimated cost, latency) and shown in Lab notes and on the reveal
page. Library comparisons cost nothing. A session costs the screen content (one cheap call), up to 16
designs of the product (seeds, edits, combinations and newcomers), three concepts, and the brief if
asked for. On Sonnet that's about $0.07 per design, so up to about $1.30 per session. The library is
a one-time cost per form factor: about 100 designs.

Measured earlier, per design via `claude -p`: Opus 5.5 about 100s and $0.30-0.45; Sonnet 5.5 about
50-90s and $0.10-0.19 (later library builds: 30-45s and $0.06-0.07). Haiku 5.5 is about $0.003 per
design and faster, but visibly weaker than the Sonnet-built library. Designs generate in parallel in
the background.

## Evaluating it

- **Per session**: the 1-5 "would you build this?" rating of the chosen concept, number of comparisons,
  and cost.
- **Does library taste transfer?** Do concepts for your product feel like the specimens you picked?
  Session data can answer it: do product-round choices agree with what library rounds predicted?
- **Vs. prompting**: for the same description, spend 15 minutes prompting a coding agent directly, then
  15 minutes in Phenotype. Which result would you build?
- **Qualitative**: did it surface something you wouldn't have asked for? Did the revealed taste ring
  true?

## Open questions and next steps

- **Library roadmap** (see [the plan](../plans/2026-12-06-adaptive-exploration.md)): pages and
  elements of many subjects are in place. Next, curated real-world designs stored as HTML snapshots and
  tagged by measured traits. HTML rather than images keeps trait measurement, token extraction and
  sandboxed rendering working for every specimen.
- **Library size**: with about 13 subjects, is 100 per form factor enough? The simulation suggests
  diminishing returns past 50 in one pool, but real taste may be more particular.
- **Element-level likes**: click a region to say "this", feeding a specimen-specific signal.
- **Interaction effects and unnamed qualities**: a learned embedding of rendered designs (e.g. from
  screenshots) alongside the hand-written genes and traits.
- **Trait honesty**: the generator describes its own design, so it may over-claim. Compare its words
  with the measured traits, or use a separate cheap critic call.
- **Multiple screens**: apply the chosen concept's direction to a second screen to check it generalizes.
- **Hosting**: accounts (Clerk) and a database (Turso) are in place. Before hosting, generation needs to
  survive multiple server instances (it's tracked in memory), the library files need to ship with the
  app, and it needs a hosted model provider (e.g. Vercel's AI integration) with strict per-user limits,
  since `claude -p` only works locally.
