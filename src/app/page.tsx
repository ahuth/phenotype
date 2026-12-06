import {UserButton} from '@clerk/nextjs'
import clsx from 'clsx'
import Link from 'next/link'
import {connection} from 'next/server'
import SubmitButton from '@/components/SubmitButton'
import {config, provider} from '@/lib/ai'
import {requireUser} from '@/lib/auth'
import {FORM_FACTOR_KEYS, FORM_FACTORS} from '@/lib/form-factors'
import {loadLibrary} from '@/lib/library'
import {startExploration} from '@/lib/session/actions'
import {listSessions} from '@/lib/session/store'
import {formatUsd, summarizeUsage} from '@/lib/usage'
import {paths} from '@/paths'

export default async function Home() {
  await connection()
  const sessions = await listSessions(await requireUser())
  const libraries = await Promise.all(
    FORM_FACTOR_KEYS.map(async (key) => ({
      count: (await loadLibrary(key)).specimens.length,
      key,
    })),
  )
  const firstAvailable = libraries.find((l) => l.count >= 2)?.key
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-12 px-6 py-20">
      <header className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-semibold tracking-tight">Phenotype</h1>
          <UserButton />
        </div>
        <p className="text-muted text-base">
          Describe what you're designing. Then pick the one you prefer, again
          and again, to reveal your taste. No design vocabulary required. At the
          end you get concepts for your product, in that taste.
        </p>
      </header>

      {!firstAvailable && (
        <p className="border-border bg-panel rounded-lg border p-4">
          There's no design library yet, so there's nothing to compare. Build
          one first (once per form factor), then reload this page:
          <code className="mt-2 block font-mono text-xs">
            npm run library:build -- desktop 60
          </code>
        </p>
      )}

      <form action={startExploration} className="flex flex-col gap-4">
        <textarea
          autoFocus
          className="border-border bg-panel focus:border-foreground/40 min-h-32 rounded-lg border p-4 text-base outline-none"
          name="prompt"
          placeholder="e.g. A habit tracker for people who hate habit trackers. Or: an internal dashboard for a small bakery to manage wholesale orders."
          required
        />
        <fieldset className="flex items-center gap-4">
          {libraries.map(({count, key}) => (
            <label
              className={clsx(
                'flex items-center gap-1.5',
                count < 2 && 'text-muted',
              )}
              key={key}
              title={
                count < 2
                  ? `No library yet. Run: npm run library:build -- ${key} 60`
                  : `${count} design languages in the library`
              }
            >
              <input
                defaultChecked={key === firstAvailable}
                disabled={count < 2}
                name="formFactor"
                required
                type="radio"
                value={key}
              />
              {FORM_FACTORS[key].label}
              {count < 2 && ' (no library yet)'}
            </label>
          ))}
        </fieldset>
        <div className="flex items-center gap-4">
          <span className="text-muted flex-1 text-xs">
            {provider.name} · {config.model}
          </span>
          <SubmitButton disabled={!firstAvailable}>
            Start exploring
          </SubmitButton>
        </div>
      </form>

      {sessions.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
            Explorations
          </h2>
          <ul className="divide-border border-border divide-y rounded-lg border">
            {sessions.map((session) => {
              const cost = summarizeUsage(session)
              return (
                <li key={session.id}>
                  <Link
                    className="hover:bg-panel flex items-center gap-4 px-4 py-3"
                    href={paths.session(session.id)}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {session.prompt}
                    </span>
                    <span className="text-muted text-xs tabular-nums">
                      {FORM_FACTORS[session.formFactor]?.label ?? 'Old format'}{' '}
                      · {cost.comparisons} picks · {formatUsd(cost.totalUsd)}
                      {session.rating ? ` · ${'★'.repeat(session.rating)}` : ''}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </main>
  )
}
