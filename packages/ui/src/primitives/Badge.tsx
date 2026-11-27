import type { ComponentPropsWithoutRef } from 'react'

export type BadgeProps = ComponentPropsWithoutRef<'span'> & {
  tone?: 'ok' | 'warn' | 'danger' | 'info' | 'primary' | 'soon' | 'me' | 'a' | 'b' | 'c' | 'phase'
}

export function Badge({ tone, className = '', ...props }: BadgeProps) {
  return <span {...props} className={['tc-badge', tone && `tc-badge--${tone}`, className].filter(Boolean).join(' ')} />
}
