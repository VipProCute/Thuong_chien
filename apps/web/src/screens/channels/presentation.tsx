import { Fragment, type ReactNode } from 'react'
import { formatVnd, Icon } from '@tc/ui'

export const pct = (bps: number) => `${(bps / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`
export const count = (value: number) => value.toLocaleString('vi-VN')
export function sumVnd(values: readonly number[]): number {
  const sum = values.reduce((total, value) => {
    if (!Number.isSafeInteger(value)) throw new RangeError('VND must be a safe integer')
    return total + BigInt(value)
  }, 0n)
  if (sum > BigInt(Number.MAX_SAFE_INTEGER) || sum < BigInt(Number.MIN_SAFE_INTEGER)) throw new RangeError('VND total overflows')
  return Number(sum)
}
export const money = (value: number | null | undefined) => value == null ? 'đang đo' : formatVnd(value)
export function Panel({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return <section className="tc-card" aria-label={title}><header className="tc-card__head"><div><h2 className="tc-card__title">{title}</h2>{sub && <p className="tc-card__sub">{sub}</p>}</div></header><div className="tc-card__body tc-stack">{children}</div></section>
}
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="tc-kv tc-kv--sm tc-kv--rows">{rows.map(([label, value]) => <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}</dl>
}
export function Badge({ children, tone = '' }: { children: ReactNode; tone?: string }) {
  return <span className={`tc-badge ${tone && `tc-badge--${tone}`}`}>{children}</span>
}
export function Action({ id, reason, children, onClick, primary = false, switchOn }: { id: string; reason?: string; children: ReactNode; onClick: () => void; primary?: boolean; switchOn?: boolean }) {
  return <span className="tc-channel-action"><button type="button" role={switchOn === undefined ? undefined : 'switch'} aria-checked={switchOn} className={`tc-btn ${primary ? 'tc-btn--primary' : ''} ${switchOn === undefined ? '' : 'tc-channel-switch'}`} disabled={!!reason} aria-disabled={!!reason || undefined} aria-describedby={reason ? `${id}-reason` : undefined} onClick={() => { if (!reason) onClick() }}>{children}</button>{reason && <span id={`${id}-reason`} className="tc-locked__chip"><Icon name="lock" size="sm" />{reason}</span>}</span>
}
export function Notice({ title, children, warn = false }: { title: string; children: ReactNode; warn?: boolean }) {
  return <div className={`tc-channel-notice ${warn ? 'tc-channel-notice--warn' : ''}`} role="status"><Icon name={warn ? 'alert' : 'info'} /><div><strong>{title}</strong><p>{children}</p></div></div>
}
export function Gates({ requirements, stars }: { requirements: Partial<Record<string, number>>; stars: Record<string, number> }) {
  return <div className="tc-gate" role="list" aria-label="Điều kiện công nghệ">{Object.entries(requirements).map(([family, required]) => {
    const current = stars[family] ?? 0
    const ok = current >= required!
    return <span key={family} role="listitem" className={`tc-gate__i tc-gate__i--${ok ? 'ok' : 'miss'}`}>{ok ? '✓' : '×'} {family} {current}★{!ok && ` (cần ${required}★)`}<span className="tc-sr-only">: {ok ? 'đạt' : 'thiếu'}</span></span>
  })}</div>
}
export function gateReason(requirements: Partial<Record<string, number>>, stars: Record<string, number>) {
  return Object.entries(requirements).filter(([family, required]) => (stars[family] ?? 0) < required!).map(([family, required]) => `Cần ${family} ${required}★ (đang ${stars[family] ?? 0}★)`).join(' · ') || undefined
}
export function NumberControl({ label, value, min = 0, max, step = 1, unit, reason, onChange }: { label: string; value: number; min?: number; max: number; step?: number; unit: string; reason?: string; onChange: (value: number) => void }) {
  const set = (next: number) => { if (!reason && Number.isSafeInteger(next) && next >= min && next <= max) onChange(next) }
  const reasonId = `channel-number-${encodeURIComponent(label)}-reason`
  return <div className="tc-channel-number"><div className={`tc-stepper ${reason ? 'tc-stepper--disabled' : ''}`} role="group" aria-label={label} aria-disabled={!!reason || undefined} aria-describedby={reason ? reasonId : undefined}>
    <button type="button" className="tc-stepper__btn" aria-label={`Giảm ${label}`} disabled={!!reason || value <= min} onClick={() => set(Math.max(min, value - step))}>−</button>
    <input className="tc-stepper__input" type="number" inputMode="numeric" aria-label={label} min={min} max={max} step={step} value={value} disabled={!!reason} aria-disabled={!!reason || undefined} aria-describedby={reason ? reasonId : undefined} onChange={event => { if (event.target.value !== '') set(Number(event.target.value)) }} />
    <button type="button" className="tc-stepper__btn" aria-label={`Tăng ${label}`} disabled={!!reason || value >= max} onClick={() => set(Math.min(max, value + step))}>+</button><span className="tc-stepper__unit">{unit}</span>
  </div>{reason && <span className="tc-card__sub" id={reasonId}>{reason}</span>}</div>
}
export function Kpis({ rows }: { rows: [string, string, string][] }) {
  return <div className="tc-grid tc-grid--4 tc-grid--sm">{rows.map(([label, value, hint]) => <div className="tc-kpi" key={label}><span className="tc-kpi__label">{label}</span><span className="tc-kpi__value">{value}</span><span className="tc-kpi__hint">{hint}</span></div>)}</div>
}
export function DataTable({ caption, headers, rows, footer }: { caption: string; headers: string[]; rows: ReactNode[][]; footer?: ReactNode[] }) {
  return <div className="tc-table-wrap"><table className="tc-table tc-table--stack"><caption className="tc-sr-only">{caption}</caption><thead><tr>{headers.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((value, j) => <td key={j} data-label={j ? headers[j] : undefined}>{value}</td>)}</tr>)}</tbody>{footer && <tfoot className="tc-table__foot"><tr>{footer.map((value, j) => j ? <td key={j} data-label={headers[j]}>{value}</td> : <th key={j} scope="row">{value}</th>)}</tr></tfoot>}</table></div>
}
