/**
 * The specimen library: design languages rendered once on neutral sample content, per form factor,
 * and shared by every session. Elicitation rounds compare specimens, so they're instant and free.
 * Built and refreshed by `npm run library:build` (scripts/build-library.ts).
 *
 * Files: library/<formFactor>/manifest.json and library/<formFactor>/<specimenId>.html.
 */

import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {GENE_KEYS, diffGenes, randomGenome, type Genome} from '@/lib/genome'
import type {FormFactor} from '@/lib/form-factors'
import type {ContentSpec} from '@/lib/session/types'

export type Specimen = {
  createdAt: string
  genome: Genome
  id: string
  influence?: string
  model: string
  /** Observed in the rendered HTML (see traits.ts). */
  traits: string[]
}

export type Manifest = {formFactor: FormFactor; specimens: Specimen[]}

export const LIBRARY_DIR = path.join(process.cwd(), 'library')

const ID = /^[\w-]{1,32}$/

export function manifestPath(formFactor: FormFactor) {
  return path.join(LIBRARY_DIR, formFactor, 'manifest.json')
}

export function specimenPath(formFactor: FormFactor, id: string) {
  if (!ID.test(id)) throw new Error('Invalid specimen id')
  return path.join(LIBRARY_DIR, formFactor, `${id}.html`)
}

export async function loadLibrary(formFactor: FormFactor): Promise<Manifest> {
  try {
    return JSON.parse(await readFile(manifestPath(formFactor), 'utf8'))
  } catch {
    return {formFactor, specimens: []}
  }
}

export async function readSpecimenHtml(
  formFactor: FormFactor,
  id: string,
): Promise<string | null> {
  try {
    return await readFile(specimenPath(formFactor, id), 'utf8')
  } catch {
    return null
  }
}

/**
 * Genomes for new specimens that cover the design space: each is the farthest (fewest shared genes)
 * from everything already in the library, among many random candidates.
 */
export function coveringGenomes(existing: Genome[], count: number): Genome[] {
  const chosen = [...existing]
  const out: Genome[] = []
  for (let n = 0; n < count; n++) {
    let best = randomGenome()
    let bestScore = -Infinity
    for (let i = 0; i < 400; i++) {
      const genome = randomGenome()
      const distances = chosen.map((g) => diffGenes(g, genome).length)
      const nearest = Math.min(...distances, GENE_KEYS.length)
      // Prefer the farthest; break ties by average distance.
      const average = distances.length
        ? distances.reduce((a, b) => a + b, 0) / distances.length
        : 0
      const score = nearest + average / 100
      if (score > bestScore) {
        best = genome
        bestScore = score
      }
    }
    chosen.push(best)
    out.push(best)
  }
  return out
}

/** Neutral sample content for specimens: a believable product nobody is actually designing. */
export const SAMPLE_CONTENT: Record<FormFactor, ContentSpec> = {
  desktop: {
    content: `- Navigation: Overview (current), Projects, Clients, Invoices, Reports, Settings
- User: Maya Okafor, Studio lead
- Heading: Good morning, Maya
- Subheading: Tuesday, March 11 · 3 deadlines this week
- Primary action: New project
- Stats:
  - Active projects: 12 (+2 this month)
  - Hours logged this week: 164.5 of 200 planned
  - Outstanding invoices: $48,250 across 6 clients
  - On-time delivery: 94% (last 90 days)
- Projects (table: Project, Client, Lead, Due, Progress, Status):
  - Harbor Line rebrand · Harbor Line Ferries · Jonas Weber · Mar 14 · 82% · On track
  - Fieldwork app v2 · Fieldwork Co-op · Priya Raman · Mar 21 · 46% · At risk
  - Annual report 2025 · Lumen Foundation · Maya Okafor · Mar 28 · 63% · On track
  - Menu & signage · Tavola Kitchen · Sam Ortiz · Apr 2 · 18% · Not started
  - Investor deck · Northbeam Energy · Jonas Weber · Apr 9 · 71% · In review
- Weekly hours chart: Mon 31, Tue 36, Wed 29, Thu 38, Fri 30.5
- Activity:
  - Priya moved "Onboarding flow" to Review · 12 min ago
  - Invoice #1042 to Lumen Foundation was paid · 1 h ago
  - Sam commented on "Menu & signage": "Client approved the second palette." · 3 h ago
- Secondary actions: Export report, View all projects`,
    productName: 'Atelier',
    screenName: 'Studio overview',
    summary:
      'The home dashboard of a project management tool for small design studios.',
  },
  mobile: {
    content: `- Status bar time: 9:41
- Header: Today · Tuesday, March 11
- User avatar: Maya Okafor
- Summary card: 3 deadlines this week · 164.5 h logged of 200
- Primary action: New task
- Today's tasks:
  - Review Harbor Line logo lockups · Harbor Line rebrand · 10:00
  - Call with Lumen Foundation · Annual report 2025 · 13:30
  - Send invoice #1043 · Tavola Kitchen · 16:00 · Overdue
- Projects (horizontal list): Harbor Line rebrand 82%, Fieldwork app v2 46% (At risk), Annual report 63%
- Recent activity:
  - Priya moved "Onboarding flow" to Review · 12 min ago
  - Invoice #1042 was paid · 1 h ago
- Tab bar: Today (current), Projects, Inbox (3), Profile`,
    productName: 'Atelier',
    screenName: 'Today',
    summary:
      'The home screen of a mobile companion app for a small design studio, for checking the day at a glance.',
  },
}
