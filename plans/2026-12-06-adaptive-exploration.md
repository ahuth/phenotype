# Adaptive design exploration: investigation and next experiment

Should Phenotype move from preference elicitation toward evolutionary design exploration? This looks at
what the current system does, what research on interactive evolution and preference learning suggests,
and recommends one experiment.

## Review and revised plan

A second look, after reading the analysis below. The analysis holds up, and rejecting a full
evolutionary loop is right. The main proposal, variant rounds (the best design vs. itself with one
variable changed), doesn't, for four reasons:

- **It converges the options shown.** The product intent is that the options stay diverse and only the
  model's picture of the person converges. Variants of one design are the "more and more similar" the
  person explicitly didn't want, and they drift toward a design-token optimizer.
- **The cited research argues for multi-attribute pairs.** Choice-based conjoint varies several
  attributes at once in a balanced design, because that's more informative per answer than one at a
  time. Our pairs already differ in several genes, and the model separates their effects over a
  session. With about 20 choices and 53 gene levels, a single-variable pair spends a whole choice on one
  weight.
- **The proposed simulation would favor it either way.** The metric is measured against the user's
  local-search optimum, and flipping one gene of the best design _is_ local search. Simulated variants
  also render exactly as requested, while real ones drift. A positive result would be weak evidence.
- **Deterministic transforms reach surface tokens only** (type, spacing, radius, shadow, accent), not
  composition, personality or hierarchy, which matter most.

The bigger gap is the library. The simulation says its value is in the library and the model, and every
specimen showed the same studio dashboard, a poor stand-in for, say, an agent IDE. So the order is:

1. **Pages and elements of many subjects** (done). Archetypes came first (a session picked a kind of
   product, and most comparisons showed it), then were replaced by a simpler bet: the library is about
   taste in general, not the person's product, since product rounds already show their product.
   Specimens have a subject (`src/lib/subjects.ts`), either a whole page (dashboard, agent IDE, landing
   page, messaging, storefront, terminal) or a single UI element (data table, sidebar, chat thread,
   command palette, metrics, pricing, settings form), with invented content. A pair is always two of the
   same subject; subjects take turns. One command builds the library, balancing subjects on its own.
   Elements are cheaper and quicker to judge, which also covers the "region-level" comparisons below
   without cropping.
2. **Curated real-world designs**, stored as HTML snapshots (styles inlined, scripts stripped), tagged
   by measured traits plus a model call, since they have no genes. Start with a few dozen picked by
   hand, not a crawler. Most app screens are behind logins and heavy on scripts, so expect marketing
   sites to be easier than apps. Fine for private research; rights matter before hosting.
3. **Tune after the reveal**: the useful part of the variant idea, applied once there's a single
   chosen design to polish. Instant, free one-variable variants (serif vs. sans, airier vs. denser)
   as CSS overrides on the chosen design.

Not now: the elite thumbnail, interaction features, niche archives.

### After the first live session (landing page for Phenotype)

The session failed, for fixable reasons: the content step ignored "landing page" and designed the app's
main screen; product designs were made by Haiku at low effort while the library was Sonnet; two of three
concepts were violet from a weak hue preference; the library had only 4 landing pages of 100. Changes:

- The content step designs the screen the description names, and names the library subjects most like
  it; every other library round shows one of those (archetypes, identified rather than chosen).
- Sessions end after 15 choices on the product (library choices are free); "10 more" extends.
- **Evolution in lines** (`src/lib/evolution.ts`), an island model: four lines; a winning line gets an
  edit or a combination of its actual HTML; a line that keeps losing is replaced by a newcomer far from
  the rest. In simulation it learns as well as library-only, but its best design (0.35) trails concepts
  designed from the model (0.43), so the reveal shows both. Live sessions decide whether edits of real
  designs look better.
- `--subject` tops up one subject (e.g. more landing pages).
- Tried and reverted: concepts anchored on the best design with only confident genes applied (0.30 vs.
  0.43 in simulation).

### Archive and four modes (step 2 of the follow-up)

Suggested in discussion: exploitation, exploration, recombination and disambiguation, and a loser
shouldn't die nor a winner become the only basis. Built as the archive mode in `src/lib/evolution.ts`
(now the default) and simulated against lines: archive ≥ lines (within noise); exploring with fresh
model-informed designs makes the best designs; disambiguation doesn't measurably speed learning. The
default mix leans on exploration (50%) and keeps the other modes so live sessions can judge edits.

Tried live with Sonnet (a landing page): 39 choices in about 2 minutes, product rounds from choice 9,
$0.90, mostly "neither". Still not good. The session now ends after 30 choices of any kind, since
counting only product choices was confusing.

### Close-ups (step 3)

Every third product comparison is a close-up: both designs zoomed in (2.5x on desktop) on the same
region of the first screen, taking regions in turn (top left, top middle, middle, left, right). A crop
in the frame, so no generation. The pair is the most informative one in what a close-up shows, and the
choice teaches everything but composition and hierarchy. Element-scale comparisons of other designs
already come from the library's element subjects. Not yet: choosing the region from the uncertainty
("zoom in when one feature dominates"), or regions found from the HTML's landmarks instead of fixed
positions.

## Summary

Phenotype is currently preference elicitation (a visual interview, then designs), with some pieces of
evolutionary exploration already in place. A full evolutionary loop is not the upgrade: we tried one
(champion vs. challenger, then a bred population) and it caused waiting, near-identical designs and early
convergence, and research on interactive evolution explains why. Two other ideas look more valuable:

1. **Controlled variations of the user's own design.** Change one variable at a time. This shows what
   caused a preference, keeps every comparison about the product, and can be nearly free and instant.
2. **A visible "your design so far" that improves as the user chooses.** Design convergence runs
   alongside preference convergence instead of only at the end.

## 1. How it works now

- **Discovery.** 50 library specimens per form factor, rendered once on fixed sample content (a studio
  dashboard, "Atelier"). Each is built from 10 categorical genes of art direction, chosen to cover the
  design space.
- **Hypotheses.** One Gaussian weight (a mean and a variance) per gene level and per observed trait.
  Traits are measured from the CSS (theme, color, type, corners, depth) or self-described by the
  generator. Each choice updates the weights with a Bayesian Bradley-Terry (probit) model.
  - The model is **diagonal and additive**. It can't represent "serif, but only in editorial layouts", or
    competing explanations such as "either dark or compact caused that pick". When several variables
    change at once, it splits the credit between them.
- **Choosing the next pair.** The pair whose outcome the model can least predict, on the weights it's
  least sure of. No pair repeats.
  - In simulation this is indistinguishable from random unseen pairs (0.45 vs. 0.42 at round 20, ±0.02
    noise). The value is in the library and the model, not the pair selection.
- **Product designs.** After 4 choices, 6 explorations of the user's product are generated: Thompson
  samples from the model, each at least 4 genes apart. After 12 choices, 3 concepts: the best guess and
  two alternatives. Once ready, rounds alternate between library and product pairs. The reveal shows the
  3 ready designs the model ranks highest.
- **Every design is generated from scratch** from a genome. Nothing is ever edited.

## 2. Where the ideas overlap with the current system

| Idea                                                   | Already there?                                                          |
| ------------------------------------------------------ | ----------------------------------------------------------------------- |
| Learn from selections rather than carry winners on     | Yes, this is the core                                                   |
| Explicit, uncertain hypotheses                         | Yes, but no interactions or competing explanations                      |
| Experiment planner separate from the design population | Partly: `strategy.ts` is the planner, with one objective                |
| Population or archive of designs                       | Partly: library and product designs, ranked by the model                |
| Exploration and surprise late in the session           | Partly: Thompson samples, but only at fixed points in the schedule      |
| Mutation and crossover                                 | Genome-level only, then a full re-render. Real designs are never edited |
| Lineage and ancestry                                   | No                                                                      |
| Focused or zoomed comparisons                          | No                                                                      |
| Isolating one variable                                 | No. Pairs differ in many genes, and the planner favors that             |
| Visible design progress                                | No: the user sees their own design only at the end                      |

## 3. What the research suggests

Cited from memory, not a fresh literature search.

- **Interactive evolutionary computation** (Takagi's survey). User fatigue is the binding constraint:
  people give tens of judgments, not thousands. Genetic algorithms need many evaluations, so model-based
  methods win in this regime, which matches our experience. Worth keeping: **operators** (mutation and
  crossover as ways to _propose_ candidates) and **archives**. Not worth keeping: generational selection.
- **Picbreeder** (Secretan, Stanley et al.). Its strength was branching from any past design and
  open-ended lineages. Supports keeping old designs available instead of discarding them.
- **Quality-diversity search** (MAP-Elites, Mouret and Clune). Keep the best design per _niche_ of a few
  descriptors (say composition × density). The clean version of "multiple lineages": each direction keeps
  its best, and no direction wins outright.
- **Preferential Bayesian optimization** (Brochu, de Freitas and Ghosh; González et al.) and **Gaussian
  process preference learning** (Chu and Ghahramani). The formal version of what we do now, plus an
  explicit trade-off between learning (information gain) and improving the best design (expected
  improvement).
- **Sequential line and gallery search** (Koyama et al.). Instead of comparing two whole designs, refine
  along one direction, or a small grid of variants around the current best. Essentially "zoom in".
- **Choice-based conjoint analysis** (marketing research). The standard tool for "which attribute caused
  the choice": profiles that differ in controlled attributes, designed to separate their effects. This
  addresses the confounding problem directly, and it's the biggest gap in our current pairs.
- **Dueling bandits and novelty search.** Formal reasons to keep injecting something very different late
  in a session, which supports the "surprise" requirement.

## 4. Candidate architectures

1. **Current approach, polished.** A better library and better concepts. Cheap, but the user still meets
   their product late, and confounding remains.
2. **Full evolutionary loop.** A population of product designs, with AI mutation and crossover every
   round. Already tried: waiting, near-identical designs, early convergence. Rejected.
3. **Hybrid (recommended).**
   - The library stays for the first few broad choices: instant and free.
   - The **design population** becomes a small archive of the user's own product designs, at most one
     per niche, each with its genome, parent, edits and comparison history.
   - The **planner** chooses among kinds of comparison: **explore** (library or a new niche), **isolate**
     (one variable on their design), **refine** (the best design vs. a variant of it) and **challenge**
     (something far from the best). It scores each by expected learning vs. expected improvement to the
     best design. A simple weighting or a bandit is enough; no LLM.
   - The LLM does creative work only: new niches and substantive edits.

The separation between population and planner mostly exists already. What changes is that the planner
gets **new kinds of candidates** to choose from, and those candidates need to be cheap.

## 5. Whole pages and focused comparisons

They can coexist without a new UI. Keep showing the user's whole page, but vary one thing:

- **Characteristic-level:** the same design with one change (serif vs. sans, denser vs. airier, sharp
  vs. round, accent hue). Cheap, because generated designs already put colors, fonts and spacing in CSS
  custom properties (the desktop library has about 3,000 `var(--…)` uses). Standardizing the token names
  in the prompt makes a one-variable variant a small style override: deterministic and instant, or a
  short model edit when the change needs taste.
- **Region-level:** the same two designs cropped to one region (the sidebar, an entry). A crop in the
  frame, no generation.
- **Zoom in** when one feature dominates the uncertainty among the best designs, and they differ in it.
  **Zoom out** after a few focused choices: apply what was learned and show the whole design against a
  challenger.
- **Labels.** Don't say what's being tested before the choice: it biases the pick. Showing it afterwards
  in Lab notes ("you chose the serif version") is fine, and makes progress tangible.

The quality risk is real: a mechanical dark/light swap can look broken, and "a clever choice between two
mediocre designs is worthless". Limit deterministic transforms to safe ones (typeface, spacing scale,
radius, shadow, accent) and use a short model edit for the rest.

## 6. Preference convergence and design convergence

Run both continuously instead of in fixed phases:

- **Preference convergence** is the model's weights, as now.
- **Design convergence** is an **elite**: the best-ranked product design with every confidently learned
  variant applied. It updates after each focused choice (instantly, when the change is deterministic).
  Show it as a small "your design so far" thumbnail, kept out of the pair to avoid anchoring.
- **Balance** each round from uncertainty: when the best designs differ in features the model is unsure
  of, isolate or explore; when it's confident, refine. Always keep a small, fixed chance of a challenger
  from an untried niche, so surprises still happen late.
- **Stopping** stays with the user ("Reveal my taste"). The elite gives them something to judge.

## 7. Latency and cost

Think in tiers, and always keep the next comparison ready from a cheaper tier:

| Tier | Source                                                                  | Wait                              | Cost                     |
| ---- | ----------------------------------------------------------------------- | --------------------------------- | ------------------------ |
| 0    | Library, existing product designs, deterministic variants, region crops | None                              | None                     |
| 1    | Short model edit: a style override, not a whole page                    | Seconds (estimate)                | Small                    |
| 2    | Full new design: a new niche or concept                                 | About a minute (measured earlier) | About one design's worth |

- **Buffer:** keep two or more comparisons ready at tier 0. Generate tiers 1 and 2 ahead of time from the
  current model, not for every possible answer: branching on both answers doubles the waste, and one
  choice barely moves the model.
- **Rough budget:** one tier 2 design every 3-5 choices plus a few tier 1 edits. Similar to today's
  session (about 9 designs), with no waiting.

The model also needs one upgrade to learn context-dependent preferences: add pairwise interaction
features only when a **contradiction** shows up (the model predicted ≥80% for one design and the user
picked the other). The simulator's synthetic users already have about 25 interactions, so this can be
tested before it's built.

## 8. Next experiment: "your design, refined"

Isolate variables on the user's own product, with a live best design.

1. **Simulate first (no AI cost).** Add a variant round to the simulator: the current best product
   design vs. the same design with one gene flipped. Compare against today's mixed rounds on the existing
   metric. Prediction: isolated variants beat confounded pairs once product designs exist, because the
   model can't separate confounded changes. If the simulation disagrees, stop here.
2. **Build the minimum.**
   - Standardize about 8 token names in the design prompt.
   - Add 4-5 safe deterministic transforms, matched to traits we already measure.
   - Add a `variant` round kind: the best design vs. one transform on its most uncertain feature.
   - Add the elite thumbnail.
   - No lineage graph and no niches yet.
3. **Compare within the same user.** Run several prompts in both modes, alternating which comes first.
   Record:
   - The final rating (already stored), and choices until a rating of 4 or more.
   - Waiting time (from round timestamps), cost (already metered), and relevance: the share of rounds
     showing their own product.
   - Diversity: gene and trait distance among the final designs.
   - Two end-of-session ratings: "Did it show you something you wouldn't have asked for?" and "Did it
     feel like progress?" A deliberate, small exception to "never ask the user to articulate", for the
     experiment only.

   With one tester this is directional at best, but a large difference in waiting time, relevance or
   perceived progress would still show.

If it works, the next steps are niche archives (several directions in parallel) and region crops.
