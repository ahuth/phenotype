/**
 * The specimen library: design languages rendered once per form factor, as whole pages and single UI
 * elements of many subjects (see subjects.ts), and shared by every session. Elicitation rounds compare
 * specimens, so they're instant and free. Built and topped up by `npm run library:build`
 * (scripts/build-library.ts).
 *
 * Files: library/<formFactor>/manifest.json and library/<formFactor>/<specimenId>.html.
 */

import {readFile} from 'node:fs/promises'
import path from 'node:path'
import type {FormFactor} from '@/lib/form-factors'
import {GENE_KEYS, diffGenes, randomGenome, type Genome} from '@/lib/genome'
import type {SubjectId} from '@/lib/subjects'

export type Specimen = {
  createdAt: string
  genome: Genome
  id: string
  influence?: string
  model: string
  /** What it shows. Only specimens of the same subject are compared. */
  subject: SubjectId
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
