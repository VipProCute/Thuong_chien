import type { ReactNode } from 'react'

export type SegmentedProps = {
  label: string
  options: { value: string; label: ReactNode; sub?: ReactNode; disabled?: boolean }[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  'aria-describedby'?: string
}

export function Segmented({ label, options, value, onChange, disabled, 'aria-describedby': describedBy }: SegmentedProps) {
  const enabled = options.filter(option => !option.disabled)
  const selected = enabled.some(option => option.value === value) ? value : enabled[0]?.value
  return <div className="tc-segmented" role="radiogroup" aria-label={label} aria-disabled={disabled || undefined} aria-describedby={describedBy}>
    {options.map(option => <button key={option.value} type="button" className="tc-segmented__btn" role="radio" aria-checked={option.value === value} disabled={disabled || option.disabled} tabIndex={option.value === selected ? 0 : -1}
      onClick={() => onChange(option.value)} onKeyDown={event => {
        const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
        if (!direction || !enabled.length) return
        event.preventDefault()
        const next = enabled[(enabled.findIndex(item => item.value === option.value) + direction + enabled.length) % enabled.length]!
        onChange(next.value)
        const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)')
        buttons?.[enabled.indexOf(next)]?.focus()
      }}>{option.label}{option.sub != null && <span className="tc-segmented__sub">{option.sub}</span>}</button>)}
  </div>
}
