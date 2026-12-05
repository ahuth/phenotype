# Approach

How the first Phenotype prototype works, why it's built this way, and what's still open.

## The loop

1. **Describe.** One sentence about what you're designing.
2. **Fix the content.** One cheap model call turns it into the _content_ of one representative screen:
   product name, navigation, realistic data. Every design renders the same content, so differences
   between designs are visual, not editorial. This keeps the signal clean.
3. **Compare.** Two designs, side by side, at 1440×900. Pick one, both, or neither. Sides are randomized
   every round to cancel position bias.
4. **Learn, then choose the next comparison.** Conventional code, no AI.
5. **Render.** The model only renders the designs the strategy asked for.
6. **Take it away.** The favorite design (HTML), a taste profile, its tokens, a mood board of everything
   you liked, and an on-demand design brief for a coding agent.

## Genotype and phenotype

A design's **genotype** is 10 categorical genes of art direction, not tokens: composition, density,
typography, color strategy, hue family, shape, surface and depth, hierarchy, personality, and graphic
devices (53 levels in total). Each level is a sentence of direction, such as "Editorial: magazine-like
composition with asymmetric columns, big headlines, and content as the hero".

The **phenotype** is the HTML/CSS the model renders from it. The model interprets the genes freely, so the
genome steers without constraining. This is the deliberate trade-off against a design-token optimizer:
the genes are coarse enough to allow fundamentally different compositions, and the statistics only
reason about the genes.

Generation has three operations, mirroring evolution:

- **Fresh**: genes, optionally with a cross-domain _influence_ ("a 1980s scientific instrument panel").
- **Mutate**: the parent's HTML plus "change only these genes". This preserves everything the genome
  doesn't encode, which keeps lineages recognizable and makes single-gene comparisons near-controlled
  experiments.
- **Crossover**: two parents' HTML plus which genes to take from each.

## Learning preferences

A Bayesian Bradley-Terry (probit) model over a design's _features_. Each feature has a Gaussian weight;
a design's utility is the sum of its features' weights. Each choice updates the weights with assumed
density filtering (the TrueSkill update). "Both" and "neither" are weaker observations against an
average design. This gives a mean (what you seem to like) and a variance (what we don't know yet), in
microseconds, with no AI.

A design's features are:

- **Genes**: what we asked the model for ("typography:serif").
- **Observed traits**: what we actually got, which isn't always what we asked for.
  - _Measured_ from the CSS, deterministically: dark/light/mid background, how much saturated color,
    serif/mono/sans-only type, sharp/soft/round corners, flat vs. shadows (`src/lib/traits.ts`).
  - _Described_ by the generator, which ends each design with 4-8 words from a fixed vocabulary
    ("editorial", "playful", "austere"). These catch qualities CSS statistics can't.
- **Lineage**: one weight per design, inherited by its children. It absorbs what the genes and traits
  miss: execution quality, and interactions like "serif, but only on dark".

A choice between designs that differ on many features spreads its credit across all of them, which is
exactly the "noisy signal" problem. The model represents that ambiguity as variance instead of guessing.

## Choosing what to show next

No champion. A pool of up to 8 designs stays alive, and each round shows the pair whose outcome would
teach the model the most:

- **Pair score**: expected information (the outcome is a coin flip _and_ the weights involved are
  uncertain) + how promising the pair is + a bonus for designs you haven't seen yet − a penalty for
  designs still being made, so you rarely wait.
- **Breeding** runs in the background, keeping up to 4 unseen designs ready or in progress. Each new
  design is the most promising of ~30 proposals: samples of your plausible taste (Thompson sampling),
  guided crossovers of favorites (each gene from whichever parent a sampled taste prefers), and pushes
  of the best design along its most promising genes. Proposals are scored optimistically and rewarded
  for being unlike the current pool.
- **Novelty**: every 5th design is as far as possible from everything so far, with a cross-domain
  influence. After "neither", the next one is too, and both rejected designs are retired.
- **Steering**: new designs are told which observed traits you seem drawn to or away from, so the
  model narrows in on qualities the genes can't name. Novel designs ignore it.
- **Culling**: beyond 8 designs, the least promising one you've seen is retired.

Comparing two existing designs costs nothing, so many rounds need no generation at all.

**Lab notes** in the UI shows each round's rationale, the pool, and what has been learned, so you can
judge whether the intelligence is real.

The first version used champion vs. challenger (your favorite against one new design each round). It's in
git history; the simulator keeps naive iteration as a baseline instead.

## Does the intelligence matter? Simulation

`npm run simulate` runs the real strategy code against 300 _synthetic users_: a stand-in for a person,
made of code, so strategies can be compared over hundreds of sessions at no AI cost. Each synthetic
user has:

- A hidden weight for every gene level (how much they like "serif", "dark", ...).
- About 25 hidden _interactions_ between pairs of levels ("serif, but only on dark"). These create
  local optima: improving one gene at a time can get stuck.
- _Rendering drift_: each gene has a 15% chance of coming out differently than requested, and the user
  judges what was rendered. Four genes are observable, like the real app's measured traits.
- A per-design "execution quality" the genes can't see, and noise in every choice.
- _Latency_: a design takes 5 rounds to generate (~100s per design, ~15-20s per choice).

The metric is how good the design Phenotype would hand over is for that user: 0 = an average random
design, 1 = the best design local search can find for them.

| Strategy                          | Round 5 | Round 10 | Round 20 | Designs generated | Rounds spent waiting |
| --------------------------------- | ------- | -------- | -------- | ----------------- | -------------------- |
| Phenotype                         | 0.20    | 0.27     | 0.36     | 19                | 3.6                  |
| Naive (last pick vs. a variation) | 0.24    | 0.32     | 0.40     | 21                | 20                   |
| Random pairs                      | 0.16    | 0.19     | 0.24     | 40                | 20                   |

Honest reading:

- Phenotype trades some final quality for almost never waiting: about 4 waits in 20 rounds instead of
  every round. With ~100s per design, that is the difference between a 30-minute session and a 5-minute
  one.
- Naive iteration still finds slightly better designs in simulation. Its strength is that it keeps the
  actual winner and mutates its HTML, which is hill-climbing on real (not modeled) taste. Champion vs.
  challenger, which this replaced, scored about 0.43.
- Learning from lineage closed most of the gap; observed traits help too.
- The simulation can't see what the pool is for: diversity, not getting stuck on one look early, and a
  taste profile in terms of what you actually saw. Live sessions are the real test.

## Cost and latency

Every call is metered: model, input/output/cache tokens, estimated cost, latency, round. The UI shows
cost per comparison and per session. The design system prompt is cached across a session.

AI is only used for the screen content (once), rendering designs (about one per round), and the brief
(on demand). Everything else is deterministic, including tokens, which are read from the winner's
`:root` custom properties.

First measured run (Claude Opus 5.5, medium effort, via `claude -p`):

| Call            | Output tokens | Cost (API-equivalent) | Time  |
| --------------- | ------------- | --------------------- | ----- |
| Screen content  | 2.5k          | $0.06                 | 22s   |
| Design (fresh)  | 14-15k        | $0.31-0.34            | ~105s |
| Design (mutate) | 16k           | $0.47                 | 107s  |

That's about $0.35-0.50 per comparison, so a 15-comparison exploration costs roughly $6-7 on Opus.
Sonnet 5.5 would be about half that, and Haiku 5.5 far less, if the quality holds up.

**Latency is the biggest UX risk**: about 100 seconds per design. With the API provider, designs stream
into the frame as they're generated (`claude -p` doesn't stream). Phenotype hides most of it by
breeding up to 4 designs in parallel while you compare existing ones. The next levers are a faster model
for mutations, lower effort and shorter HTML.

## Evaluating it

- **Per session**: the final 1-5 "would you build this?" rating, number of comparisons, and cost.
- **Vs. naive iteration**: the simulator compares against it at no cost. If live sessions disappoint,
  a naive mode is the first thing to bring back for a side-by-side.
- **Vs. prompting**: for the same description, spend 15 minutes prompting a coding agent directly, then
  15 minutes in Phenotype. Which result would you build?
- **Qualitative**: did it surface something you wouldn't have asked for? Did the taste profile ring true?

## Open questions and next steps

- **Design quality** is the main risk. Try different models, efforts, and a stronger system prompt. A
  curated set of reference directions might help seed the opening round.
- **Latency**: a faster model for mutations and a stronger one for fresh designs.
- **Element-level likes**: click a region to say "this", feeding a design-specific (not gene) signal.
- **Interaction effects and unnamed qualities**: a learned embedding of rendered designs (e.g. from
  screenshots) instead of, or alongside, hand-written genes and traits.
- **Trait honesty**: the generator describes its own design after being steered toward traits, so it
  may over-claim them. Compare its words with the measured traits, or use a separate cheap critic call.
- **Gene vocabulary**: let the model propose new genes from what the user keeps picking.
- **Multiple screens**: apply the winning direction to a second screen to check it generalizes.
- **Hosting**: accounts (Clerk) and a database (Turso) are in place. Before hosting, generation needs
  to survive multiple server instances (it's tracked in memory), and API usage needs a per-user cap.
