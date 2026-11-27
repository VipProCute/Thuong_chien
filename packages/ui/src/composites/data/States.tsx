import type { ReactNode } from 'react'
import { Button } from '../../primitives/Button.tsx'

type StateProps = { title: ReactNode; text?: ReactNode }
export function EmptyState({ title, text }: StateProps) {
  return <div className="tc-state tc-state--empty"><span className="tc-state__icon"><svg className="tc-icon tc-icon--lg" aria-hidden="true"><use href="#i-inbox" /></svg></span><h3 className="tc-state__title">{title}</h3>{text && <p className="tc-state__text">{text}</p>}</div>
}
export function LoadingState({ title }: Pick<StateProps, 'title'>) {
  return <div className="tc-state" role="status" aria-busy="true"><div className="tc-spinner" aria-hidden="true" /><h3 className="tc-state__title">{title}</h3><span className="tc-skeleton tc-skeleton--short" /><span className="tc-skeleton tc-skeleton--block" /></div>
}
export function ErrorState({ title, text, onRetry, retryLabel = 'Thử lại' }: StateProps & { onRetry: () => void; retryLabel?: string }) {
  return <div className="tc-state tc-state--error" role="alert"><span className="tc-state__icon"><svg className="tc-icon tc-icon--lg" aria-hidden="true"><use href="#i-alert" /></svg></span><h3 className="tc-state__title">{title}</h3>{text && <p className="tc-state__text">{text}</p>}<Button onClick={onRetry}>{retryLabel}</Button></div>
}
