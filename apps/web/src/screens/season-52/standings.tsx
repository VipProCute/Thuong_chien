import type { FinalRankedResult } from '@tc/contracts'
import { Icon, formatVnd } from '@tc/ui'
import './styles.css'

const parts = [
  { key: 'equity', label: 'Vốn chủ', weight: 45, style: 'eq' },
  { key: 'profit', label: 'Lãi lũy kế', weight: 30, style: 'profit' },
  { key: 'marketShare', label: 'Thị phần', weight: 15, style: 'share' },
  { key: 'resilience', label: 'Chống chịu', weight: 10, style: 'res' },
] as const
const v2Parts = [
  { key: 'profitVsPar', label: 'Lợi nhuận so chuẩn', weight: 50, style: 'eq' },
  { key: 'seatShare', label: 'Thị phần trong ghế', weight: 20, style: 'profit' },
  { key: 'capital', label: 'Hiệu quả vốn', weight: 15, style: 'share' },
  { key: 'resilience', label: 'Sức chống chịu', weight: 15, style: 'res' },
] as const
const tierTone = { S: 'phase', A: 'ok', B: 'info', C: 'warn', D: 'soon' } as const
const number = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 })
const signedVnd = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatVnd(Math.abs(n))}`

export default function FinalStandings({ result, playerCompanyId, names, initialEquityVnd, onViewReport }: {
  result: FinalRankedResult; playerCompanyId: string; names: Record<string, string>; initialEquityVnd?: number; onViewReport: (week: number) => void
}) {
  const ranking = [...result.rankings].sort((a, b) => a.rank - b.rank)
  const player = ranking.find(row => row.companyId === playerCompanyId)
  const hasV2 = ranking.some(row => row.v2)
  const mixed = hasV2 && ranking.some(row => !row.v2)
  const headerParts = hasV2 ? v2Parts : parts
  return <>
    <section className="s52-win" aria-label="Kết quả của bạn"><div><div className="s52-win__rank"><strong className="s52-win__num">Hạng {player?.rank ?? '—'}</strong><span className="tc-muted">/ {ranking.length} công ty</span></div><p>Điểm cuối: {player ? number(player.scoreBps / 100) : '—'} / 200{player && player.rank > 1 ? ` · Chênh ${number((ranking[0]!.scoreBps - player.scoreBps) / 100)} điểm so với hạng 1.` : ''}</p>{player?.insolvent && <span className="tc-badge tc-badge--danger"><Icon name="alert" size="sm" />Mất khả năng thanh toán</span>}</div><button className="tc-btn" onClick={() => onViewReport(result.round)}>Xem báo cáo tuần {result.round}</button></section>
    {player && <div className="s52-kpis">
      <div className="tc-kpi"><span className="tc-kpi__label">Vốn chủ cuối trận</span><span className="tc-kpi__value">{formatVnd(player.equityVnd)}</span><span className="tc-kpi__hint">{initialEquityVnd === undefined ? 'Theo báo cáo cuối trận' : `Vốn đầu ${formatVnd(initialEquityVnd)}`}</span></div>
      <div className="tc-kpi tc-kpi--profit"><span className="tc-kpi__label">Lợi nhuận lũy kế</span><span className="tc-kpi__value">{signedVnd(player.cumulativeProfitVnd)}</span><span className="tc-kpi__hint">Theo kết quả cuối trận</span></div>
      <div className="tc-kpi"><span className="tc-kpi__label">Thị phần giá trị</span><span className="tc-kpi__value">{number(player.lastFourWeekShareBps / 100)}%</span><span className="tc-kpi__hint">Trung bình 4 tuần cuối</span></div>
      <div className="tc-kpi"><span className="tc-kpi__label">Chống chịu tài chính</span><span className="tc-kpi__value">{number((player.v2?.componentsBps.resilience ?? player.componentsBps.resilience) / 100)}</span><span className="tc-kpi__hint">Quỹ tiền mặt, trả nợ (thang 200)</span></div>
    </div>}
    <section className={`tc-card${mixed ? ' s52-rank--mixed' : ''}`}><header className="tc-card__head"><div><h3 className="tc-card__title">Bảng xếp hạng cuối trận</h3>{hasV2 && <p className="tc-card__sub">Điểm = 50% lợi nhuận so chuẩn + 20% thị phần trong ghế + 15% hiệu quả vốn + 15% sức chống chịu. Hạng ngành S/A/B/C/D theo lợi nhuận / điểm chuẩn của đúng ghế.</p>}{(!hasV2 || mixed) && <p className="tc-card__sub">Điểm = 45% vốn chủ + 30% lãi lũy kế + 15% thị phần + 10% chống chịu. Mỗi phần tính theo mục tiêu của kịch bản (0–200).</p>}</div></header>
      <div className="s52-rank__head" aria-hidden="true"><span>Hạng</span><span>Công ty</span>{headerParts.map(p => <span key={p.key}>{p.label}<br />{p.weight}%</span>)}<span>Tổng điểm</span></div>
      <ol className="s52-rank" aria-label={`Xếp hạng ${ranking.length} công ty`}>{ranking.map(row => {
        const breakdown = row.v2
          ? v2Parts.map(p => ({ ...p, weighted: row.v2!.weightedPartsBps[p.key], raw: row.v2!.componentsBps[p.key] }))
          : parts.map(p => ({ ...p, weighted: row.weightedPartsBps[p.key], raw: row.componentsBps[p.key] }))
        return <li key={row.companyId} className={`s52-rank__row ${row.companyId === playerCompanyId ? 's52-rank__row--me' : ''} ${row.insolvent ? 's52-rank__row--out' : ''}${row.v2 ? ' s52-rank__row--v2' : ''}`} aria-current={row.companyId === playerCompanyId ? 'true' : undefined}>
          <span className="s52-rank__pos"><span className="tc-sr-only">Hạng </span>{row.rank}</span><span className="s52-rank__name">{names[row.companyId] ?? 'Công ty chưa có tên'} {row.companyId === playerCompanyId && <span className="tc-badge tc-badge--me">Bạn</span>}{row.insolvent && <span className="tc-badge tc-badge--danger"><Icon name="alert" size="sm" />Mất khả năng thanh toán</span>}{row.v2 && <span className="s52-rank__ratio">Lợi nhuận / điểm chuẩn: <strong>{number(row.v2.profitVsParBps / 100)}%</strong></span>}</span>
          <span className="s52-rank__parts">{breakdown.map(p => <span className="s52-rank__part" key={p.key} tabIndex={row.v2 ? 0 : undefined} role={row.v2 ? 'group' : undefined} aria-label={row.v2 ? `${p.label}, đã nhân trọng số ${p.weight}%: ${number(p.weighted / 100)}; điểm thành phần ${number(p.raw / 100)} trên 200` : undefined}><span className="s52-rank__lab" aria-hidden="true">{p.label} {p.weight}%</span><span><span className="tc-sr-only">{p.label}, đã nhân trọng số {p.weight}%: </span>{number(p.weighted / 100)}<small className="s52-rank__raw"><span className="tc-sr-only">Điểm thành phần: </span>{number(p.raw / 100)} / 200</small></span></span>)}</span><span className="s52-rank__total">{row.v2 && <span className={`tc-badge tc-badge--${tierTone[row.v2.tier]} s52-tier`} tabIndex={0} role="img" aria-label={`Hạng ${row.v2.tier}`}>{row.v2.tier}</span>}<span className="tc-sr-only">Tổng </span>{number(row.scoreBps / 100)}</span>
          <span className="s52-rank__bar" tabIndex={0} role="img" aria-label={`Cấu thành điểm: ${breakdown.map(p => `${p.label} ${number(p.weighted / 100)}`).join(', ')}; tổng ${number(row.scoreBps / 100)} trên 200`}>{breakdown.map(p => <span key={p.key} className={`s52-seg s52-seg--${p.style}`} style={{ width: `${Math.max(0, Math.min(100, p.weighted / 200))}%` }}><span className="s52-seg__tooltip">{p.label}: {number(p.weighted / 100)}</span></span>)}</span>
        </li>
      })}</ol>
      <footer className="tc-card__foot">{(mixed ? [v2Parts, parts] : [headerParts]).map((legend, i) => <ul key={i} className="s52-formula" aria-label={`Chú giải thanh cấu thành${mixed ? i === 0 ? ' v2' : ' v1' : ''}`}>{legend.map(p => <li key={p.key}><span className={`s52-key s52-seg--${p.style}`} />{p.label}{p.style === 'res' ? ' (sọc)' : ''}</li>)}</ul>)}<span className="tc-card__sub">Công ty mất khả năng thanh toán luôn xếp cuối. Số lớn là điểm đã nhân trọng số; số nhỏ là điểm thành phần trên thang 0–200.</span></footer>
    </section>
  </>
}
