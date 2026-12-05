/**
 * The genotype: a small set of high-level design "genes". Each gene is a categorical axis whose
 * levels are art direction, not tokens. The generator interprets them freely, so two designs with
 * the same genome can still look different; the genome is what we reason about statistically.
 */

type Level = {label: string; direction: string}

export const GENES = {
  composition: {
    label: 'Composition',
    levels: {
      workspace: {
        label: 'App shell',
        direction:
          'App shell: a persistent navigation rail or sidebar framing one primary workspace.',
      },
      editorial: {
        label: 'Editorial',
        direction:
          'Editorial: magazine-like composition with asymmetric columns, big headlines, and content as the hero.',
      },
      bento: {
        label: 'Bento grid',
        direction:
          'Bento/mosaic: a modular grid of tiles of deliberately varied sizes, each a self-contained module.',
      },
      focused: {
        label: 'Single focus',
        direction:
          'Single focus: one central column or one dominant element, generous negative space, progressive disclosure.',
      },
      multipane: {
        label: 'Multi-pane',
        direction:
          'Multi-pane: two or three side-by-side panes (list, detail, context) like a pro tool or mail client.',
      },
      spatial: {
        label: 'Spatial',
        direction:
          'Spatial/canvas: floating panels, overlapping layers or a canvas metaphor that deliberately breaks the grid.',
      },
      bands: {
        label: 'Stacked bands',
        direction:
          'Stacked bands: full-width horizontal sections, each with its own rhythm and background.',
      },
    },
  },
  density: {
    label: 'Density',
    levels: {
      airy: {
        label: 'Airy',
        direction:
          'Airy: few elements on screen, lots of breathing room, large spacing.',
      },
      balanced: {
        label: 'Balanced',
        direction: 'Balanced: comfortable information density.',
      },
      dense: {
        label: 'Dense',
        direction:
          'Dense: information-rich, compact spacing, small type, many things visible at once, like a power tool.',
      },
    },
  },
  typography: {
    label: 'Typography',
    levels: {
      geometric: {
        label: 'Geometric sans',
        direction:
          'Geometric sans (e.g. Outfit, Manrope, Plus Jakarta Sans, Lexend): constructed, clean, friendly.',
      },
      grotesk: {
        label: 'Swiss grotesk',
        direction:
          'Neo-grotesk / Swiss (e.g. Inter Tight, Geist, Instrument Sans, Schibsted Grotesk): neutral, precise, tight.',
      },
      humanist: {
        label: 'Humanist sans',
        direction:
          'Humanist sans (e.g. IBM Plex Sans, Source Sans 3, Work Sans, Figtree): warm and highly readable.',
      },
      serif: {
        label: 'Editorial serif',
        direction:
          'Editorial serif headlines (e.g. Fraunces, Newsreader, Instrument Serif, Playfair Display) paired with a quiet sans.',
      },
      mono: {
        label: 'Monospace',
        direction:
          'Monospace-led (e.g. JetBrains Mono, IBM Plex Mono, Space Mono, Geist Mono): technical, terminal-adjacent.',
      },
      display: {
        label: 'Expressive display',
        direction:
          'Expressive display type (e.g. Bricolage Grotesque, Syne, Unbounded, Archivo Black): characterful, loud headlines.',
      },
    },
  },
  palette: {
    label: 'Color strategy',
    levels: {
      paper: {
        label: 'Light neutral',
        direction:
          'Light neutral: near-white or paper ground, ink text, color used sparingly.',
      },
      dark: {
        label: 'Dark',
        direction:
          'Dark: deep near-black or deeply tinted ground with luminous text and accents.',
      },
      tinted: {
        label: 'Tinted ground',
        direction:
          'Tinted ground: the whole surface is washed in a soft hue (cream, sage, lavender, sand, etc.).',
      },
      accent: {
        label: 'One bold accent',
        direction:
          'Neutral ground plus one saturated signature accent used decisively.',
      },
      vivid: {
        label: 'Vivid multicolor',
        direction:
          'Vivid multicolor: several saturated colors used confidently as blocks, categories or highlights.',
      },
      stark: {
        label: 'Stark contrast',
        direction:
          'Stark: black and white or two flat colors, poster-like contrast.',
      },
    },
  },
  hue: {
    label: 'Hue family',
    levels: {
      warm: {label: 'Warm', direction: 'Warm hues: reds, oranges, ambers.'},
      earthy: {
        label: 'Earthy',
        direction: 'Earthy hues: olive, terracotta, ochre, brown, clay.',
      },
      green: {label: 'Green', direction: 'Greens: from mint to forest.'},
      cool: {label: 'Cool', direction: 'Cool hues: blues, teals, cyans.'},
      violet: {
        label: 'Violet & pink',
        direction: 'Violets, magentas and pinks.',
      },
      achromatic: {
        label: 'Achromatic',
        direction:
          'Achromatic: grays, black and white, with at most a whisper of color.',
      },
    },
  },
  shape: {
    label: 'Shape',
    levels: {
      sharp: {
        label: 'Sharp',
        direction: 'Sharp: square corners everywhere, hard edges.',
      },
      subtle: {
        label: 'Subtle radius',
        direction: 'Subtle radius: small, consistent corner radii.',
      },
      soft: {
        label: 'Soft',
        direction: 'Soft: generous radii, rounded and approachable.',
      },
      organic: {
        label: 'Pill & organic',
        direction:
          'Pill and organic: capsules, circles, blobs and fluid curves.',
      },
    },
  },
  surface: {
    label: 'Surface & depth',
    levels: {
      flat: {
        label: 'Flat',
        direction: 'Flat: no shadows, separation via color and space only.',
      },
      ruled: {
        label: 'Hairline rules',
        direction:
          'Ruled: hairline borders, dividers and grids carry the structure.',
      },
      elevated: {
        label: 'Elevated',
        direction: 'Elevated: cards and panels float on soft, layered shadows.',
      },
      layered: {
        label: 'Translucent layers',
        direction:
          'Layered: translucency, background blur, overlapping planes.',
      },
      tactile: {
        label: 'Tactile',
        direction:
          'Tactile: chunky borders, hard offset shadows, bevels or textures; objects feel physical.',
      },
    },
  },
  hierarchy: {
    label: 'Hierarchy',
    levels: {
      quiet: {
        label: 'Quiet',
        direction:
          'Quiet: minimal scale contrast, understated, everything calm.',
      },
      balanced: {
        label: 'Balanced',
        direction: 'Balanced: conventional, clear hierarchy.',
      },
      dramatic: {
        label: 'Dramatic',
        direction:
          'Dramatic: huge type scale jumps, oversized numbers or headlines, strong weight contrast.',
      },
    },
  },
  personality: {
    label: 'Personality',
    levels: {
      minimal: {
        label: 'Minimal',
        direction: 'Minimal and reductive; nothing unnecessary.',
      },
      playful: {
        label: 'Playful',
        direction: 'Playful: humor, bounce, unexpected delight.',
      },
      retro: {
        label: 'Retro',
        direction: 'Retro: nods to an earlier era of computing or print.',
      },
      luxurious: {
        label: 'Luxurious',
        direction:
          'Luxurious and refined: restraint, elegance, premium materials.',
      },
      brutalist: {
        label: 'Brutalist',
        direction: 'Brutalist: raw, structural, unapologetic, visible system.',
      },
      organic: {
        label: 'Natural',
        direction: 'Natural and organic: calm, human, crafted.',
      },
      technical: {
        label: 'Technical',
        direction:
          'Technical: an instrument or control panel; precise, data-forward, engineered.',
      },
      friendly: {
        label: 'Friendly',
        direction: 'Friendly and warm: approachable, optimistic, reassuring.',
      },
    },
  },
  ornament: {
    label: 'Graphic devices',
    levels: {
      none: {
        label: 'Type & space only',
        direction: 'No ornament: typography, color and space do all the work.',
      },
      icons: {
        label: 'Icon-rich',
        direction:
          'Icon-rich: a consistent, distinctive inline-SVG icon language.',
      },
      geometric: {
        label: 'Abstract shapes',
        direction:
          'Abstract graphics: geometric shapes, lines or illustrations in CSS/SVG.',
      },
      dataviz: {
        label: 'Data visuals',
        direction:
          'Data visuals: charts, sparklines, meters and indicators as primary visuals.',
      },
      texture: {
        label: 'Texture',
        direction:
          'Texture: gradients, grain, patterns or noise give the surface character.',
      },
    },
  },
} as const satisfies Record<
  string,
  {label: string; levels: Record<string, Level>}
>

export type GeneKey = keyof typeof GENES
export type Genome = Record<GeneKey, string>

export const GENE_KEYS = Object.keys(GENES) as GeneKey[]

/** Cross-domain influences, injected in wildcard rounds to escape the generic AI aesthetic. */
export const INFLUENCES = [
  'Swiss railway signage and timetables',
  'Japanese stationery and packaging',
  'a 1980s scientific instrument panel',
  'a broadsheet newspaper front page',
  'museum exhibition wall labels',
  'mid-century airline ephemera',
  'an architectural blueprint',
  'a vintage field guide or botanical plate',
  'concert and rave posters',
  'early Macintosh system software',
  'a premium audio equipment faceplate',
  'a modern botanical apothecary',
  'Bauhaus exhibition graphics',
  'a nautical chart',
  'an independent bookshop shelf talker',
  'Formula 1 telemetry overlays',
  'risograph-printed zines',
  'a Scandinavian furniture catalogue',
  'a library card catalogue',
  'airport departure boards',
] as const

export function levelsOf(gene: GeneKey): string[] {
  return Object.keys(GENES[gene].levels)
}

export function level(gene: GeneKey, value: string): Level {
  return (GENES[gene].levels as Record<string, Level>)[value]
}

export function genomeKey(genome: Genome): string {
  return GENE_KEYS.map((gene) => genome[gene]).join('|')
}

export function diffGenes(a: Genome, b: Genome): GeneKey[] {
  return GENE_KEYS.filter((gene) => a[gene] !== b[gene])
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function randomGenome(): Genome {
  return Object.fromEntries(
    GENE_KEYS.map((gene) => [gene, pick(levelsOf(gene))]),
  ) as Genome
}

export function randomInfluence(): string {
  return pick(INFLUENCES)
}

/** A genome that differs from `other` on every gene. */
export function oppositeGenome(other: Genome): Genome {
  return Object.fromEntries(
    GENE_KEYS.map((gene) => [
      gene,
      pick(levelsOf(gene).filter((l) => l !== other[gene])),
    ]),
  ) as Genome
}

/** Change `count` genes (or exactly the given genes) to a different random level. */
export function mutate(
  genome: Genome,
  count: number,
  genes?: GeneKey[],
): Genome {
  const targets = genes ?? shuffle(GENE_KEYS).slice(0, count)
  const child = {...genome}
  for (const gene of targets) {
    child[gene] = pick(levelsOf(gene).filter((l) => l !== genome[gene]))
  }
  return child
}

/** Uniform crossover. Returns null if the parents are identical. */
export function crossover(a: Genome, b: Genome): Genome | null {
  const differing = diffGenes(a, b)
  if (differing.length < 2) return null
  // Guarantee the child takes at least one differing gene from each parent.
  const order = shuffle(differing)
  const child = {...a}
  child[order[0]] = b[order[0]]
  for (const gene of order.slice(2)) {
    if (Math.random() < 0.5) child[gene] = b[gene]
  }
  return child
}

export function describeGenome(genome: Genome): string {
  return GENE_KEYS.map(
    (gene) => `- ${GENES[gene].label}: ${level(gene, genome[gene]).direction}`,
  ).join('\n')
}

export function describeChange(
  gene: GeneKey,
  from: string,
  to: string,
): string {
  return `${GENES[gene].label}: from "${level(gene, from).label}" to "${level(gene, to).label}" (${level(gene, to).direction})`
}

export function featuresOf(genome: Genome): string[] {
  return GENE_KEYS.map((gene) => `${gene}:${genome[gene]}`)
}
