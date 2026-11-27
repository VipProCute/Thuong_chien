import type { ReactNode } from 'react'

export type StatDeltaProps = { value: ReactNode; delta: ReactNode; dir: 'up' | 'down' | 'flat'; tone: 'good' | 'bad' | 'neutral' }
export function StatDelta({ value, delta, dir, tone }: StatDeltaProps) {
  return <><span className="tc-kpi__value">{value}</span><span className={`tc-delta tc-delta--${tone} tc-delta--${dir}`}><span className="tc-sr-only">{dir === 'up' ? 'tăng ' : dir === 'down' ? 'giảm ' : ''}</span>{delta}</span></>
}
