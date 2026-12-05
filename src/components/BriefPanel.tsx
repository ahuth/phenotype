'use client'

import {useRouter} from 'next/navigation'
import {useState, useTransition} from 'react'
import {generateBrief} from '@/lib/session/actions'

type Props = {brief?: string; sessionId: string}

export default function BriefPanel({brief, sessionId}: Props) {
  const router = useRouter()
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const [copied, setCopied] = useState(false)

  const write = () =>
    startTransition(async () => {
      const result = await generateBrief(sessionId)
      setError(result.error)
      router.refresh()
    })

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <h2 className="text-muted flex-1 text-xs font-medium tracking-wide uppercase">
          Design brief
        </h2>
        {brief && (
          <button
            className="text-muted underline"
            onClick={() => {
              navigator.clipboard.writeText(brief)
              setCopied(true)
            }}
            type="button"
          >
            {copied ? 'Copied' : 'Copy markdown'}
          </button>
        )}
        <button
          className="border-border rounded-md border px-3 py-1 disabled:opacity-50"
          disabled={pending}
          onClick={write}
          type="button"
        >
          {pending
            ? 'Writing…'
            : brief
              ? 'Rewrite'
              : 'Write a brief for a coding agent'}
        </button>
      </div>
      {error && <p className="text-muted">{error}</p>}
      {brief && (
        <pre className="border-border bg-panel rounded-lg border p-5 font-sans leading-relaxed whitespace-pre-wrap">
          {brief}
        </pre>
      )}
    </section>
  )
}
