import { forwardRef, type ComponentPropsWithoutRef } from 'react'

export type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'plain' | 'danger'
  size?: 'normal' | 'sm' | 'icon'
  loading?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'normal', loading = false, disabled, className = '', type = 'button', ...props }, ref,
) {
  return <button {...props} ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
    className={['tc-btn', variant === 'plain' ? 'tc-btn--ghost' : variant !== 'secondary' && `tc-btn--${variant}`, size !== 'normal' && `tc-btn--${size}`, className].filter(Boolean).join(' ')} />
})
