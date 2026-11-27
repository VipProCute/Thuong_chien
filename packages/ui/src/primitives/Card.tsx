import type { ReactNode } from 'react'

export type CardProps = { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children?: ReactNode; footer?: ReactNode; tone?: 'default' | 'primary' | 'accent' | 'danger'; className?: string; flush?: boolean }

export function Card({ title, subtitle, actions, children, footer, tone = 'default', className, flush }: CardProps) {
  return <section className={['tc-card', tone !== 'default' && `tc-card--${tone}`, className].filter(Boolean).join(' ')}>
    {(title || subtitle || actions) && <header className="tc-card__head"><div>{title && <h2 className="tc-card__title">{title}</h2>}{subtitle && <p className="tc-card__sub">{subtitle}</p>}</div>{actions}</header>}
    <div className={['tc-card__body', flush && 'tc-card__body--flush'].filter(Boolean).join(' ')}>{children}</div>
    {footer && <footer className="tc-card__foot">{footer}</footer>}
  </section>
}
