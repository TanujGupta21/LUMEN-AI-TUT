import { mountGlass } from '@liquidglassjs/core'
import { useEffect, useRef, type HTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/utils/cn'

export interface LiquidGlassProps extends HTMLAttributes<HTMLDivElement> {
  radius?: number
  depth?: number
  dome?: number
  strength?: number
  edge?: number
  glow?: number
  chroma?: number
  blur?: number
  tint?: number
  spec?: number
  vibrancy?: number
  behind?: string
  mode?: 'auto' | 'svg' | 'webgl' | 'frost'
  /** Enable heavy live-DOM SVG displacement refraction (off by default for 60fps performance). */
  refract?: boolean
  contentClassName?: string
  children: ReactNode
}

export function LiquidGlass({
  radius = 18,
  depth = 16,
  dome = 12,
  strength = 12,
  edge = 0.75,
  glow = 0.16,
  chroma = 0.25,
  blur = 2.5,
  tint = 42,
  spec = 0.85,
  vibrancy = 0.12,
  behind,
  mode = 'auto',
  refract = false,
  className,
  contentClassName,
  style,
  children,
  ...props
}: LiquidGlassProps) {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!refract) return
    const el = rootRef.current
    if (!el) return
    const instance = mountGlass(el, {
      radius,
      depth,
      dome,
      strength,
      edge,
      glow,
      chroma,
      blur,
      tint,
      spec,
      vibrancy,
      behind,
      mode,
    })
    return () => instance.dispose()
  }, [refract, radius, depth, dome, strength, edge, glow, chroma, blur, tint, spec, vibrancy, behind, mode])

  if (!refract) {
    return (
      <div
        ref={rootRef}
        className={cn('lumen-liquid-glass relative overflow-hidden', className, contentClassName)}
        style={{
          borderRadius: `${radius}px`,
          ...style,
        }}
        {...props}
      >
        {children}
      </div>
    )
  }

  return (
    <div ref={rootRef} className={cn('ps-glass', className)} style={style} {...props}>
      <div className={cn('ps-glass__content', contentClassName)}>{children}</div>
    </div>
  )
}
