'use client'

import {useEffect, useRef, useState} from 'react'
import {FORM_FACTORS, type FormFactor} from '@/lib/form-factors'
import type {Crop} from '@/lib/session/types'

type Props = {
  /** Render at real size instead of a scaled-down preview. */
  actualSize?: boolean
  /** Zoom in on this region of the first screen. */
  crop?: Crop
  formFactor: FormFactor
  src: string
  title: string
}

/**
 * Renders untrusted generated HTML in a fully sandboxed iframe (no scripts, opaque origin), scaled
 * so the form factor's whole viewport fits its container (or, with a crop, a zoomed-in part of it).
 */
export default function DesignFrame({
  actualSize,
  crop,
  formFactor,
  src,
  title,
}: Props) {
  const {closeUpZoom, height, width} = FORM_FACTORS[formFactor]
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

  // A close-up shows a window 1/zoom of the screen's size, centered on the crop but kept inside it.
  const zoom = crop ? closeUpZoom : 1
  const clamp = (center: number, size: number) =>
    Math.min(Math.max(center * size - size / zoom / 2, 0), size - size / zoom)
  const left = crop ? clamp(crop.x, width) : 0
  const top = crop ? clamp(crop.y, height) : 0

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
            transform: `scale(${scale * zoom}) translate(${-left}px, ${-top}px)`,
            width,
          }}
          title={title}
        />
      )}
    </div>
  )
}
