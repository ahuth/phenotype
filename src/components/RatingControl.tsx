'use client'

import clsx from 'clsx'
import {useState} from 'react'
import {rateSession} from '@/lib/session/actions'

type Props = {initial?: number; sessionId: string}

/** The user's own verdict. The headline metric when comparing explorations and modes. */
export default function RatingControl({initial, sessionId}: Props) {
  const [rating, setRating] = useState(initial)
  return (
    <div className="flex items-center gap-3">
      <span className="text-muted">Would you build this?</span>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          className={clsx(
            'border-border size-8 rounded-md border tabular-nums',
            rating === n && 'bg-foreground text-background',
          )}
          key={n}
          onClick={() => {
            setRating(n)
            rateSession(sessionId, n)
          }}
          type="button"
        >
          {n}
        </button>
      ))}
      <span className="text-muted text-xs">1 = not at all, 5 = yes, as is</span>
    </div>
  )
}
