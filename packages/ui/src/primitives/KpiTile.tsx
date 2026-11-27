import type { ReactNode } from 'react'

export type KpiTileProps = {
  label: ReactNode
  value: ReactNode
  delta?: { text: ReactNode; tone: 'good' | 'bad' | 'neutral'; dir: 'up' | 'down' | 'flat' }
  hint?: ReactNode
  tone?: 'default' | 'danger' | 'profit'
}

export function KpiTile({ label, value, delta, hint, tone = 'default' }: KpiTileProps) {
  return <div className={['tc-kpi', tone !== 'default' && `tc-kpi--${tone}`].filter(Boolean).join(' ')}>
    <span className="tc-kpi__label">{label}</span><span className="tc-kpi__value">{value}</span>
    {delta && <span className={`tc-delta tc-delta--${delta.tone} tc-delta--${delta.dir}`}>{delta.text}</span>}
    {hint && <span className="tc-kpi__hint">{hint}</span>}
  </div>
}
