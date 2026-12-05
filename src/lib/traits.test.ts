import {describe, expect, it} from 'vitest'
import {measure, observeTraits, parseColor} from '@/lib/traits'

const html = `<!doctype html><html><head><style>
:root{--bg:#111318;--ink:#f2efe8;--accent:oklch(0.7 0.18 40);--radius:2px;--font-display:"Fraunces", Georgia, serif;--font-body:"Inter", sans-serif}
body{background:var(--bg);color:var(--ink);font-family:var(--font-body)}
h1{font-family:var(--font-display)}
.card{border-radius:var(--radius);box-shadow:none}
.chip{border-radius:0}
</style></head><body><h1>Hi</h1><!-- traits: Editorial, quiet, made-up, precise --></body></html>`

describe('traits', () => {
  it('parses colors', () => {
    expect(parseColor('#fff')!.lightness).toBeCloseTo(1, 1)
    expect(parseColor('rgb(0 0 0)')!.lightness).toBeCloseTo(0, 1)
    expect(parseColor('hsl(0, 100%, 50%)')!.chroma).toBeCloseTo(1, 1)
    expect(parseColor('oklch(62% 0.2 30)')!.lightness).toBeCloseTo(0.62, 2)
  })

  it('measures theme, color, type, shape and depth', () => {
    expect(measure(html).sort()).toEqual([
      'measured:color:one-accent',
      'measured:depth:flat',
      'measured:shape:sharp',
      'measured:theme:dark',
      'measured:type:serif',
    ])
  })

  it('keeps only known words from the generator', () => {
    expect(observeTraits(html).filter((t) => t.startsWith('trait:'))).toEqual([
      'trait:editorial',
      'trait:quiet',
      'trait:precise',
    ])
  })
})
