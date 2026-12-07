'use client'

import clsx from 'clsx'
import {useRouter} from 'next/navigation'
import {useEffect, useState, useTransition} from 'react'
import DesignFrame from '@/components/DesignFrame'
import {DESIGN_KIND_LABELS} from '@/lib/evolution'
import type {FormFactor} from '@/lib/form-factors'
import {pickDesign, refreshConcepts, retryFailed} from '@/lib/session/actions'
import type {Design} from '@/lib/session/types'
import {paths} from '@/paths'

type Props = {
  chosenId?: string
  contentError?: string
  designs: Pick<Design, 'change' | 'error' | 'id' | 'kind' | 'status'>[]
  formFactor: FormFactor
  sessionId: string
}

const POLL_MS = 3000

/** The best designs of the person's product by what the model learned, and any still being made. */
export default function ConceptsPanel({
  chosenId,
  contentError,
  designs,
  formFactor,
  sessionId,
}: Props) {
  const router = useRouter()
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const working = designs.some((c) => c.status === 'pending')

  useEffect(() => {
    if (!working || contentError) return
    const timer = setInterval(() => router.refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [contentError, router, working])

  const run = (action: () => Promise<{error?: string} | void>) =>
    startTransition(async () => {
      const result = await action()
      setError(result ? result.error : undefined)
      router.refresh()
    })

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-end gap-4">
        <h2 className="flex-1 text-2xl font-semibold tracking-tight">
          Your product, in your taste
        </h2>
        <button
          className="border-border rounded-md border px-3 py-1 disabled:opacity-50"
          disabled={pending || working}
          onClick={() => run(() => refreshConcepts(sessionId))}
          title="Make three new concepts from everything your choices have revealed so far"
          type="button"
        >
          {working ? 'Designing…' : 'New concepts from my latest choices'}
        </button>
      </div>
      <p className="text-muted">
        Your product, best first by everything your choices revealed: the latest
        design of each line that evolved while you chose, and concepts designed
        from the model's picture of your taste. Choose the one you'd build on.
      </p>
      {contentError && (
        <p className="text-muted">
          Couldn't prepare your product's content: {contentError}{' '}
          <button
            className="underline"
            onClick={() => run(() => retryFailed(sessionId))}
            type="button"
          >
            Retry
          </button>
        </p>
      )}
      {error && <p className="text-muted">{error}</p>}
      <div
        className={clsx(
          'grid grid-cols-3 gap-5',
          formFactor === 'mobile' && 'mx-auto w-full max-w-4xl',
        )}
      >
        {designs.map((design, i) => (
          <div className="flex flex-col gap-2" key={design.id}>
            <div
              className={clsx(
                'overflow-hidden rounded-lg border shadow-sm',
                design.id === chosenId
                  ? 'border-foreground ring-foreground ring-2'
                  : 'border-border',
              )}
            >
              {design.status === 'ready' ? (
                <DesignFrame
                  formFactor={formFactor}
                  src={paths.design(sessionId, design.id)}
                  title={`Design ${i + 1}`}
                />
              ) : (
                <div
                  className={clsx(
                    'bg-panel flex items-center justify-center p-6 text-center',
                    formFactor === 'mobile'
                      ? 'aspect-[390/844]'
                      : 'aspect-[1440/900]',
                    design.status === 'pending' && 'animate-pulse',
                  )}
                >
                  {design.status === 'pending' ? (
                    <span className="text-muted">Designing…</span>
                  ) : (
                    <span className="text-muted">
                      Failed: {design.error}{' '}
                      <button
                        className="underline"
                        onClick={() => run(() => retryFailed(sessionId))}
                        type="button"
                      >
                        Try again
                      </button>
                    </span>
                  )}
                </div>
              )}
            </div>
            {design.status === 'ready' && (
              <div className="flex items-center gap-3 text-sm">
                <span className="text-muted" title={design.change}>
                  {DESIGN_KIND_LABELS[design.kind]}
                </span>
                <button
                  className={clsx(
                    'rounded-md px-3 py-1 font-medium',
                    design.id === chosenId
                      ? 'bg-foreground text-background'
                      : 'border-border border',
                  )}
                  disabled={pending}
                  onClick={() => run(() => pickDesign(sessionId, design.id))}
                  type="button"
                >
                  {design.id === chosenId ? 'Chosen' : 'Choose this'}
                </button>
                <a
                  className="text-muted underline"
                  href={paths.design(sessionId, design.id)}
                  target="_blank"
                >
                  Full size
                </a>
                <a
                  className="text-muted underline"
                  href={paths.designDownload(sessionId, design.id)}
                >
                  HTML
                </a>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
