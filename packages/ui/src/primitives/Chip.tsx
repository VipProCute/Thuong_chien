import { forwardRef, type ComponentPropsWithoutRef } from 'react'

export type ChipProps = ComponentPropsWithoutRef<'button'> & { pressed: boolean }

export const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip({ pressed, className = '', type = 'button', ...props }, ref) {
  return <button {...props} ref={ref} type={type} className={['tc-chip', className].filter(Boolean).join(' ')} aria-pressed={pressed} />
})
