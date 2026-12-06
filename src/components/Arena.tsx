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
import type {FormFactor} from '@/lib/form-factors'
import {submitChoice} from '@/lib/session/actions'
import type {ArenaState, TraitView} from '@/lib/session/view'
import {formatUsd} from '@/lib/usage'
import {paths} from '@/paths'

type Props = {initial: ArenaState; prompt: string}

type Side = 'left' | 'right'

export default function Arena({initial, prompt}: Props) {
  const [state, setState] = useState(initial)
  const [error, setError] = useState<string>()
  const [focus, setFocus] = useState<Side>()
  const [notes, setNotes] = useState(false)
  const [pending, startTransition] = useTransition()
  const {formFactor, round} = state
  const canChoose = !!round && !pending
  const suggestReveal = state.decided >= state.conceptsAfter
  const src = (id: string) =>
    round?.kind === 'product'
      ? paths.design(state.sessionId, id)
      : paths.specimen(formFactor, id)

  const decide = useCallback(
    (choice: Side | 'both' | 'neither') => {
      if (!round || pending) return
      const payload =
        choice === 'both' || choice === 'neither'
          ? {kind: choice}
          : {kind: 'pick', winnerId: round[choice]}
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
    [pending, round, state.sessionId],
  )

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
        <span className="text-muted tabular-nums">
          {state.decided} {state.decided === 1 ? 'choice' : 'choices'}
        </span>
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
            'rounded-md px-3 py-1 font-medium',
            suggestReveal
              ? 'bg-accent text-background'
              : 'bg-foreground text-background',
            state.decided === 0 && 'pointer-events-none opacity-40',
          )}
          href={paths.result(state.sessionId)}
          title="See what your choices revealed, and design concepts for your product"
        >
          Reveal my taste
        </Link>
      </header>

      {error && (
        <div className="border-border bg-panel border-b px-5 py-2 text-sm">
          {error}
        </div>
      )}

      <main className="flex flex-1 flex-col gap-4 p-5">
        <p className="text-muted text-center">
          {round?.kind === 'product'
            ? 'Two versions of your own product. Which do you prefer?'
            : "Which do you prefer? Go with your gut; it's about the look, not the content."}
          {suggestReveal
            ? ' Concepts for your product are being made: reveal your taste whenever you like.'
            : state.product.pending > 0 && state.product.ready === 0
              ? ' Versions of your product are being designed in your taste so far; they’ll join the comparisons soon.'
              : ''}
        </p>
        {round ? (
          <>
            <div
              className={clsx(
                'grid grid-cols-2 gap-5',
                formFactor === 'mobile' && 'mx-auto w-full max-w-3xl',
              )}
            >
              {(['left', 'right'] as const).map((side) => (
                <Candidate
                  disabled={!canChoose}
                  formFactor={formFactor}
                  hotkey={side === 'left' ? '←' : '→'}
                  key={round[side]}
                  onChoose={() => decide(side)}
                  onExpand={() => setFocus(side)}
                  src={src(round[side])}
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
          </>
        ) : (
          <p className="py-20 text-center">
            You've compared everything in the library.{' '}
            <Link className="underline" href={paths.result(state.sessionId)}>
              Reveal your taste
            </Link>
          </p>
        )}
        {notes && <LabNotes state={state} />}
      </main>

      {focus && round && (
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
            <DesignFrame
              actualSize
              formFactor={formFactor}
              src={src(round[focus])}
              title="Design"
            />
          </div>
        </div>
      )}
    </div>
  )
}

type CandidateProps = {
  disabled: boolean
  formFactor: FormFactor
  hotkey: string
  onChoose: () => void
  onExpand: () => void
  src: string
}

function Candidate({
  disabled,
  formFactor,
  hotkey,
  onChoose,
  onExpand,
  src,
}: CandidateProps) {
  return (
    <section
      className={clsx(
        'flex flex-col gap-3',
        formFactor === 'mobile' && 'mx-auto w-full max-w-[340px]',
      )}
    >
      <div className="border-border overflow-hidden rounded-lg border shadow-sm">
        <DesignFrame formFactor={formFactor} src={src} title="Design" />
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
          className="border-border text-muted hover:text-foreground rounded-lg border px-3"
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
  return (
    <section className="border-border bg-panel grid grid-cols-3 gap-6 rounded-lg border p-5">
      <div className="flex flex-col gap-2">
        <h2 className="text-muted text-xs font-medium tracking-wide uppercase">
          This round
        </h2>
        <p>{state.round?.rationale}</p>
        <p className="text-muted text-xs">
          Differs in: {state.differing.join(', ') || '—'}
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
        <p className="text-muted">
          Library comparisons are free: those designs are pre-built. The cost is
          writing your product's content and designing it, first in a few varied
          styles to compare, then as concepts.
        </p>
        <p className="tabular-nums">
          {formatUsd(state.cost.totalUsd)} so far, {state.cost.calls} model{' '}
          {state.cost.calls === 1 ? 'call' : 'calls'}
        </p>
      </div>
    </section>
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
