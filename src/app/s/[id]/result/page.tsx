import Link from 'next/link'
import {notFound} from 'next/navigation'
import BriefPanel from '@/components/BriefPanel'
import DesignFrame from '@/components/DesignFrame'
import RatingControl from '@/components/RatingControl'
import {insights} from '@/lib/preference'
import {champion, getOwnedSession, likedDesigns} from '@/lib/session'
import {readDesignHtml} from '@/lib/session/store'
import {traitViews} from '@/lib/session/view'
import {strategyLabel} from '@/lib/strategy'
import {extractTokens} from '@/lib/tokens'
import {formatTokens, formatUsd, summarizeUsage} from '@/lib/usage'
import {paths} from '@/paths'

export default async function ResultPage({
  params,
}: {
  params: Promise<{id: string}>
}) {
  const {id} = await params
  const session = await getOwnedSession(id)
  if (!session) notFound()
  const best = champion(session)
  const html = best ? await readDesignHtml(id, best.id) : null
  const tokens = html ? extractTokens(html) : []
  const liked = likedDesigns(session).filter((d) => d.id !== best?.id)
  const cost = summarizeUsage(session)
  const profile = insights(session.posterior)
  const traits = traitViews(session, 12)

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-12 px-6 py-10">
      <header className="flex items-center gap-4">
        <Link className="font-semibold tracking-tight" href={paths.home}>
          Phenotype
        </Link>
        <p className="text-muted min-w-0 flex-1 truncate">{session.prompt}</p>
        <Link
          className="border-border rounded-md border px-3 py-1"
          href={paths.session(id)}
        >
          Keep exploring
        </Link>
      </header>

      {best ? (
        <section className="flex flex-col gap-4">
          <div className="flex items-end gap-4">
            <h1 className="flex-1 text-2xl font-semibold tracking-tight">
              Your direction
            </h1>
            <a
              className="underline"
              href={paths.design(id, best.id)}
              target="_blank"
            >
              Open full size
            </a>
            <a className="underline" href={paths.designDownload(id, best.id)}>
              Download HTML
            </a>
          </div>
          <div className="border-border overflow-hidden rounded-lg border shadow-sm">
            <DesignFrame
              src={paths.design(id, best.id)}
              title="Your favorite design"
            />
          </div>
          <RatingControl initial={session.rating} sessionId={id} />
        </section>
      ) : (
        <p className="text-muted">Make a few choices first.</p>
      )}

      <div className="grid grid-cols-2 gap-10">
        <section className="flex flex-col gap-3">
          <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
            Your taste, as learned
          </h2>
          <ul className="flex flex-col gap-2">
            {profile.map((i) => (
              <li className="flex items-center gap-3" key={i.gene}>
                <span className="text-muted w-32 shrink-0">{i.geneLabel}</span>
                <span className="flex-1">
                  {i.leadingLabel}{' '}
                  <span className="text-muted text-xs">
                    over {i.runnerUpLabel}
                  </span>
                </span>
                <span className="text-muted w-10 text-right text-xs tabular-nums">
                  {Math.round(i.confidence * 100)}%
                </span>
              </li>
            ))}
          </ul>
          <p className="text-muted text-xs">
            Sorted by how much each quality seems to matter to you. Percentages
            are the model's confidence that you prefer the leading option over
            the runner-up.
          </p>
          {traits.length > 0 && (
            <>
              <h3 className="text-muted pt-4 text-xs font-medium tracking-wide uppercase">
                In what you saw
              </h3>
              <ul className="flex flex-col gap-1.5">
                {traits.map((t) => (
                  <li className="flex items-center gap-3" key={t.label}>
                    <span className="flex-1">
                      {t.mean > 0 ? 'Drawn to' : 'Not drawn to'}{' '}
                      <span className="font-medium">
                        {t.label.toLowerCase()}
                      </span>
                    </span>
                    <span className="text-muted w-10 text-right text-xs tabular-nums">
                      {Math.round(t.confidence * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-muted text-xs">
                Traits measured from the rendered designs' CSS, or described by
                the generator, rather than what was asked for.
              </p>
            </>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
            Tokens
          </h2>
          {tokens.length === 0 && (
            <p className="text-muted">No tokens found in the design.</p>
          )}
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5">
            {tokens.map((t) => (
              <li
                className="flex min-w-0 items-center gap-2 text-xs"
                key={t.name}
              >
                {t.isColor && (
                  <span
                    className="border-border size-4 shrink-0 rounded border"
                    style={{background: t.value}}
                  />
                )}
                <span className="text-muted font-mono">{t.name}</span>
                <span className="truncate font-mono" title={t.value}>
                  {t.value}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {best && <BriefPanel brief={session.brief} sessionId={id} />}

      {liked.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
            Mood board: everything else you liked
          </h2>
          <div className="grid grid-cols-3 gap-4">
            {liked.map((d) => (
              <a
                className="border-border overflow-hidden rounded-md border"
                href={paths.design(id, d.id)}
                key={d.id}
                target="_blank"
              >
                <DesignFrame
                  src={paths.design(id, d.id)}
                  title="Liked design"
                />
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="grid grid-cols-2 gap-10">
        <div className="flex flex-col gap-3">
          <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
            Cost
          </h2>
          <dl className="grid grid-cols-2 gap-y-1 tabular-nums">
            <dt className="text-muted">Comparisons</dt>
            <dd>{cost.comparisons}</dd>
            <dt className="text-muted">Total cost</dt>
            <dd>{formatUsd(cost.totalUsd)}</dd>
            <dt className="text-muted">Cost per comparison</dt>
            <dd>{formatUsd(cost.costPerComparisonUsd)}</dd>
            <dt className="text-muted">Model calls</dt>
            <dd>
              {cost.calls} ({cost.failedCalls} failed)
            </dd>
            <dt className="text-muted">Tokens in / out / cached</dt>
            <dd>
              {formatTokens(cost.inputTokens)} /{' '}
              {formatTokens(cost.outputTokens)} /{' '}
              {formatTokens(cost.cacheReadTokens)}
            </dd>
            <dt className="text-muted">Avg time per design</dt>
            <dd>
              {cost.avgDesignLatencyMs === null
                ? '—'
                : `${Math.round(cost.avgDesignLatencyMs / 1000)}s`}
            </dd>
            <dt className="text-muted">Setup</dt>
            <dd>
              {session.provider} · {session.model}
            </dd>
          </dl>
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
            History
          </h2>
          <ol className="flex flex-col gap-1 text-xs">
            {session.rounds
              .filter((r) => r.choice)
              .map((r) => (
                <li className="flex gap-3" key={r.index}>
                  <span className="text-muted w-6 tabular-nums">
                    {r.index + 1}
                  </span>
                  <span className="w-24">{strategyLabel(r.strategy)}</span>
                  <span className="text-muted">
                    {r.choice!.kind === 'pick'
                      ? r.choice!.winnerId === r.aId
                        ? 'kept the favorite'
                        : 'took the challenger'
                      : r.choice!.kind}
                  </span>
                </li>
              ))}
          </ol>
        </div>
      </section>
    </main>
  )
}
