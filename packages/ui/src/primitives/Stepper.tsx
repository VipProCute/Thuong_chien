import { forwardRef, useId, type ComponentPropsWithoutRef } from 'react'

export type StepperProps = Omit<ComponentPropsWithoutRef<'input'>, 'value' | 'onChange' | 'min' | 'max' | 'step' | 'size'> & {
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
  const set = (next: number) => onChange(Math.max(min, Math.min(max, next)))
  return <div>
    <div className={['tc-stepper', size === 'sm' && 'tc-stepper--sm', changed && 'tc-stepper--changed', disabled && 'tc-stepper--disabled', className].filter(Boolean).join(' ')} role="group" aria-label={label} aria-disabled={disabled || undefined} aria-describedby={describedBy}>
      <button type="button" className="tc-stepper__btn" aria-label={`Giảm ${step}`} disabled={disabled || value <= min} onClick={() => set(value - step)}><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-minus" /></svg></button>
      <input {...props} ref={ref} className="tc-stepper__input" type="text" inputMode="numeric" role="spinbutton" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-describedby={[describedBy, capId].filter(Boolean).join(' ')} disabled={disabled} value={value}
        onChange={event => { if (/^-?\d+$/.test(event.target.value)) set(Number(event.target.value)) }}
        onKeyDown={event => { props.onKeyDown?.(event); if (!event.defaultPrevented && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) { event.preventDefault(); set(value + (event.key === 'ArrowUp' ? step : -step)) } }} />
      <button type="button" className="tc-stepper__btn" aria-label={`Tăng ${step}`} disabled={disabled || value >= max} onClick={() => set(value + step)}><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-plus" /></svg></button>
      {unit && <span className="tc-stepper__unit">{unit}</span>}
    </div>
    <span className="tc-field__hint" id={capId}>tối đa {max.toLocaleString('vi-VN')}{unit}</span>
  </div>
})
