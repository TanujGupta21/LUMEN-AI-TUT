import type { HTMLAttributes } from 'react'
import { cn } from '@/utils/cn'

export type BadgeVariant = 'default' | 'primary' | 'secondary' | 'neutral'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
  dot?: boolean
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-[#EBF4EE] text-[#0F2419] border-[#D3E4D9]',
  primary: 'bg-[#E3F5EC] text-[#0D6E4B] border-[#10855B]/25',
  secondary: 'bg-[#E0F5F3] text-[#0F766E] border-[#0D9488]/25',
  neutral: 'bg-[#F1F6F3] text-[#4B6858] border-[#D3E4D9]',
}

const dotClasses: Record<BadgeVariant, string> = {
  default: 'bg-[#0F2419]',
  primary: 'bg-[#10855B]',
  secondary: 'bg-[#0D9488]',
  neutral: 'bg-[#648271]',
}

export function Badge({
  variant = 'default',
  dot = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight',
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dotClasses[variant])} />}
      {children}
    </span>
  )
}
