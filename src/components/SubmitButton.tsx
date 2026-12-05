'use client'

import type {ReactNode} from 'react'
import {useFormStatus} from 'react-dom'

export default function SubmitButton({children}: {children: ReactNode}) {
  const {pending} = useFormStatus()
  return (
    <button
      className="bg-foreground text-background rounded-lg px-4 py-2 font-medium disabled:opacity-50"
      disabled={pending}
      type="submit"
    >
      {pending ? 'Starting…' : children}
    </button>
  )
}
