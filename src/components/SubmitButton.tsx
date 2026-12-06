'use client'

import type {ReactNode} from 'react'
import {useFormStatus} from 'react-dom'

type Props = {children: ReactNode; disabled?: boolean}

export default function SubmitButton({children, disabled}: Props) {
  const {pending} = useFormStatus()
  return (
    <button
      className="bg-foreground text-background rounded-lg px-4 py-2 font-medium disabled:opacity-50"
      disabled={pending || disabled}
      type="submit"
    >
      {pending ? 'Starting…' : children}
    </button>
  )
}
