/**
 * Builds (or tops up) the specimen library for a form factor, through the local `claude -p`.
 *
 *   npm run library:build -- desktop 100
 *   npm run library:build -- mobile 60 --model claude-opus-5-5 --concurrency 4
 *   npm run library:build -- desktop 12 --subject landing-page
 *
 * Tops the library up to the target count (with --subject, that subject up to the target count). Each new specimen goes to the subject with the fewest
 * specimens (see subjects.ts), so the library stays balanced across whole pages and UI elements, and
 * gets the genome farthest from everything already in the library, so it covers the design space.
 * To refresh, delete specimens from the manifest (and their HTML) and run it again.
 */

import {existsSync} from 'node:fs'
import {mkdir, rename, writeFile} from 'node:fs/promises'
import path from 'node:path'
import {loadEnvFile} from 'node:process'
import {parseArgs} from 'node:util'
import {nanoid} from 'nanoid'
import {extractHtml, provider} from '@/lib/ai'
import {isFormFactor, type FormFactor} from '@/lib/form-factors'
import {randomInfluence} from '@/lib/genome'
import {
  coveringGenomes,
  loadLibrary,
  manifestPath,
  specimenPath,
  type Specimen,
} from '@/lib/library'
import {designSystem, librarySpecimenPrompt} from '@/lib/prompts'
import {SUBJECTS, SUBJECT_KEYS, type SubjectId} from '@/lib/subjects'
import {observeTraits} from '@/lib/traits'

if (existsSync('.env')) loadEnvFile('.env')

const {positionals, values} = parseArgs({
  allowPositionals: true,
  options: {
    concurrency: {default: '4', type: 'string'},
    effort: {default: 'medium', type: 'string'},
    model: {default: 'claude-sonnet-5-5', type: 'string'},
    subject: {type: 'string'},
  },
})
const [arg, target = '60'] = positionals
if (!isFormFactor(arg)) {
  console.error('Usage: npm run library:build -- <desktop|mobile> [count]')
  process.exit(1)
}
const formFactor: FormFactor = arg
const only = values.subject as SubjectId | undefined
if (only && !(only in SUBJECTS)) {
  console.error(`Unknown subject. One of: ${SUBJECT_KEYS.join(', ')}`)
  process.exit(1)
}

/** Every 5th specimen also gets a cross-domain influence, to escape the generic aesthetic. */
const INFLUENCE_EVERY = 5

const manifest = await loadLibrary(formFactor)
const existing = manifest.specimens.filter((s) => !only || s.subject === only)
const count = Number(target) - existing.length
if (count <= 0) {
  console.log(`Already ${existing.length} ${only ?? ''} specimens.`)
  process.exit(0)
}
await mkdir(path.dirname(manifestPath(formFactor)), {recursive: true})

// Plan every new specimen up front: the least-covered subject, and the genome farthest from the rest.
const perSubject = new Map<SubjectId, number>(SUBJECT_KEYS.map((k) => [k, 0]))
for (const s of manifest.specimens)
  perSubject.set(s.subject, (perSubject.get(s.subject) ?? 0) + 1)
const subjects = Array.from({length: count}, () => {
  if (only) return only
  const [subject] = [...perSubject].sort((a, b) => a[1] - b[1])[0]
  perSubject.set(subject, perSubject.get(subject)! + 1)
  return subject
})
const genomes = coveringGenomes(
  manifest.specimens.map((s) => s.genome),
  count,
)
let totalUsd = 0
let failed = 0

// Writes are serialized so concurrent specimens don't lose each other's manifest entries.
let writing = Promise.resolve()
function saveManifest() {
  writing = writing.then(async () => {
    const file = manifestPath(formFactor)
    await writeFile(`${file}.tmp`, JSON.stringify(manifest, null, 2))
    await rename(`${file}.tmp`, file)
  })
  return writing
}

const alreadyBuilt = manifest.specimens.length
async function build(index: number) {
  const subject = subjects[index]
  const genome = genomes[index]
  const influence =
    (alreadyBuilt + index) % INFLUENCE_EVERY === INFLUENCE_EVERY - 1
      ? randomInfluence()
      : undefined
  const started = Date.now()
  try {
    const {text, usage} = await provider.complete({
      effort: values.effort as 'medium',
      maxTokens: 32000,
      model: values.model,
      prompt: librarySpecimenPrompt(SUBJECTS[subject], genome, influence),
      system: designSystem(formFactor, SUBJECTS[subject]),
    })
    totalUsd += usage.costUsd ?? 0
    const html = extractHtml(text)
    if (!/<\/html>/i.test(html)) throw new Error('Not an HTML document')
    const specimen: Specimen = {
      createdAt: new Date().toISOString(),
      genome,
      id: nanoid(10),
      influence,
      model: values.model,
      subject,
      traits: observeTraits(html),
    }
    await writeFile(specimenPath(formFactor, specimen.id), html)
    manifest.specimens.push(specimen)
    await saveManifest()
    console.log(
      `✓ ${specimen.id} ${subject} (${Math.round((Date.now() - started) / 1000)}s, ${usage.outputTokens} tokens, $${(usage.costUsd ?? 0).toFixed(3)})`,
    )
  } catch (error) {
    failed++
    console.log(
      `✗ ${subject}: ${error instanceof Error ? error.message : error}`,
    )
  }
}

console.log(
  `Building ${count} ${formFactor} specimens with ${values.model} (${values.concurrency} at a time)…`,
)
let next = 0
await Promise.all(
  Array.from({length: Number(values.concurrency)}, async () => {
    while (next < count) await build(next++)
  }),
)
console.log(
  `Done: ${manifest.specimens.length} specimens, ${failed} failed, $${totalUsd.toFixed(2)}.`,
)
