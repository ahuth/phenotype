'use client'

import clsx from 'clsx'
import Link from 'next/link'
import {
  useCallback,
  useEffect,
  useState,
  useTransition,
  type ReactNode,
} from 'react'
import DesignFrame from '@/components/DesignFrame'
import {retryFailed, submitChoice} from '@/lib/session/actions'
import type {ArenaState, DesignView, TraitView} from '@/lib/session/view'
import {formatTokens, formatUsd} from '@/lib/usage'
import {paths} from '@/paths'

type Props = {initial: ArenaState; prompt: string}

type Side = 'left' | 'right'

const POLL_MS = 1500

export default function Arena({initial, prompt}: Props) {
  const [state, setState] = useState(initial)
  const [error, setError] = useState<string>()
  const [focus, setFocus] = useState<Side>()
  const [notes, setNotes] = useState(false)
  const [pending, startTransition] = useTransition()
  const {round} = state
  const ready = round.left.status === 'ready' && round.right.status === 'ready'
  const canChoose = ready && !pending

  useEffect(() => {
    if (!state.working) return
    const timer = setInterval(async () => {
      const response = await fetch(paths.sessionState(state.sessionId), {
        cache: 'no-store',
      })
      if (response.ok) setState(await response.json())
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [state.sessionId, state.working])

  const decide = useCallback(
    (choice: 'left' | 'right' | 'both' | 'neither') => {
      if (!canChoose) return
      const payload =
        choice === 'both' || choice === 'neither'
          ? {kind: choice}
          : {kind: 'pick', winnerId: round[choice].id}
      setFocus(undefined)
      startTransition(async () => {
        const result = await submitChoice(state.sessionId, round.index, payload)
        if ('error' in result) setError(result.error)
        else {
          setError(undefined)
          setState(result)
        }
      })
    },
    [canChoose, round, state.sessionId],
  )

  const retry = () =>
    startTransition(async () => {
      setState(await retryFailed(state.sessionId))
    })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, textarea')
      )
        return
      const key = event.key.toLowerCase()
      if (key === 'arrowleft' || key === '1') decide('left')
      else if (key === 'arrowright' || key === '2') decide('right')
      else if (key === 'b') decide('both')
      else if (key === 'n') decide('neither')
      else if (key === 'f') setFocus((f) => (f ? undefined : 'left'))
      else if (key === 'escape') setFocus(undefined)
      else if (key === ' ' && focus) {
        event.preventDefault()
        setFocus((f) => (f === 'left' ? 'right' : 'left'))
      } else return
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [decide, focus])

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-border flex items-center gap-4 border-b px-5 py-3">
        <Link className="font-semibold tracking-tight" href={paths.home}>
          Phenotype
        </Link>
        <p className="text-muted min-w-0 flex-1 truncate" title={prompt}>
          {prompt}
        </p>
        <span className="text-muted tabular-nums">Round {round.index + 1}</span>
        <button
          className="border-border text-muted hover:text-foreground rounded-md border px-2.5 py-1 tabular-nums"
          onClick={() => setNotes((n) => !n)}
          title="Show what the system is testing and what it has learned"
          type="button"
        >
          {formatUsd(state.cost.totalUsd)} · Lab notes
        </button>
        <Link
          aria-disabled={state.decided === 0}
          className={clsx(
            'bg-foreground text-background rounded-md px-3 py-1 font-medium',
            state.decided === 0 && 'pointer-events-none opacity-40',
          )}
          href={paths.result(state.sessionId)}
        >
          I like where this is going
        </Link>
      </header>

      {state.contentError && (
        <Banner onRetry={retry}>
          Couldn't prepare the screen content: {state.contentError}
        </Banner>
      )}
      {error && <Banner>{error}</Banner>}

      <main className="flex flex-1 flex-col gap-4 p-5">
        <div className="grid grid-cols-2 gap-5">
          {(['left', 'right'] as const).map((side) => (
            <Candidate
              disabled={!canChoose}
              hotkey={side === 'left' ? '←' : '→'}
              key={side}
              onChoose={() => decide(side)}
              onExpand={() => setFocus(side)}
              onRetry={retry}
              sessionId={state.sessionId}
              view={round[side]}
            />
          ))}
        </div>
        <div className="text-muted flex items-center justify-center gap-2">
          <button
            className="border-border hover:text-foreground rounded-md border px-3 py-1.5 disabled:opacity-40"
            disabled={!canChoose}
            onClick={() => decide('both')}
            type="button"
          >
            Both are good <Kbd>B</Kbd>
          </button>
          <button
            className="border-border hover:text-foreground rounded-md border px-3 py-1.5 disabled:opacity-40"
            disabled={!canChoose}
            onClick={() => decide('neither')}
            type="button"
          >
            Neither <Kbd>N</Kbd>
          </button>
          <span className="ml-3 text-xs">
            <Kbd>F</Kbd> full size, <Kbd>Space</Kbd> to flip
          </span>
        </div>
        {notes && <LabNotes state={state} />}
      </main>

      {focus && (
        <div className="bg-background fixed inset-0 z-10 flex flex-col">
          <div className="border-border flex items-center gap-3 border-b px-5 py-2.5">
            <span className="font-medium">
              {focus === 'left' ? 'Left' : 'Right'} design
            </span>
            <span className="text-muted">
              <Kbd>Space</Kbd> flip · <Kbd>←</Kbd> <Kbd>→</Kbd> choose ·{' '}
              <Kbd>Esc</Kbd> close
            </span>
            <button
              className="text-muted ml-auto"
              onClick={() => setFocus(undefined)}
              type="button"
            >
              Close
            </button>
          </div>
          <div className="flex-1">
            <FocusFrame sessionId={state.sessionId} view={round[focus]} />
          </div>
        </div>
      )}
    </div>
  )
}

function FocusFrame({sessionId, view}: {sessionId: string; view: DesignView}) {
  if (view.status !== 'ready')
    return <p className="text-muted p-6">Still designing…</p>
  return (
    <DesignFrame
      actualSize
      src={paths.design(sessionId, view.id)}
      title="Design"
    />
  )
}

type CandidateProps = {
  disabled: boolean
  hotkey: string
  onChoose: () => void
  onExpand: () => void
  onRetry: () => void
  sessionId: string
  view: DesignView
}

function Candidate({
  disabled,
  hotkey,
  onChoose,
  onExpand,
  onRetry,
  sessionId,
  view,
}: CandidateProps) {
  return (
    <section className="flex flex-col gap-3">
      <div className="border-border relative overflow-hidden rounded-lg border shadow-sm">
        {view.status === 'ready' && (
          <DesignFrame
            key={view.id}
            src={paths.design(sessionId, view.id)}
            title="Design"
          />
        )}
        {view.status === 'pending' && (
          <>
            {view.partial ? (
              <DesignFrame srcDoc={view.partial} title="Design in progress" />
            ) : (
              <div className="bg-panel aspect-[1440/900] animate-pulse" />
            )}
            <div className="absolute right-3 bottom-3 rounded-full bg-black/70 px-3 py-1 text-xs text-white tabular-nums">
              Designing…{' '}
              {view.partial ? `${formatTokens(view.partial.length)} chars` : ''}
            </div>
          </>
        )}
        {view.status === 'error' && (
          <div className="bg-panel flex aspect-[1440/900] flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-muted">This design failed: {view.error}</p>
            <button className="underline" onClick={onRetry} type="button">
              Try again
            </button>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        <button
          className="bg-foreground text-background flex-1 rounded-lg py-2.5 font-medium transition-opacity hover:opacity-90 disabled:opacity-30"
          disabled={disabled}
          onClick={onChoose}
          type="button"
        >
          Prefer this <Kbd inverted>{hotkey}</Kbd>
        </button>
        <button
          className="border-border text-muted hover:text-foreground rounded-lg border px-3 disabled:opacity-30"
          disabled={view.status !== 'ready'}
          onClick={onExpand}
          title="View at full size"
          type="button"
        >
          Expand
        </button>
      </div>
    </section>
  )
}

function LabNotes({state}: {state: ArenaState}) {
  const {cost, round} = state
  return (
    <section className="border-border bg-panel grid grid-cols-3 gap-6 rounded-lg border p-5">
      <div className="flex flex-col gap-2">
        <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
          This round
        </h2>
        <p>
          <span className="font-medium">{round.strategy}.</span>{' '}
          {round.rationale}
        </p>
        <p className="text-muted text-xs">
          Differs in:{' '}
          {state.differing.join(', ') || 'nothing encoded (same genes)'}
        </p>
        <p className="text-muted text-xs">
          Pool: {state.population.active} designs ready
          {state.population.breeding > 0 &&
            `, ${state.population.breeding} being made`}
          .
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
          What it has learned
        </h2>
        {state.insights.length === 0 && (
          <p className="text-muted">Nothing yet. Make a choice.</p>
        )}
        <ul className="flex flex-col gap-1.5">
          {state.insights.slice(0, 6).map((i) => (
            <li className="flex items-center gap-2" key={i.gene}>
              <span className="text-muted w-28 shrink-0 text-xs">
                {i.geneLabel}
              </span>
              <span className="flex-1 truncate">{i.leadingLabel}</span>
              <span
                className="bg-border h-1.5 w-16 overflow-hidden rounded-full"
                title={`${Math.round(i.confidence * 100)}% confident over ${i.runnerUpLabel}`}
              >
                <span
                  className="bg-accent block h-full"
                  style={{width: `${Math.round(i.confidence * 100)}%`}}
                />
              </span>
            </li>
          ))}
        </ul>
        {state.traits.length > 0 && <TraitList traits={state.traits} />}
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
          Cost
        </h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 tabular-nums">
          <dt className="text-muted">Total</dt>
          <dd>{formatUsd(cost.totalUsd)}</dd>
          <dt className="text-muted">Per comparison</dt>
          <dd>{formatUsd(cost.costPerComparisonUsd)}</dd>
          <dt className="text-muted">This round</dt>
          <dd>{formatUsd(cost.currentRoundUsd)}</dd>
          <dt className="text-muted">Model calls</dt>
          <dd>
            {cost.calls}
            {cost.failedCalls > 0 && ` (${cost.failedCalls} failed)`}
          </dd>
          <dt className="text-muted">Tokens in / out</dt>
          <dd>
            {formatTokens(cost.inputTokens)} / {formatTokens(cost.outputTokens)}
          </dd>
          <dt className="text-muted">Avg design time</dt>
          <dd>
            {cost.avgDesignLatencyMs === null
              ? '—'
              : `${Math.round(cost.avgDesignLatencyMs / 1000)}s`}
          </dd>
        </dl>
        {!cost.priced && (
          <p className="text-muted text-xs">
            Some calls used a model without a known price.
          </p>
        )}
      </div>
    </section>
  )
}

function Banner({
  children,
  onRetry,
}: {
  children: ReactNode
  onRetry?: () => void
}) {
  return (
    <div className="border-border bg-panel flex items-center gap-3 border-b px-5 py-2 text-sm">
      <span className="flex-1">{children}</span>
      {onRetry && (
        <button className="underline" onClick={onRetry} type="button">
          Retry
        </button>
      )}
    </div>
  )
}

function Kbd({children, inverted}: {children: ReactNode; inverted?: boolean}) {
  return (
    <kbd
      className={clsx(
        'ml-1 rounded border px-1 font-sans text-xs',
        inverted
          ? 'border-background/30 text-background/70'
          : 'border-border text-muted',
      )}
    >
      {children}
    </kbd>
  )
}

function TraitList({traits}: {traits: TraitView[]}) {
  return (
    <ul className="flex flex-wrap gap-1.5 pt-1">
      {traits.map((t) => (
        <li
          className={clsx(
            'rounded-full border px-2 py-0.5 text-xs',
            t.mean > 0
              ? 'border-accent'
              : 'border-border text-muted line-through',
          )}
          key={t.label}
          title={`${Math.round(t.confidence * 100)}% sure you're ${t.mean > 0 ? 'drawn to' : 'not drawn to'} this`}
        >
          {t.label}
        </li>
      ))}
    </ul>
  )
}
