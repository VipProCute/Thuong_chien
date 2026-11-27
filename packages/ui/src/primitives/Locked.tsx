import { cloneElement, useId, type ReactElement } from 'react'

export type LockedProps = {
  children: ReactElement<{ disabled?: boolean; 'aria-disabled'?: boolean; 'aria-describedby'?: string }>
  feature: string
  stars: number
}

export function Locked({ children, feature, stars }: LockedProps) {
  const id = useId()
  const describedBy = [children.props['aria-describedby'], id].filter(Boolean).join(' ')
  return <span className="tc-locked">
    {cloneElement(children, { disabled: true, 'aria-disabled': true, 'aria-describedby': describedBy })}
    <span className="tc-locked__chip" id={id}><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-lock" /></svg>Cần {feature} {stars}★</span>
  </span>
}
