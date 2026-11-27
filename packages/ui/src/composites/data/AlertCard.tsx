import type { ReactNode } from 'react'

export type AlertCardProps = {
  priority: 1 | 2 | 3
  title: ReactNode
  body: ReactNode
  action: ReactNode
  clusterId: string
  active?: boolean
  onOpen: (clusterId: string) => void
}

export function AlertCard({ priority, title, body, action, clusterId, active, onOpen }: AlertCardProps) {
  return <a className={`tc-alert tc-alert--p${priority}${active ? ' tc-alert--active' : ''}`} href={`#${encodeURIComponent(clusterId)}`} aria-current={active ? 'true' : undefined} onClick={event => { event.preventDefault(); onOpen(clusterId) }}>
    <span className="tc-alert__prio"><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href={`#i-${['alert', 'trend', 'cash'][priority - 1]}`} /></svg>Ưu tiên {priority}</span>
    <span className="tc-alert__title">{title}</span><span className="tc-alert__text">{body}</span>
    <span className="tc-alert__cta">{action}<svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-arrow" /></svg></span>
  </a>
}
