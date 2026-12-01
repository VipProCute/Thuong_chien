import type { ReactNode } from 'react'
import { formatVnd } from '@tc/ui'
import type { RiskCard } from './types.ts'

export const pct = (bps: number) => `${(bps / 100).toLocaleString('vi-VN')}%`
export const bandName = { thin: 'Mỏng', medium: 'Vừa', thick: 'Dày', none: 'Không', low: 'Thấp', high: 'Cao' }
export const stageName = { prevention: 'giảm xác suất', impact: 'giảm tác động', recovery: 'phục hồi' }
export const needsName = { digital_order_channel: 'Web riêng hoặc cổng đặt hàng DMS ≥1★', d2c_web: 'Web riêng', any: 'Mọi doanh nghiệp', vendor_app: 'Có ít nhất một app nhà cung cấp ≥1★' }
export const sourceName = { CARD: 'Thẻ đối thủ', CYBER: 'Sự cố ngẫu nhiên', HAZARD: 'Thiên tai và hạ tầng', DEMAND: 'Sự kiện thị trường' }
export const sourceIcon = { CARD: 'target', CYBER: 'server', HAZARD: 'wave', DEMAND: 'trend' } as const
const iconPaths = {
  target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4.5" /><path d="M12 12h.01" /></>,
  server: <><rect x="3" y="4" width="18" height="6" rx="1.5" /><rect x="3" y="14" width="18" height="6" rx="1.5" /><path d="M7 7h.01M7 17h.01" /></>,
  wave: <path d="M2 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />,
  trend: <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>,
  shield: <><path d="M12 3l8 3v6c0 4.5-3.3 7.8-8 9-4.7-1.2-8-4.5-8-9V6zM9 12l2 2 4-4" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.5" /></>,
  alert: <path d="M12 3l10 18H2zM12 10v5M12 18v.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
} as const
export function RiskIcon({ name }: { name: keyof typeof iconPaths }) {
  return <svg className="tc-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{iconPaths[name]}</svg>
}
export function money(value: number) {
  if (!Number.isSafeInteger(value)) throw new RangeError('VND must be a safe integer')
  // Claims need two decimals in millions: the shared compact helper rounds 7.68 tr to 7.7 tr.
  if (Math.abs(value) >= 1_000_000 && Math.abs(value) < 1_000_000_000) return `${value < 0 ? '−' : ''}${(Math.abs(value) / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 6 })} tr`
  return formatVnd(value)
}
export function totalVnd(values: number[]) {
  const total = values.reduce((sum, value) => {
    if (!Number.isSafeInteger(value)) throw new RangeError('VND must be a safe integer')
    return sum + BigInt(value)
  }, 0n)
  if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError('VND overflow')
  return Number(total)
}
export function effectText(card: RiskCard) {
  switch (card.id) {
    case 'channel_jam': return `Đơn xử lý qua kênh số −${pct(card.throughputCutBps)} trong ${card.days} ngày`
    case 'web_break': return `Web ngừng nhận đơn ${card.days} ngày`
    case 'malware': return `Công suất admin và xử lý đơn kho −${pct(card.capacityCutBps)} trong ${card.days} ngày`
    case 'data_lock': return `App nhà cung cấp về chế độ thủ công 0★ trong ${card.days} ngày, chính sách tự động tắt`
  }
}
export function Panel({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return <section className="tc-card" aria-label={title}><header className="tc-card__head"><div><h2 className="tc-card__title">{title}</h2>{sub && <p className="tc-card__sub">{sub}</p>}</div></header><div className="tc-card__body tc-stack">{children}</div></section>
}
export function Action({ id, reason, children, onClick, primary = false, pressed }: { id: string; reason?: string; children: ReactNode; onClick: () => void; primary?: boolean; pressed?: boolean }) {
  return <span className="tc-locked"><button id={id} type="button" className={`tc-btn${primary ? ' tc-btn--primary' : ''}`} disabled={!!reason} aria-disabled={!!reason} aria-describedby={reason ? `${id}-reason` : undefined} aria-pressed={pressed} onClick={() => onClick()}>{children}</button>{reason && <span className="tc-locked__chip" id={`${id}-reason`}><RiskIcon name="lock" />{reason}</span>}</span>
}
export function Notice({ title, children, danger = false }: { title: string; children?: ReactNode; danger?: boolean }) {
  return <div className={`tc-notice tc-notice--${danger ? 'danger' : 'info'}`} role={danger ? 'alert' : 'status'}><RiskIcon name={danger ? 'alert' : 'info'} /><div><strong className="tc-notice__title">{title}</strong><div className="tc-notice__text">{children}</div></div></div>
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="tc-state tc-state--inline tc-state--empty" role="status"><h3 className="tc-state__title">{title}</h3>{children && <p className="tc-state__text">{children}</p>}</div>
}
export function Kpi({ label, value, hint }: { label: string; value: ReactNode; hint: string }) {
  return <div className="tc-kpi"><span className="tc-kpi__label">{label}</span><span className="tc-kpi__value">{value}</span><span className="tc-kpi__hint">{hint}</span></div>
}
export function Pips({ band }: { band: 'thin' | 'medium' | 'thick' | 'low' | 'high' }) {
  const count = band === 'thin' || band === 'low' ? 1 : band === 'medium' ? 2 : 3
  return <span><span className="tc-pips" role="img" aria-label={`${bandName[band]}, ${count} trên 3`}>{[1, 2, 3].map(n => <span key={n} className={`tc-pips__p${n <= count ? ' tc-pips__p--on' : ''}`} />)}</span> {bandName[band]}</span>
}
