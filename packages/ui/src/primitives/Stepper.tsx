import { forwardRef, useId, useState, type ComponentPropsWithoutRef } from 'react'

export const formatStepperValue = (n: number) => n.toLocaleString('vi-VN')

// Vietnamese writes "110%" without a space, every other unit with one ("30 ngày").
export const stepperHint = (max: number, unit?: string) => `tối đa ${formatStepperValue(max)}${unit ? (unit === '%' ? unit : ` ${unit}`) : ''}`

export type StepperProps =Omit<ComponentPropsWithoutRef<'input'>, 'value' | 'onChange' | 'min' | 'max' | 'step' | 'size'> & {
  value: number
  onChange: (value: number) => void
  min: number
  max: number
  step?: number
  label: string
  unit?: string
  size?: 'normal' | 'sm'
  changed?: boolean
}

export const Stepper = forwardRef<HTMLInputElement, StepperProps>(function Stepper(
  { value, onChange, min, max, step = 1, label, unit, size = 'normal', changed, disabled, className = '', 'aria-describedby': describedBy, ...props }, ref,
) {
  const capId = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const parsed = draft !== null && /^-?\d+$/.test(draft) ? Number(draft) : value
  const current = Number.isFinite(parsed) ? parsed : value
  const set = (next: number) => {
    const clamped = Math.max(min, Math.min(max, next))
    if (draft !== null) setDraft(String(clamped))
    if (clamped !== value) onChange(clamped)
  }
  return <div>
    <div className={['tc-stepper', size === 'sm' && 'tc-stepper--sm', changed && 'tc-stepper--changed', disabled && 'tc-stepper--disabled', className].filter(Boolean).join(' ')} role="group" aria-label={label} aria-disabled={disabled || undefined} aria-describedby={describedBy}>
      <button type="button" className="tc-stepper__btn" aria-label={`Giảm ${step}`} disabled={disabled || current <= min} onPointerDown={event => { if (event.currentTarget.parentElement?.querySelector('input') === event.currentTarget.ownerDocument.activeElement) event.preventDefault() }} onClick={() => set(current - step)}><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-minus" /></svg></button>
      <input {...props} ref={ref} className="tc-stepper__input" type="text" inputMode="numeric" role="spinbutton" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-describedby={[describedBy, capId].filter(Boolean).join(' ')} disabled={disabled} value={draft ?? formatStepperValue(value)}
        onFocus={event => { setDraft(String(value)); props.onFocus?.(event) }}
        onBlur={event => { set(current); setDraft(null); props.onBlur?.(event) }}
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          props.onKeyDown?.(event)
          if (event.defaultPrevented) return
          if (event.key === 'Escape') { event.preventDefault(); setDraft(String(value)) }
          if (event.key === 'Enter') { event.preventDefault(); set(current) }
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); set(current + (event.key === 'ArrowUp' ? step : -step)) }
        }} />
      <button type="button" className="tc-stepper__btn" aria-label={`Tăng ${step}`} disabled={disabled || current >= max} onPointerDown={event => { if (event.currentTarget.parentElement?.querySelector('input') === event.currentTarget.ownerDocument.activeElement) event.preventDefault() }} onClick={() => set(current + step)}><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-plus" /></svg></button>
      {unit && <span className="tc-stepper__unit">{unit}</span>}
    </div>
    <span className="tc-field__hint" id={capId}>{stepperHint(max, unit)}</span>
  </div>
})
