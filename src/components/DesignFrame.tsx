'use client'

import {useEffect, useRef, useState} from 'react'

const VIEWPORT_WIDTH = 1440
const VIEWPORT_HEIGHT = 900

type Props = {
  /** Render at real size, filling the container, instead of a scaled-down 1440×900 preview. */
  actualSize?: boolean
  src?: string
  srcDoc?: string
  title: string
}

/**
 * Renders untrusted generated HTML in a fully sandboxed iframe (no scripts, opaque origin), scaled
 * down so a 1440px-wide desktop design fits its container.
 */
export default function DesignFrame({actualSize, src, srcDoc, title}: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)

  useEffect(() => {
    if (actualSize) return
    const el = ref.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) =>
      setScale(entry.contentRect.width / VIEWPORT_WIDTH),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [actualSize])

  if (actualSize) {
    return (
      <iframe
        className="size-full bg-white"
        sandbox=""
        src={src}
        srcDoc={srcDoc}
        title={title}
      />
    )
  }

  return (
    <div
      className="relative w-full overflow-hidden bg-white"
      ref={ref}
      style={{aspectRatio: `${VIEWPORT_WIDTH} / ${VIEWPORT_HEIGHT}`}}
    >
      {scale > 0 && (
        <iframe
          className="absolute top-0 left-0 origin-top-left border-0"
          loading="lazy"
          sandbox=""
          src={src}
          srcDoc={srcDoc}
          style={{
            height: VIEWPORT_HEIGHT,
            transform: `scale(${scale})`,
            width: VIEWPORT_WIDTH,
          }}
          title={title}
        />
      )}
    </div>
  )
}
