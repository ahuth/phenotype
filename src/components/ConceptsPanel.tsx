'use client'

import clsx from 'clsx'
import {useRouter} from 'next/navigation'
import {useEffect, useState, useTransition} from 'react'
import DesignFrame from '@/components/DesignFrame'
import type {FormFactor} from '@/lib/form-factors'
import {pickConcept, refreshConcepts, retryFailed} from '@/lib/session/actions'
import type {Concept} from '@/lib/session/types'
import {paths} from '@/paths'

type Props = {
  chosenId?: string
  concepts: Pick<Concept, 'error' | 'id' | 'status'>[]
  contentError?: string
  formFactor: FormFactor
  sessionId: string
}

const POLL_MS = 3000

/** The latest batch of concepts for the person's product, generated from their revealed taste. */
export default function ConceptsPanel({
  chosenId,
  concepts,
  contentError,
  formFactor,
  sessionId,
}: Props) {
  const router = useRouter()
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const working = concepts.some((c) => c.status === 'pending')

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
          Concepts for your product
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
        Three interpretations of your taste: the model's best guess, and two
        plausible alternatives. Choose the one you'd build on.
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
        {concepts.map((concept, i) => (
          <div className="flex flex-col gap-2" key={concept.id}>
            <div
              className={clsx(
                'overflow-hidden rounded-lg border shadow-sm',
                concept.id === chosenId
                  ? 'border-foreground ring-foreground ring-2'
                  : 'border-border',
              )}
            >
              {concept.status === 'ready' ? (
                <DesignFrame
                  formFactor={formFactor}
                  src={paths.design(sessionId, concept.id)}
                  title={`Concept ${i + 1}`}
                />
              ) : (
                <div
                  className={clsx(
                    'bg-panel flex items-center justify-center p-6 text-center',
                    formFactor === 'mobile'
                      ? 'aspect-[390/844]'
                      : 'aspect-[1440/900]',
                    concept.status === 'pending' && 'animate-pulse',
                  )}
                >
                  {concept.status === 'pending' ? (
                    <span className="text-muted">Designing…</span>
                  ) : (
                    <span className="text-muted">
                      Failed: {concept.error}{' '}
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
            {concept.status === 'ready' && (
              <div className="flex items-center gap-3 text-sm">
                <button
                  className={clsx(
                    'rounded-md px-3 py-1 font-medium',
                    concept.id === chosenId
                      ? 'bg-foreground text-background'
                      : 'border-border border',
                  )}
                  disabled={pending}
                  onClick={() => run(() => pickConcept(sessionId, concept.id))}
                  type="button"
                >
                  {concept.id === chosenId ? 'Chosen' : 'Choose this'}
                </button>
                <a
                  className="text-muted underline"
                  href={paths.design(sessionId, concept.id)}
                  target="_blank"
                >
                  Full size
                </a>
                <a
                  className="text-muted underline"
                  href={paths.designDownload(sessionId, concept.id)}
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
