import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Button } from '../../primitives/Button.tsx'

export type DrawerProps = { open: boolean; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; onClose: () => void }

export function Drawer({ open, title, subtitle, children, footer, onClose }: DrawerProps) {
  const ref = useRef<HTMLElement>(null)
  const titleId = useId()
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    ref.current?.querySelector<HTMLElement>('button')?.focus()
    return () => { if (opener?.isConnected) opener.focus() }
  }, [open])
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') { event.stopPropagation(); onClose(); return }
    if (event.key !== 'Tab') return
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')).filter(item => item.getClientRects().length > 0)
    if (!items.length) { event.preventDefault(); return }
    if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1]?.focus() }
    else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0]?.focus() }
  }
  if (!open) return null
  return <><style>{`.tc-data-drawer, .tc-data-backdrop { top: calc(var(--tc-hud-h) + 56px); } @container tc (max-width: 767px) { .tc-data-drawer { top: auto; } .tc-data-backdrop { top: var(--tc-hud-h); } }`}</style><div className="tc-drawer-backdrop tc-drawer-backdrop--open tc-data-backdrop" style={{ pointerEvents: 'none' }} aria-hidden="true" />
    <aside ref={ref} className="tc-drawer tc-drawer--open tc-data-drawer" role="dialog" aria-modal="false" aria-labelledby={titleId} onKeyDown={onKeyDown}>
      <div className="tc-drawer__grabber" aria-hidden="true" /><header className="tc-drawer__head"><div><h2 className="tc-drawer__title" id={titleId}>{title}</h2>{subtitle && <p className="tc-card__sub">{subtitle}</p>}</div><Button variant="plain" size="icon" aria-label="Đóng" onClick={onClose}><svg className="tc-icon" aria-hidden="true"><use href="#i-close" /></svg></Button></header>
      <div className="tc-drawer__body">{children}</div>{footer && <footer className="tc-drawer__foot">{footer}</footer>}
    </aside></>
}
