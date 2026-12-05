import {UserButton} from '@clerk/nextjs'
import Link from 'next/link'
import {connection} from 'next/server'
import SubmitButton from '@/components/SubmitButton'
import {config} from '@/lib/ai'
import {startExploration} from '@/lib/session/actions'
import {requireUser} from '@/lib/auth'
import {listSessions} from '@/lib/session/store'
import {formatUsd, summarizeUsage} from '@/lib/usage'
import {paths} from '@/paths'

export default async function Home() {
  await connection()
  const sessions = await listSessions(await requireUser())
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-12 px-6 py-20">
      <header className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-semibold tracking-tight">Phenotype</h1>
          <UserButton />
        </div>
        <p className="text-muted text-base">
          Describe what you're designing. Then just pick the one you prefer,
          again and again, until you love it. No design vocabulary required.
        </p>
      </header>

      <form action={startExploration} className="flex flex-col gap-4">
        <textarea
          autoFocus
          className="border-border bg-panel focus:border-foreground/40 min-h-32 rounded-lg border p-4 text-base outline-none"
          name="prompt"
          placeholder="e.g. A habit tracker for people who hate habit trackers. Or: an internal dashboard for a small bakery to manage wholesale orders."
          required
        />
        <div className="flex items-center gap-4">
          <fieldset className="text-muted flex items-center gap-3">
            <label className="flex items-center gap-1.5">
              <input defaultChecked name="mode" type="radio" value="adaptive" />{' '}
              Adaptive
            </label>
            <label
              className="flex items-center gap-1.5"
              title="Naive baseline: each round is a random variation of your last pick. Use it to compare against adaptive."
            >
              <input name="mode" type="radio" value="naive" /> Naive baseline
            </label>
          </fieldset>
          <span className="text-muted flex-1 text-right text-xs">
            {config.provider} · {config.model}
          </span>
          <SubmitButton>Start exploring</SubmitButton>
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
                      {session.mode === 'naive' ? 'baseline · ' : ''}
                      {cost.comparisons} picks · {formatUsd(cost.totalUsd)}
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
