import {
  describeChange,
  describeGenome,
  diffGenes,
  type Genome,
} from '@/lib/genome'
import type {GeneInsight} from '@/lib/preference'
import type {ContentSpec} from '@/lib/session/types'
import {TRAIT_WORDS} from '@/lib/traits'

/** What has been learned about the person's taste in observed traits, to lean into. */
export type Steering = {away: string[]; toward: string[]}

export const CONTENT_SYSTEM = `You prepare content for a design exploration tool. Designers will render many visually different interpretations of the same screen, so the content must be fixed, realistic and completely free of visual or stylistic direction.`

export function contentPrompt(description: string) {
  return `Someone wants to design this:

<description>
${description}
</description>

Choose the single most representative screen of this product to design (usually the main screen a user would spend time in). Then write the exact content that screen should contain: a product name, navigation items, headings, labels, buttons, and realistic, specific sample data (real-sounding names, numbers, dates, statuses — never "Lorem ipsum" or "Item 1"). Include enough content to fill a 1440×900 desktop screen. Do not describe layout, color, typography or style.

Respond with only a JSON object:
{
  "productName": string,
  "screenName": string,           // e.g. "Inbox", "Project dashboard"
  "summary": string,              // one sentence: what the screen is for and who uses it
  "content": string               // the full content as a structured markdown outline
}`
}

export const DESIGN_SYSTEM = `You are an exceptional product designer who also writes impeccable HTML and CSS. You are designing visually distinct interpretations of one software screen for a person who is discovering their taste by choosing between designs.

Every design you make is given "genes": high-level art direction. Interpret them boldly, coherently and with craft. Commit fully to the direction; a timid, half-applied direction teaches us nothing. The genes are a starting point, not a template: make the specific, opinionated decisions a great human designer would.

Quality bar:
- It must look like a real, finished, shipped product screen made by a strong design team, not a wireframe or a generic template.
- Avoid the generic "AI-generated" look: no default purple-to-blue gradients, no emoji as icons, no interchangeable rounded cards with a drop shadow, no Inter-on-white unless the genes call for exactly that.
- Typography carries most of a design: choose specific typefaces deliberately, set a real type scale, tune weight, size, line-height, tracking and case.
- Use color with intent. Make spacing, alignment and rhythm precise and consistent.
- Use the provided content verbatim where it fits. Do not invent different content.

Technical rules:
- Output a single, complete HTML document and nothing else: start with <!doctype html> and end with </html>. No markdown fences, no commentary.
- All CSS goes in one <style> tag. Define colors, fonts and key spacing as CSS custom properties on :root.
- No JavaScript. No external images. Use inline SVG for icons, illustrations and charts.
- You may load fonts from Google Fonts with a <link> tag.
- Design for a 1440×900 desktop viewport. The page may scroll, but the first 900px must be the strongest.
- Be economical: concise CSS, no unused rules, no comments except the one below.
- Immediately before </html>, add one comment describing the finished design honestly with 4-8 words from this list, most fitting first: <!-- traits: word, word, ... -->
  Words: ${TRAIT_WORDS.join(', ')}`

function steeringBlock(steering?: Steering) {
  if (!steering || (!steering.toward.length && !steering.away.length)) return ''
  const lines = [
    steering.toward.length && `- Drawn to: ${steering.toward.join(', ')}`,
    steering.away.length && `- Not drawn to: ${steering.away.join(', ')}`,
  ].filter(Boolean)
  return `\nWhat this person's choices suggest so far. Where the genes leave room, lean this way:\n${lines.join('\n')}\n`
}

function contentBlock(content: ContentSpec) {
  return `<screen>
Product: ${content.productName}
Screen: ${content.screenName}
Purpose: ${content.summary}

${content.content}
</screen>`
}

export function freshDesignPrompt(
  content: ContentSpec,
  genome: Genome,
  influence?: string,
  steering?: Steering,
) {
  return `${contentBlock(content)}

Design this screen with these genes:
${describeGenome(genome)}
${influence ? `\nAlso draw unexpected inspiration from ${influence}. Translate it into software UI; don't make a pastiche.\n` : ''}${steeringBlock(steering)}
Output the HTML document.`
}

export function mutateDesignPrompt(
  content: ContentSpec,
  parentHtml: string,
  parent: Genome,
  child: Genome,
  steering?: Steering,
) {
  const changes = diffGenes(parent, child).map(
    (gene) => `- ${describeChange(gene, parent[gene], child[gene])}`,
  )
  return `${contentBlock(content)}

Here is an existing design of this screen:

<parent>
${parentHtml}
</parent>

Make a new version that changes only this:
${changes.join('\n')}

Everything else should stay recognizably the same: structure, content and all other visual qualities, except where the change necessarily implies otherwise. Apply the change fully and convincingly, so the difference is clearly visible.

The complete target genes, for reference:
${describeGenome(child)}
${steeringBlock(steering)}
Output the full HTML document.`
}

export function crossoverDesignPrompt(
  content: ContentSpec,
  parentA: {genome: Genome; html: string},
  parentB: {genome: Genome; html: string},
  child: Genome,
  steering?: Steering,
) {
  const fromB = diffGenes(parentA.genome, child)
  return `${contentBlock(content)}

Here are two existing designs of this screen that the person liked:

<design_a>
${parentA.html}
</design_a>

<design_b>
${parentB.html}
</design_b>

Create a child design that is a convincing hybrid: start from design A, and take these qualities from design B:
${fromB.map((gene) => `- ${describeChange(gene, parentA.genome[gene], child[gene])}`).join('\n')}

It must feel like one coherent design, not a collage. Target genes:
${describeGenome(child)}
${steeringBlock(steering)}
Output the full HTML document.`
}

export const BRIEF_SYSTEM = `You are a design director writing a concise, practical design brief that captures a visual direction someone discovered by choosing between designs. The brief will be handed to engineers and coding agents, who should be able to reproduce the direction on other screens.`

export function briefPrompt(
  description: string,
  winnerHtml: string,
  insights: GeneInsight[],
  liked: Genome[],
) {
  const profile = insights
    .map(
      (i) =>
        `- ${i.geneLabel}: leaning ${i.leadingLabel} over ${i.runnerUpLabel} (confidence ${Math.round(i.confidence * 100)}%, importance ${i.strength.toFixed(2)})`,
    )
    .join('\n')
  return `The product: ${description}

The person's favorite design:
<design>
${winnerHtml}
</design>

What we learned about their taste from their choices (most important first):
${profile}

They also liked ${liked.length} other design(s) along the way.

Write a design brief in markdown with these sections:
1. Direction — 2-3 sentences that capture the feel, in plain language.
2. Principles — 4-6 specific, opinionated principles (what to do and what to avoid).
3. Tokens — color, typography (with exact font families and a type scale), spacing, radius, borders, shadows, extracted from the favorite design.
4. Components — how buttons, inputs, navigation, tables/lists and cards should look and behave.
5. Notes for implementation — guidance for a coding agent applying this direction to new screens.

Be concrete and brief. No preamble.`
}
