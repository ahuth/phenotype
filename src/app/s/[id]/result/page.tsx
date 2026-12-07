import Link from 'next/link'
import {notFound} from 'next/navigation'
import {after} from 'next/server'
import BriefPanel from '@/components/BriefPanel'
import ConceptsPanel from '@/components/ConceptsPanel'
import DesignFrame from '@/components/DesignFrame'
import RatingControl from '@/components/RatingControl'
import SubmitButton from '@/components/SubmitButton'
import {loadLibrary} from '@/lib/library'
import {insights} from '@/lib/preference'
import {
  currentDesign,
  ensureConcepts,
  getOwnedSession,
  hasStalledWork,
  revealedDesigns,
  runPending,
} from '@/lib/session'
import {extendSession} from '@/lib/session/actions'
import {readDesignHtml} from '@/lib/session/store'
import {traitViews} from '@/lib/session/view'
import {decided, rankSpecimens} from '@/lib/strategy'
import {extractTokens} from '@/lib/tokens'
import {formatTokens, formatUsd, summarizeUsage} from '@/lib/usage'
import {paths} from '@/paths'

export default async function RevealPage({
  params,
}: {
  params: Promise<{id: string}>
}) {
  const {id} = await params
  const owned = await getOwnedSession(id)
  if (!owned) notFound()
  // Came to the reveal before concepts were started in the background: start them now.
  const session = await ensureConcepts(owned)
  if (hasStalledWork(session)) after(() => runPending(session))

  const {specimens} = await loadLibrary(session.formFactor)
  const design = currentDesign(session)
  const html = design ? await readDesignHtml(session, design.id) : null
  const tokens = html ? extractTokens(html) : []
  const closest = rankSpecimens(session, specimens).slice(0, 3)
  const profile = insights(session.posterior).filter((i) => i.confidence >= 0.6)
  const traits = traitViews(session, 12)
  const cost = summarizeUsage(session)

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-14 px-6 py-10">
      <header className="flex items-center gap-4">
        <Link className="font-semibold tracking-tight" href={paths.home}>
          Phenotype
        </Link>
        <p className="text-muted min-w-0 flex-1 truncate">{session.prompt}</p>
        {decided(session) >= session.choiceLimit ? (
          <form action={extendSession.bind(null, id)}>
            <SubmitButton>10 more choices</SubmitButton>
          </form>
        ) : (
          <Link
            className="border-border rounded-md border px-3 py-1"
            href={paths.session(id)}
          >
            Keep choosing
          </Link>
        )}
      </header>

      <section className="flex flex-col gap-6">
        <h1 className="text-2xl font-semibold tracking-tight">
          What your {cost.comparisons} choices revealed
        </h1>
        <div className="grid grid-cols-2 gap-10">
          <div className="flex flex-col gap-3">
            <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
              Design qualities
            </h2>
            {profile.length === 0 && (
              <p className="text-muted">Nothing conclusive yet.</p>
            )}
            <ul className="flex flex-col gap-2">
              {profile.map((i) => (
                <li className="flex items-center gap-3" key={i.gene}>
                  <span className="text-muted w-32 shrink-0">
                    {i.geneLabel}
                  </span>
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
              Sorted by how much each quality seems to matter to you.
              Percentages are the model's confidence that you prefer the leading
              option over the runner-up.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
              In what you saw
            </h2>
            {traits.length === 0 && (
              <p className="text-muted">Nothing conclusive yet.</p>
            )}
            <ul className="flex flex-col gap-1.5">
              {traits.map((t) => (
                <li className="flex items-center gap-3" key={t.label}>
                  <span className="flex-1">
                    {t.mean > 0 ? 'Drawn to' : 'Not drawn to'}{' '}
                    <span className="font-medium">{t.label.toLowerCase()}</span>
                  </span>
                  <span className="text-muted w-10 text-right text-xs tabular-nums">
                    {Math.round(t.confidence * 100)}%
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-muted text-xs">
              Traits measured from the designs' CSS, or described by the
              generator.
            </p>
          </div>
        </div>
        {closest.length > 0 && (
          <div className="flex flex-col gap-3">
            <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
              Closest to your taste, of what you saw
            </h2>
            <div
              className={
                session.formFactor === 'mobile'
                  ? 'mx-auto grid w-full max-w-3xl grid-cols-3 gap-4'
                  : 'grid grid-cols-3 gap-4'
              }
            >
              {closest.map((s) => (
                <a
                  className="border-border overflow-hidden rounded-md border"
                  href={paths.specimen(session.formFactor, s.id)}
                  key={s.id}
                  target="_blank"
                >
                  <DesignFrame
                    formFactor={session.formFactor}
                    src={paths.specimen(session.formFactor, s.id)}
                    title="Library design"
                  />
                </a>
              ))}
            </div>
          </div>
        )}
      </section>

      <ConceptsPanel
        chosenId={session.chosenDesignId}
        contentError={session.contentError}
        designs={revealedDesigns(session).map((d) => ({
          change: d.change,
          error: d.error,
          id: d.id,
          kind: d.kind,
          status: d.status,
        }))}
        formFactor={session.formFactor}
        sessionId={id}
      />

      {design && (
        <>
          <RatingControl initial={session.rating} sessionId={id} />
          <section className="flex flex-col gap-3">
            <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
              Tokens{' '}
              {session.chosenDesignId
                ? 'of the chosen design'
                : 'of the top design'}
            </h2>
            {tokens.length === 0 && (
              <p className="text-muted">No tokens found in the design.</p>
            )}
            <ul className="grid grid-cols-3 gap-x-6 gap-y-1.5">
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
          <BriefPanel brief={session.brief} sessionId={id} />
        </>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
          Cost
        </h2>
        <dl className="grid max-w-md grid-cols-2 gap-y-1 tabular-nums">
          <dt className="text-muted">Comparisons</dt>
          <dd>{cost.comparisons}</dd>
          <dt className="text-muted">Total cost</dt>
          <dd>{formatUsd(cost.totalUsd)}</dd>
          <dt className="text-muted">Model calls</dt>
          <dd>
            {cost.calls} ({cost.failedCalls} failed)
          </dd>
          <dt className="text-muted">Tokens in / out</dt>
          <dd>
            {formatTokens(cost.inputTokens)} / {formatTokens(cost.outputTokens)}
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
      </section>
    </main>
  )
}
