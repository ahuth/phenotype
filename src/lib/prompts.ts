import {z} from 'zod'
import {FORM_FACTORS, type FormFactor} from '@/lib/form-factors'
import {
  GENES,
  describeGenome,
  level,
  type GeneKey,
  type Genome,
} from '@/lib/genome'
import type {GeneInsight} from '@/lib/preference'
import type {ContentSpec} from '@/lib/session/types'
import {
  SUBJECTS,
  SUBJECT_KEYS,
  type Subject,
  type SubjectId,
} from '@/lib/subjects'
import {TRAIT_WORDS} from '@/lib/traits'

/** What has been learned about the person's taste in observed traits, to lean into. */
export type Steering = {away: string[]; toward: string[]}

export const CONTENT_SYSTEM = `You prepare content for a design exploration tool. Designers will render many visually different interpretations of the same screen, so the content must be fixed, realistic and completely free of visual or stylistic direction. Invent every person, company and project in it: never use a real person's name, including the name of whoever is running this.`

export function contentPrompt(description: string, formFactor: FormFactor) {
  const ff = FORM_FACTORS[formFactor]
  return `Someone wants to design this, as ${ff.description}:

<description>
${description}
</description>

If the description names the screen or page to design (a landing page, a settings screen, an onboarding flow's first step), design exactly that one. Otherwise choose the single most representative screen of this product (usually the main screen a user would spend time in). Then write the exact content that screen should contain: a product name, navigation items, headings, labels, buttons, and realistic, specific sample data (real-sounding names, numbers, dates, statuses — never "Lorem ipsum" or "Item 1"). Include enough content to fill a ${ff.width}×${ff.height} screen, and no more. Do not describe layout, color, typography or style.

Also pick the 1-3 of these subjects that are most like the screen you chose, most similar first. Designs of them will be shown for comparison:
${SUBJECT_KEYS.map((k) => `- ${k}: ${SUBJECTS[k].label}`).join('\n')}

Respond with only a JSON object:
{
  "productName": string,
  "screenName": string,           // e.g. "Inbox", "Project dashboard"
  "summary": string,              // one sentence: what the screen is for and who uses it
  "content": string,              // the full content as a structured markdown outline
  "subjects": string[]            // ids from the list above
}`
}

/** The response to `contentPrompt`. */
export const ContentSchema = z.object({
  content: z.string(),
  productName: z.string(),
  screenName: z.string(),
  // Unknown ids are dropped rather than failing the content.
  subjects: z
    .array(z.string())
    .default([])
    .transform((ids) =>
      ids.filter((id): id is SubjectId => id in SUBJECTS).slice(0, 3),
    ),
  summary: z.string(),
})

/** A whole screen, unless `subject` says it's a single UI element (library specimens). */
export function designSystem(formFactor: FormFactor, subject?: Subject) {
  const ff = FORM_FACTORS[formFactor]
  const element = subject?.scope === 'element'
  return `You are an exceptional product designer who also writes impeccable HTML and CSS. You design ${element ? `one UI element of ${ff.description}` : `one screen of ${ff.description}`}, in a specific visual direction.
${subject?.medium ? `\n${subject.medium}\n` : ''}
Every design you make is given "genes": high-level art direction. Interpret them boldly, coherently and with craft. Commit fully to the direction; a timid, half-applied direction teaches us nothing. The genes are a starting point, not a template: make the specific, opinionated decisions a great human designer would.

Quality bar:
- It must look like a real, finished, shipped product ${element ? 'UI' : 'screen'} made by a strong design team, not a wireframe or a generic template.
- Avoid the generic "AI-generated" look: no default purple-to-blue gradients, no emoji as icons, no interchangeable rounded cards with a drop shadow, no Inter-on-white unless the genes call for exactly that.
- Typography carries most of a design: choose specific typefaces deliberately, set a real type scale, tune weight, size, line-height, tracking and case.
- Use color with intent. Make spacing, alignment and rhythm precise and consistent.
- Use the provided content verbatim where it fits. Do not invent different content.

Technical rules:
- Output a single, complete HTML document and nothing else: start with <!doctype html> and end with </html>. No markdown fences, no commentary.
- All CSS goes in one <style> tag. Define colors, fonts and key spacing as CSS custom properties on :root.
- No JavaScript. No external images. Use inline SVG for icons, illustrations and charts, and keep them simple.
- You may load fonts from Google Fonts with a <link> tag.
- ${element ? `Show the element alone at its natural size, presented on a ${ff.width}×${ff.height} canvas with a backdrop that belongs to the same design. Nothing scrolls.` : `Design for a ${ff.width}×${ff.height} viewport. Fill exactly one screen; don't design below the fold.`}
- Be compact: aim for well under 300 lines in total. Concise CSS, no unused rules, no comments except the one below.
- Immediately before </html>, add one comment describing the finished design honestly with 4-8 words from this list, most fitting first: <!-- traits: word, word, ... -->
  Words: ${TRAIT_WORDS.join(', ')}`
}

function contentBlock(content: ContentSpec) {
  return `<screen>
Product: ${content.productName}
Screen: ${content.screenName}
Purpose: ${content.summary}

${content.content}
</screen>`
}

/** A library specimen: one design language, applied to a subject with invented content. */
export function librarySpecimenPrompt(
  subject: Subject,
  genome: Genome,
  influence?: string,
) {
  return `Design this ${subject.scope === 'element' ? 'UI element' : 'screen'}:
${subject.brief}

Invent the content: a specific, believable product nobody is actually designing, with realistic data (real-sounding names, numbers, dates and statuses, never "Lorem ipsum" or "Item 1"). Invent every person in it; never use a real person's name, including the name of whoever is running this.

Use these genes:
${describeGenome(genome)}
${influence ? `\nAlso draw unexpected inspiration from ${influence}. Translate it into software UI; don't make a pastiche.\n` : ''}
Output the HTML document, ending with the traits comment just before </html>.`
}

/** One design language applied to given content: the person's product, in a style to judge. */
export function specimenPrompt(
  content: ContentSpec,
  genome: Genome,
  influence?: string,
) {
  return `${contentBlock(content)}

Design this screen with these genes:
${describeGenome(genome)}
${influence ? `\nAlso draw unexpected inspiration from ${influence}. Translate it into software UI; don't make a pastiche.\n` : ''}
Output the HTML document, ending with the traits comment just before </html>.`
}

/** An edit of a design: change a gene or two, keep the rest. */
export function mutationPrompt(html: string, genes: [GeneKey, string][]) {
  return `Here is a design of a screen:

<design>
${html}
</design>

Revise it. Make exactly these changes, fully and with craft, so the design is coherent again around them:
${genes.map(([g, lvl]) => `- ${GENES[g].label}: ${level(g, lvl).direction}`).join('\n')}

Keep everything else as it is: the content, and every other aspect of the design. Then update the traits comment to describe the revised design.

Output the full revised HTML document, ending with the traits comment just before </html>.`
}

/** Two designs combined: the structure of one, the look of the other. */
export function crossoverPrompt(structureHtml: string, lookHtml: string) {
  return `Here are two designs of the same screen.

<design id="A">
${structureHtml}
</design>

<design id="B">
${lookHtml}
</design>

Make one design that combines them: the structure of A (its composition, layout, density and hierarchy) with the look of B (its typography, color, shapes, surfaces, ornament and personality). It must be one coherent, finished design, not a collage. Use A's content.

Output the HTML document, ending with the traits comment just before </html>.`
}

/** A design concept for the person's own product, from their revealed taste. */
export function conceptPrompt(
  content: ContentSpec,
  genome: Genome,
  steering: Steering,
  profile: GeneInsight[],
) {
  const leanings = profile
    .filter((i) => i.confidence >= 0.7)
    .slice(0, 6)
    .map((i) => `- ${i.geneLabel}: ${i.leadingLabel} over ${i.runnerUpLabel}`)
  const traits = [
    steering.toward.length && `- Drawn to: ${steering.toward.join(', ')}`,
    steering.away.length && `- Not drawn to: ${steering.away.join(', ')}`,
  ].filter(Boolean)
  return `${contentBlock(content)}

This person chose between many designs to reveal their taste. What their choices showed:
${[...leanings, ...traits].join('\n') || '- Nothing conclusive yet.'}

Design this screen as one interpretation of that taste, with these genes:
${describeGenome(genome)}

Output the HTML document, ending with the traits comment just before </html>.`
}

export const BRIEF_SYSTEM = `You are a design director writing a concise, practical design brief that captures a visual direction someone discovered by choosing between designs. The brief will be handed to engineers and coding agents, who should be able to reproduce the direction on other screens.`

export function briefPrompt(
  description: string,
  conceptHtml: string,
  insights: GeneInsight[],
  steering: Steering,
) {
  const profile = insights
    .map(
      (i) =>
        `- ${i.geneLabel}: leaning ${i.leadingLabel} over ${i.runnerUpLabel} (confidence ${Math.round(i.confidence * 100)}%, importance ${i.strength.toFixed(2)})`,
    )
    .join('\n')
  return `The product: ${description}

The design concept they chose:
<design>
${conceptHtml}
</design>

What we learned about their taste from their choices (most important first):
${profile}
${steering.toward.length ? `Drawn to: ${steering.toward.join(', ')}\n` : ''}${steering.away.length ? `Not drawn to: ${steering.away.join(', ')}\n` : ''}
Write a design brief in markdown with these sections:
1. Direction — 2-3 sentences that capture the feel, in plain language.
2. Principles — 4-6 specific, opinionated principles (what to do and what to avoid).
3. Tokens — color, typography (with exact font families and a type scale), spacing, radius, borders, shadows, extracted from the chosen design.
4. Components — how buttons, inputs, navigation, tables/lists and cards should look and behave.
5. Notes for implementation — guidance for a coding agent applying this direction to new screens.

Be concrete and brief. No preamble.`
}
