/**
 * Traits observed in a rendered design, as preference-model features. Genes are what we asked the
 * model for; traits are what we got. Two kinds:
 * - "measured:*": computed from the CSS, deterministic and objective (theme, color, type, shape).
 * - "trait:*": adjectives the generator picks from a fixed vocabulary to describe its own result,
 *   which catch qualities CSS statistics can't ("playful", "editorial").
 */

import type {TraitInsight} from '@/lib/preference'

/** The vocabulary the generator describes its result with. */
export const TRAIT_WORDS = [
  'airy',
  'austere',
  'bold',
  'calm',
  'corporate',
  'cozy',
  'crafted',
  'dense',
  'editorial',
  'elegant',
  'energetic',
  'friendly',
  'futuristic',
  'geometric',
  'handmade',
  'industrial',
  'luxurious',
  'minimal',
  'nostalgic',
  'organic',
  'playful',
  'precise',
  'quiet',
  'raw',
  'serious',
  'soft',
  'technical',
  'warm',
  'cool',
  'whimsical',
] as const

const MEASURED_LABELS: Record<string, string> = {
  'measured:color:monochrome': 'Little or no saturated color',
  'measured:color:one-accent': 'One accent color',
  'measured:color:multicolor': 'Many saturated colors',
  'measured:depth:flat': 'Flat, few shadows',
  'measured:depth:shadows': 'Shadows and elevation',
  'measured:shape:round': 'Round corners',
  'measured:shape:sharp': 'Sharp corners',
  'measured:shape:soft': 'Slightly rounded corners',
  'measured:theme:dark': 'Dark background',
  'measured:theme:light': 'Light background',
  'measured:theme:mid': 'Mid-tone background',
  'measured:type:mono': 'Monospace type',
  'measured:type:sans-only': 'Only sans-serif type',
  'measured:type:serif': 'Serif type',
}

export function traitLabel(feature: string): string {
  if (feature.startsWith('trait:')) {
    const word = feature.slice('trait:'.length)
    return word[0].toUpperCase() + word.slice(1)
  }
  return MEASURED_LABELS[feature] ?? feature
}

export function isTrait(feature: string) {
  return feature.startsWith('trait:') || feature.startsWith('measured:')
}

/** All observed traits of a rendered design. */
export function observeTraits(html: string): string[] {
  return [...measure(html), ...reported(html)]
}

/** The generator's own description, from `<!-- traits: a, b, c -->`. */
function reported(html: string): string[] {
  const match = html.match(/<!--\s*traits:\s*([^>]*?)\s*-->/i)
  if (!match) return []
  const words = new Set<string>(TRAIT_WORDS)
  const found = match[1]
    .split(',')
    .map((w) => w.trim().toLowerCase())
    .filter((w) => words.has(w))
  return [...new Set(found)].map((w) => `trait:${w}`)
}

type Color = {chroma: number; hue: number; lightness: number}

function styles(html: string) {
  return [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1])
    .join('\n')
}

function variables(css: string) {
  const vars = new Map<string, string>()
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g))
    if (!vars.has(m[1])) vars.set(m[1], m[2].trim())
  return vars
}

function resolve(value: string, vars: Map<string, string>, depth = 0): string {
  if (depth > 5) return value
  return value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/g,
    (_, name, fallback) =>
      resolve(vars.get(name) ?? fallback ?? '', vars, depth + 1),
  )
}

function fromRgb(r: number, g: number, b: number): Color {
  const lin = (c: number) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  const y = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  const lightness = y > 0.008856 ? (116 * Math.cbrt(y) - 16) / 100 : y * 9.033
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const chroma = max - min
  let hue = 0
  if (chroma > 0) {
    if (max === r) hue = ((g - b) / chroma + 6) % 6
    else if (max === g) hue = (b - r) / chroma + 2
    else hue = (r - g) / chroma + 4
    hue *= 60
  }
  return {chroma, hue, lightness}
}

function number(token: string, scale: number) {
  return token.endsWith('%')
    ? (parseFloat(token) / 100) * scale
    : parseFloat(token)
}

/** Parse one CSS color: hex, rgb(), hsl() or oklch(). */
export function parseColor(value: string): Color | null {
  const v = value.trim().toLowerCase()
  const hex = v.match(/^#([0-9a-f]{3,8})$/)
  if (hex) {
    let h = hex[1]
    if (h.length <= 4) h = [...h].map((c) => c + c).join('')
    const [r, g, b] = [0, 2, 4].map(
      (i) => parseInt(h.slice(i, i + 2), 16) / 255,
    )
    return fromRgb(r, g, b)
  }
  const fn = v.match(/^(rgba?|hsla?|oklch)\(([^)]*)\)$/)
  if (!fn) return null
  const parts = fn[2].split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3) return null
  if (fn[1].startsWith('rgb')) {
    const [r, g, b] = parts.slice(0, 3).map((p) => number(p, 255) / 255)
    return fromRgb(r, g, b)
  }
  if (fn[1].startsWith('hsl')) {
    const h = parseFloat(parts[0])
    const s = number(parts[1], 1) / (parts[1].endsWith('%') ? 1 : 100)
    const l = number(parts[2], 1) / (parts[2].endsWith('%') ? 1 : 100)
    const k = (n: number) => (n + h / 30) % 12
    const a = s * Math.min(l, 1 - l)
    const f = (n: number) =>
      l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
    return fromRgb(f(0), f(8), f(4))
  }
  const l = number(parts[0], 1)
  const c = number(parts[1], 0.4)
  return {
    chroma: Math.min(c / 0.25, 1),
    hue: parseFloat(parts[2]) || 0,
    lightness: l,
  }
}

function declarations(css: string, property: RegExp) {
  return [
    ...css.matchAll(
      new RegExp(`(?:^|[;{\\s])(?:${property.source})\\s*:\\s*([^;}]+)`, 'g'),
    ),
  ].map((m) => m[1].trim())
}

function backgroundColor(css: string, vars: Map<string, string>): Color | null {
  const rule = css.match(
    /(?:^|[}\s,])(?:html|body)\s*[,{][^}]*?background(?:-color)?\s*:\s*([^;}]+)/,
  )
  const candidates = [
    rule?.[1],
    ...[
      '--bg',
      '--background',
      '--paper',
      '--canvas',
      '--surface',
      '--color-bg',
    ].map((n) => vars.get(n)),
  ]
  for (const candidate of candidates) {
    if (!candidate) continue
    const resolved = resolve(candidate, vars)
    for (const token of resolved.match(
      /#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|oklch)\([^)]*\)/gi,
    ) ?? []) {
      const color = parseColor(token)
      if (color) return color
    }
  }
  return null
}

/** Deterministic traits from the design's CSS. Only emits what it can detect with confidence. */
export function measure(html: string): string[] {
  const css = styles(html)
  if (!css) return []
  const vars = variables(css)
  const out: string[] = []

  const bg = backgroundColor(css, vars)
  if (bg)
    out.push(
      `measured:theme:${bg.lightness < 0.4 ? 'dark' : bg.lightness > 0.7 ? 'light' : 'mid'}`,
    )

  const colors = [
    ...css.matchAll(/#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|oklch)\([^)]*\)/gi),
  ]
    .map((m) => parseColor(m[0]))
    .filter((c): c is Color => !!c)
  if (colors.length) {
    const hues = new Set(
      colors
        .filter(
          (c) => c.chroma > 0.3 && c.lightness > 0.15 && c.lightness < 0.95,
        )
        .map((c) => Math.round(c.hue / 40) % 9),
    )
    out.push(
      `measured:color:${hues.size === 0 ? 'monochrome' : hues.size <= 2 ? 'one-accent' : 'multicolor'}`,
    )
  }

  // font-family, the font shorthand, and any custom property holding a font stack.
  const stacks = [
    ...declarations(css, /font-family|font/),
    ...[...vars.values()].filter((v) => /serif|monospace/i.test(v)),
  ].map((s) => resolve(s, vars).toLowerCase())
  if (stacks.length) {
    const serif = stacks.some((s) =>
      /(^|[,\s"'])serif\b/.test(s.replace(/sans-serif/g, '')),
    )
    const mono = stacks.some((s) => /monospace|mono\b|code/.test(s))
    if (serif) out.push('measured:type:serif')
    if (mono) out.push('measured:type:mono')
    if (!serif && !mono) out.push('measured:type:sans-only')
  }

  const radii = declarations(css, /border-radius|--radius[\w-]*/)
    .map((r) => resolve(r, vars))
    .map((r) => {
      if (/%/.test(r) || /999|9999/.test(r)) return 999
      const m = r.match(/([\d.]+)(px|rem|em)?/)
      if (!m) return null
      return parseFloat(m[1]) * (m[2] === 'rem' || m[2] === 'em' ? 16 : 1)
    })
    .filter((r): r is number => r !== null)
    .sort((a, b) => a - b)
  if (radii.length) {
    const median = radii[Math.floor(radii.length / 2)]
    out.push(
      `measured:shape:${median <= 2 ? 'sharp' : median <= 10 ? 'soft' : 'round'}`,
    )
  }

  const shadows = declarations(css, /box-shadow/).filter(
    (s) => !/^none\b/.test(resolve(s, vars)),
  )
  out.push(`measured:depth:${shadows.length >= 3 ? 'shadows' : 'flat'}`)

  return out
}

/** Plain-language steering from what has been learned about traits, for the design prompt. */
export function steering(insights: TraitInsight[], confidence = 0.8) {
  const sure = insights.filter((i) => i.confidence >= confidence)
  return {
    away: sure
      .filter((i) => i.mean < 0)
      .slice(0, 4)
      .map((i) => traitLabel(i.feature).toLowerCase()),
    toward: sure
      .filter((i) => i.mean > 0)
      .slice(0, 4)
      .map((i) => traitLabel(i.feature).toLowerCase()),
  }
}
