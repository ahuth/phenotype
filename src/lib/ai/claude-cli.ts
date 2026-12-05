import 'server-only'
import {spawn} from 'node:child_process'
import {tmpdir} from 'node:os'
import {
  CompletionError,
  type CompletionRequest,
  type Provider,
} from '@/lib/ai/types'

/**
 * Uses the locally installed, logged-in Claude Code (`claude -p`) so a personal demo can run on an
 * existing subscription instead of an API key. No streaming; reported cost is Claude Code's
 * API-equivalent estimate.
 */
export const claudeCliProvider: Provider = {
  name: 'claude-cli',
  complete(request: CompletionRequest) {
    const started = Date.now()
    const args = [
      '-p',
      '--output-format',
      'json',
      '--model',
      request.model,
      '--effort',
      request.effort,
      '--system-prompt',
      request.system,
      '--tools',
      '',
      '--strict-mcp-config',
      '--no-session-persistence',
    ]
    return new Promise((resolve, reject) => {
      // Run outside the project so no CLAUDE.md or project settings leak into the prompt.
      const child = spawn('claude', args, {
        cwd: tmpdir(),
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (chunk) => (stdout += chunk))
      child.stderr.on('data', (chunk) => (stderr += chunk))
      const empty = {
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costUsd: null,
        inputTokens: 0,
        latencyMs: 0,
        model: request.model,
        outputTokens: 0,
        provider: 'claude-cli',
      }
      child.on('error', (error) =>
        reject(
          new CompletionError(`Could not run claude: ${error.message}`, empty),
        ),
      )
      child.on('close', (code) => {
        const latencyMs = Date.now() - started
        let result
        try {
          result = JSON.parse(stdout)
        } catch {
          reject(
            new CompletionError(
              `claude exited ${code}: ${stderr.slice(0, 500)}`,
              {
                ...empty,
                latencyMs,
              },
            ),
          )
          return
        }
        const usage = {
          cacheReadTokens: result.usage?.cache_read_input_tokens ?? 0,
          cacheWriteTokens: result.usage?.cache_creation_input_tokens ?? 0,
          costUsd:
            typeof result.total_cost_usd === 'number'
              ? result.total_cost_usd
              : null,
          inputTokens: result.usage?.input_tokens ?? 0,
          latencyMs,
          model: request.model,
          outputTokens: result.usage?.output_tokens ?? 0,
          provider: 'claude-cli',
        }
        if (result.is_error || typeof result.result !== 'string') {
          reject(
            new CompletionError(
              String(result.result ?? 'claude returned an error'),
              usage,
            ),
          )
          return
        }
        request.onText?.(result.result)
        resolve({text: result.result, usage})
      })
      child.stdin.end(request.prompt)
    })
  },
}
