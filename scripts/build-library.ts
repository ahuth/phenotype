/**
 * Builds (or tops up) the specimen library for a form factor, through the local `claude -p`.
 *
 *   npm run library:build -- desktop 50
 *   npm run library:build -- mobile 50 --model claude-opus-5-5 --concurrency 4
 *
 * New specimens are chosen to cover the design space as evenly as possible given what's already in
 * the library. Re-running tops the library up to the target count; to refresh it, delete specimens
 * from the manifest (and their HTML) and run it again.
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
  SAMPLE_CONTENT,
  coveringGenomes,
  loadLibrary,
  manifestPath,
  specimenPath,
  type Specimen,
} from '@/lib/library'
import {designSystem, specimenPrompt} from '@/lib/prompts'
import {observeTraits} from '@/lib/traits'

if (existsSync('.env')) loadEnvFile('.env')

const {positionals, values} = parseArgs({
  allowPositionals: true,
  options: {
    concurrency: {default: '4', type: 'string'},
    effort: {default: 'medium', type: 'string'},
    model: {default: 'claude-sonnet-5-5', type: 'string'},
  },
})
const [arg, target = '50'] = positionals
if (!isFormFactor(arg)) {
  console.error('Usage: npm run library:build -- <desktop|mobile> [count]')
  process.exit(1)
}
const formFactor: FormFactor = arg

/** Every 5th specimen also gets a cross-domain influence, to escape the generic aesthetic. */
const INFLUENCE_EVERY = 5

const manifest = await loadLibrary(formFactor)
const count = Number(target) - manifest.specimens.length
if (count <= 0) {
  console.log(`Library already has ${manifest.specimens.length} specimens.`)
  process.exit(0)
}
await mkdir(path.dirname(manifestPath(formFactor)), {recursive: true})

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

async function build(index: number) {
  const genome = genomes[index]
  const influence =
    (manifest.specimens.length + index) % INFLUENCE_EVERY ===
    INFLUENCE_EVERY - 1
      ? randomInfluence()
      : undefined
  const started = Date.now()
  try {
    const {text, usage} = await provider.complete({
      effort: values.effort as 'medium',
      maxTokens: 32000,
      model: values.model,
      prompt: specimenPrompt(SAMPLE_CONTENT[formFactor], genome, influence),
      system: designSystem(formFactor),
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
      traits: observeTraits(html),
    }
    await writeFile(specimenPath(formFactor, specimen.id), html)
    manifest.specimens.push(specimen)
    await saveManifest()
    console.log(
      `✓ ${specimen.id} (${Math.round((Date.now() - started) / 1000)}s, ${usage.outputTokens} tokens, $${(usage.costUsd ?? 0).toFixed(3)})`,
    )
  } catch (error) {
    failed++
    console.log(`✗ ${error instanceof Error ? error.message : error}`)
  }
}

console.log(
  `Building ${count} ${formFactor} specimens with ${values.model} (${values.concurrency} at a time)…`,
)
let next = 0
await Promise.all(
  Array.from({length: Number(values.concurrency)}, async () => {
    while (next < genomes.length) await build(next++)
  }),
)
console.log(
  `Done: ${manifest.specimens.length} specimens, ${failed} failed, $${totalUsd.toFixed(2)}.`,
)
