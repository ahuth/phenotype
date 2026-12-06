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
4. **Meanwhile**, in the background: the product's screen content is written (one cheap call); after 4
   choices, six _explorations_ of your product are designed in varied styles that fit your picks so far;
   after 12, three _concepts_.
5. **Your product joins the comparisons.** Once two or more designs of your product are ready, rounds
   alternate between library pairs and pairs of your product. Both kinds of choice teach the same model.
6. **Reveal.** What your choices revealed (design qualities and observed traits), the closest library
   designs, and the three designs of your product the model ranks best. Choose one, make new concepts
   from later choices, rate it, take its tokens, or get a brief for a coding agent.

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

## Designs of your product

Judging only the library leaves two gaps: the person never sees their own product until the end, and
it's untested whether taste judged on sample content transfers. So the product joins the comparisons.

- **Explorations** (after 4 choices, 6 of them): Thompson samples from the model, each at least 4 genes
  from the others. Plausible given the picks so far, but varied, so comparing them still teaches
  something. They're prompted like library specimens (genes only), on the product's own content.
- **Concepts** (after 12 choices, 3 of them): the best level of every gene (the model's best guess),
  then two Thompson samples at least 3 genes from it and from every design already made. Prompted with
  the learned leanings and traits.

Every ready design is measured for traits like a specimen, so it has the same features. Product pairs
are chosen like library pairs, among the ready designs; concepts join them too. The reveal shows the
three ready designs the model ranks best, whatever their kind.

Generation takes a while and people choose in a few seconds, so explorations typically arrive around
choice 10-15. Until then rounds are all library.

## Does it work? Simulation

`npm run simulate` runs the real strategy against 300 _synthetic users_: stand-ins for a person, made
of code, so the strategy can be tested over hundreds of sessions at no AI cost. Each synthetic user has:

- A hidden weight for every gene level, and about 25 hidden _interactions_ between pairs of levels
  ("serif, but only on dark").
- A library like the real one, where each specimen may have rendered differently than its genes say
  (15% per gene), and some rendered genes are observable, like the measured traits.
- A per-specimen "execution quality" the genes can't see, and noise in every choice.

- Designs of the product, requested on the real schedule and shown 6 rounds after they're requested.

The metric is the taste match of the best of the 3 concepts made from what was learned: 0 = an average
random design, 1 = the best design local search can find for that user.

| Strategy                         | Round 5 | Round 10 | Round 15 | Round 20 |
| -------------------------------- | ------- | -------- | -------- | -------- |
| Phenotype (library + product)    | 0.29    | 0.35     | 0.40     | 0.45     |
| Library only (informative pairs) | 0.30    | 0.35     | 0.41     | 0.44     |
| Random pairs of unseen specimens | 0.29    | 0.33     | 0.37     | 0.42     |

Honest reading:

- Revealing taste on a fixed library and designing at the end works at least as well as every evolving
  version did (0.36-0.43 at round 20), with no generation and no waiting during the comparisons.
- Choosing pairs "intelligently" is indistinguishable from random pairs of unseen designs (runs vary by
  ±0.02). A library built to cover the design space makes almost every pair informative. The value is
  in the library and the model, not the pair selection. Keep the selection simple unless live sessions
  show otherwise.
- A 25-design library does worse than 50; 100 is no better than 50.
- Product rounds are at least as informative as library rounds, but not clearly more (+0.01 at round
  20, within noise). That's expected: the simulation can't model their real purpose, which is letting
  the person judge their own product and testing whether library taste transfers to it.

## Cost and latency

Every call is metered (model, tokens, estimated cost, latency) and shown in Lab notes and on the reveal
page. Library comparisons cost nothing. A session costs the screen content (one cheap call), six
explorations, three concepts, and the brief if asked for: nine designs. The library is a one-time cost
per form factor: about 50 designs.

Measured earlier, per design via `claude -p`: Opus 5.5 about 100s and $0.30-0.45; Sonnet 5.5 about
50-90s and $0.10-0.19. Designs generate in parallel in the background, so at a normal pace
explorations join the comparisons partway through and concepts are ready or nearly ready at the
reveal.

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
