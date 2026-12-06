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
   Instant and free: nothing is generated while you compare. Sides are randomized to cancel position
   bias, and you never see a design twice while there are unseen ones left.
3. **Learn, then choose the next pair.** Conventional code, no AI.
4. **Meanwhile**, the product's screen content is written in the background (one cheap call), and after
   10 choices three concepts for the product start generating, so they're ready at the reveal.
5. **Reveal.** What your choices revealed (design qualities and observed traits), the closest library
   designs, and three concepts for your product: the model's best guess and two plausible alternatives.
   Choose one, make new ones from later choices, rate it, take its tokens, or get a brief for a coding
   agent.

## The specimen library

About 50 design languages per form factor, rendered once on neutral sample content (a studio project
management app, `SAMPLE_CONTENT` in `src/lib/library.ts`) and shared by every session. Built and topped
up with `npm run library:build -- desktop 50` through the local `claude -p`. Files live in
`library/<formFactor>/` (a manifest plus one HTML file per specimen).

Specimens are chosen to cover the design space: each new one is the genome farthest from everything
already in the library. Every 5th also gets a cross-domain influence ("a 1980s scientific instrument
panel") to escape the generic AI aesthetic.

Judging specimens on sample content rather than your own product is the bet that makes comparisons
instant and free. It needs testing: does taste revealed on a generic screen transfer to your product?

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

## Concepts

Three genomes from the learned weights: the best level of every gene (the model's best guess), then
two Thompson samples (plausible tastes) that differ from the others by at least 3 genes. Each is
rendered for the person's own product content, with their learned leanings and traits in the prompt.

## Does it work? Simulation

`npm run simulate` runs the real strategy against 300 _synthetic users_: stand-ins for a person, made
of code, so the strategy can be tested over hundreds of sessions at no AI cost. Each synthetic user has:

- A hidden weight for every gene level, and about 25 hidden _interactions_ between pairs of levels
  ("serif, but only on dark").
- A library like the real one, where each specimen may have rendered differently than its genes say
  (15% per gene), and some rendered genes are observable, like the measured traits.
- A per-specimen "execution quality" the genes can't see, and noise in every choice.

The metric is the taste match of the best of the 3 concepts made from what was learned: 0 = an average
random design, 1 = the best design local search can find for that user.

| Strategy                    | Round 5 | Round 10 | Round 15 | Round 20 |
| --------------------------- | ------- | -------- | -------- | -------- |
| Phenotype (informative)     | 0.30    | 0.34     | 0.40     | 0.41     |
| Random pairs of unseen ones | 0.30    | 0.33     | 0.39     | 0.42     |

Honest reading:

- Revealing taste on a fixed library and designing at the end works at least as well as every evolving
  version did (0.36-0.43 at round 20), with no generation and no waiting during the comparisons.
- Choosing pairs "intelligently" is indistinguishable from random pairs of unseen designs (runs vary by
  ±0.02). A library built to cover the design space makes almost every pair informative. The value is
  in the library and the model, not the pair selection. Keep the selection simple unless live sessions
  show otherwise.
- A 25-design library does worse than 50; 100 is no better than 50.

## Cost and latency

Every call is metered (model, tokens, estimated cost, latency) and shown in Lab notes and on the reveal
page. Comparisons cost nothing. A session costs the screen content (one cheap call), three concepts,
and the brief if asked for. The library is a one-time cost per form factor: about 50 designs.

Measured earlier, per design via `claude -p`: Opus 5.5 about 100s and $0.30-0.45; Sonnet 5.5 about
50-90s and $0.10-0.19. Concepts generate in parallel in the background after 10 choices, so at a
normal pace they're ready or nearly ready at the reveal.

## Evaluating it

- **Per session**: the 1-5 "would you build this?" rating of the chosen concept, number of comparisons,
  and cost.
- **Does library taste transfer?** Do concepts for your product feel like the specimens you picked?
- **Vs. prompting**: for the same description, spend 15 minutes prompting a coding agent directly, then
  15 minutes in Phenotype. Which result would you build?
- **Qualitative**: did it surface something you wouldn't have asked for? Did the revealed taste ring
  true?

## Open questions and next steps

- **Library quality and source**: the library could include real-world designs (screenshots of sites
  and apps, refreshed periodically by a script), tagged with the same features. That needs a screenshot
  pipeline, a way to tag designs that have no genes (measured traits plus a vision model), and care with
  rights to the images. Generated specimens come first because they share content, which isolates style.
- **Library size**: is 50 enough? The simulation suggests diminishing returns, but real taste may be
  more particular.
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
