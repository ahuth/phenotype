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

A Bayesian Bradley-Terry (probit) model: each gene level has a Gaussian weight; a design's utility is the
sum of its genes' weights. Each choice updates the weights with assumed density filtering (the TrueSkill
update). "Both" and "neither" are weaker observations against an average design. This gives a mean (what
you seem to like) and a variance (what we don't know yet), in microseconds, with no AI.

A choice between designs that differ on many genes spreads its credit across all of them, which is exactly
the "noisy signal" problem. The model represents that ambiguity as variance instead of guessing.

## Choosing the next comparison

Almost every round is **champion vs. challenger**, like an eye exam's "1 or 2?". The champion's HTML is
reused, so most rounds cost one generation, not two.

| Strategy          | When                                               | What                                                                                                                                                                            |
| ----------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Opening**       | Round 1                                            | Two designs that differ on every gene.                                                                                                                                          |
| **Evolve/Refine** | Default                                            | The challenger with the best upper confidence bound on beating the champion, from mutations, optimistic steps, Thompson samples and crossovers. Exploration decays over rounds. |
| **Disambiguate**  | After a pick between designs differing on 5+ genes | The winner with one gene swapped back. The gene is the one whose effect is closest to a coin flip.                                                                              |
| **Crossover**     | After "both"                                       | A hybrid of the two.                                                                                                                                                            |
| **Explore**       | After "neither"                                    | Start over: one design from the learned taste, one far from it.                                                                                                                 |
| **Wildcard**      | Every 8th round                                    | A Thompson sample, mutated, with a cross-domain influence. Something you wouldn't have asked for.                                                                               |

**Lab notes** in the UI shows the strategy, its rationale and what has been learned, so you can judge
whether the intelligence is real.

## Does the intelligence matter? Simulation

`npm run simulate` runs the real strategy code against 300 synthetic users. Each has hidden gene weights,
per-design "execution quality" the genes can't see, and noisy choices. The metric is the taste match of
the design Phenotype would hand over: 0 = the user's worst possible genome, 1 = their ideal.

| Mode                                 | Round 5 | Round 10 | Round 20 | Designs generated |
| ------------------------------------ | ------- | -------- | -------- | ----------------- |
| Adaptive                             | 0.63    | 0.68     | 0.73     | 21                |
| Naive (champion vs. random mutation) | 0.62    | 0.66     | 0.71     | 21                |
| Random pairs                         | 0.59    | 0.61     | 0.64     | 40                |

Honest reading:

- Champion vs. challenger is the big win: better results than random pairs at half the generations.
- Adaptive selection beats naive iteration, but only modestly in simulation. The first version didn't
  beat it at all. Tuning helped (optimistic steps, less design-specific win bonus, fewer wildcards).
- Disambiguation and wildcards cost a little in simulation. They stay because the simulation can't see
  what they're for: attributing a highly confounded pick, and escaping the generic aesthetic.
- The simulated user is linear and additive. Real taste has interactions ("serif only on dark"), and
  design-specific quality probably matters much more than the genes. Live sessions are the real test.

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
into the frame as they're generated (`claude -p` doesn't stream). The next levers are a faster model for
mutations, lower effort, shorter HTML, and speculatively generating the next challenger while you decide.

## Evaluating it

- **Per session**: the final 1-5 "would you build this?" rating, number of comparisons, and cost.
- **Adaptive vs. naive**: start some explorations in _Naive baseline_ mode. Compare rating, comparisons
  to a rating of 4+, and cost.
- **Vs. prompting**: for the same description, spend 15 minutes prompting a coding agent directly, then
  15 minutes in Phenotype. Which result would you build?
- **Qualitative**: did it surface something you wouldn't have asked for? Did the taste profile ring true?

## Open questions and next steps

- **Design quality** is the main risk. Try different models, efforts, and a stronger system prompt. A
  curated set of reference directions might help seed the opening round.
- **Latency**: speculatively generate the likely next challenger while the user decides, or use a
  faster model for mutations and a stronger one for fresh designs.
- **Element-level likes**: click a region to say "this", feeding a design-specific (not gene) signal.
- **Interaction effects**: a model with pairwise gene interactions, or a learned embedding of rendered
  designs (e.g. from screenshots) instead of hand-written genes.
- **Gene vocabulary**: let the model propose new genes from what the user keeps picking.
- **Multiple screens**: apply the winning direction to a second screen to check it generalizes.
- **Hosting**: accounts (Clerk) and a database (Turso) are in place. Before hosting, generation needs
  to survive multiple server instances (it's tracked in memory), and API usage needs a per-user cap.
