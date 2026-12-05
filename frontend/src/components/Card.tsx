import type { HTMLAttributes, ReactNode } from 'react'
import { LiquidGlass } from '@/components/LiquidGlass'
import { cn } from '@/utils/cn'

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean
  padding?: 'none' | 'sm' | 'md' | 'lg'
}

const paddingClasses = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-8',
}

export function Card({
  hoverable = false,
  padding = 'md',
  className,
  children,
  ...props
}: CardProps) {
  const hasCustomPadding = /\bp-\d|\bp-\[/.test(className ?? '')
  return (
    <LiquidGlass
      radius={18}
      className={cn(
        !hasCustomPadding && paddingClasses[padding],
        hoverable &&
          'transition-all duration-200 hover:-translate-y-0.5 hover:border-[#10855B]/45 hover:shadow-md',
        className,
      )}
      {...props}
    >
      {children}
    </LiquidGlass>
  )
}

export function CardHeader({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <div className={cn('mb-4 flex items-start justify-between gap-4', className)}>{children}</div>
}

export function CardTitle({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <h3 className={cn('font-heading text-lg font-semibold text-[#0F2419]', className)}>
      {children}
    </h3>
  )
}

export function CardDescription({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return <p className={cn('text-sm text-[#4B6858]', className)}>{children}</p>
}
