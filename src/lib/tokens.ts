export type Token = {isColor: boolean; name: string; value: string}

const COLOR =
  /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\(.*\))$/i

/** Deterministically pull the :root custom properties out of a generated design. */
export function extractTokens(html: string): Token[] {
  const tokens: Token[] = []
  for (const block of html.matchAll(/:root\s*\{([^}]*)\}/g)) {
    for (const decl of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
      const value = decl[2].trim()
      tokens.push({isColor: COLOR.test(value), name: decl[1], value})
    }
  }
  return tokens
}
