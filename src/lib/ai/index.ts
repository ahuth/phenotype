import 'server-only'
import {anthropicProvider} from '@/lib/ai/anthropic'
import {claudeCliProvider} from '@/lib/ai/claude-cli'
import type {Effort, Provider} from '@/lib/ai/types'

export const config = {
  designEffort:
    (process.env.PHENOTYPE_DESIGN_EFFORT as Effort | undefined) || 'medium',
  model: process.env.PHENOTYPE_MODEL || 'claude-opus-5-5',
  // Use the API when a key is configured, otherwise the locally logged-in Claude Code.
  provider:
    process.env.PHENOTYPE_PROVIDER ||
    (process.env.ANTHROPIC_API_KEY ? 'anthropic' : 'claude-cli'),
}

export function getProvider(name: string = config.provider): Provider {
  if (name === 'claude-cli') return claudeCliProvider
  return anthropicProvider
}

/** Pull the first JSON object out of a model response (tolerates code fences and preamble). */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start)
    throw new Error('No JSON object in response')
  return JSON.parse(text.slice(start, end + 1))
}

/** Pull an HTML document out of a model response. */
export function extractHtml(text: string): string {
  const start = text.search(/<!doctype html|<html/i)
  const body = start === -1 ? text : text.slice(start)
  const end = body.toLowerCase().lastIndexOf('</html>')
  return end === -1 ? body : body.slice(0, end + '</html>'.length)
}
