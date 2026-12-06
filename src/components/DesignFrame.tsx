'use client'

import {useEffect, useRef, useState} from 'react'
import {FORM_FACTORS, type FormFactor} from '@/lib/form-factors'

type Props = {
  /** Render at real size instead of a scaled-down preview. */
  actualSize?: boolean
  formFactor: FormFactor
  src: string
  title: string
}

/**
 * Renders untrusted generated HTML in a fully sandboxed iframe (no scripts, opaque origin), scaled
 * so the form factor's whole viewport fits its container.
 */
export default function DesignFrame({
  actualSize,
  formFactor,
  src,
  title,
}: Props) {
  const {height, width} = FORM_FACTORS[formFactor]
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)

  useEffect(() => {
    if (actualSize) return
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / width),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [actualSize, width])

  if (actualSize) {
    return (
      <iframe
        className="mx-auto h-full bg-white"
        sandbox=""
        src={src}
        style={{maxWidth: formFactor === 'mobile' ? width : undefined}}
        title={title}
        width="100%"
      />
    )
  }

  return (
    <div
      className="relative w-full overflow-hidden bg-white"
      ref={ref}
      style={{aspectRatio: `${width} / ${height}`}}
    >
      {scale > 0 && (
        <iframe
          className="absolute top-0 left-0 origin-top-left border-0"
          loading="lazy"
          sandbox=""
          src={src}
          style={{
            height,
            transform: `scale(${scale})`,
            width,
          }}
          title={title}
        />
      )}
    </div>
  )
}
