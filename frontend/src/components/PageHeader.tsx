import type { ReactNode } from 'react'
import { BlurText } from '@/components/reactbits'
import { cn } from '@/utils/cn'

export interface PageHeaderProps {
  title: string
  description?: string
  badge?: ReactNode
  actions?: ReactNode
  className?: string
}

export function PageHeader({
  title,
  description,
  badge,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        'mb-8 flex flex-col gap-4 border-b border-[#D3E4D9] pb-6 sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-2xl font-bold tracking-tight text-[#0F2419] sm:text-3xl">
            <BlurText
              text={title}
              animateBy="words"
              delay={40}
              stepDuration={0.25}
              blur={5}
              distance={10}
              trigger="load"
            />
          </h1>
          {badge}
        </div>
        {description && (
          <p className="max-w-2xl text-sm leading-relaxed text-[#4B6858] sm:text-base">
            {description}
          </p>
        )}
      </div>

      {actions && <div className="flex shrink-0 items-center gap-3">{actions}</div>}
    </header>
  )
}
