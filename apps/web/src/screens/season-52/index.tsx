import { Fragment, useEffect, useId, useRef } from 'react'
import type { FinalRankedResult, MarketNews, RankedCompany, ResearchHistoryRow, Season, SectorOwnerView, SectorSwitchQuote, SwitchSectorCommand } from '@tc/contracts'
import { formatVnd } from '@tc/ui'
import './styles.css'

type LoadState = 'ready' | 'loading' | 'error'
export type SeasonEvent = { news: MarketNews; fromWeek: number; toWeek: number }
export type QuarterlyProfit = { quarter: string; profitVnd: ResearchHistoryRow['profitVnd']; medianVnd?: ResearchHistoryRow['profitVnd']; note?: string }
export type KeyMoment = { week: number; title: string; text: string; tone: 'good' | 'bad' | 'info' }
export type SectorImpact = { label: string; text: string; icon?: 'box' | 'truck' | 'cash' | 'store' | 'users' | 'chart' | 'trend'; status?: string; tone?: 'ok' | 'warn' | 'info' }
// Presentation/forecast fields are local until the owner DTO includes them; never infer a forecast from client economics.
export type SectorEstimate = { netGainVnd: ResearchHistoryRow['profitVnd']; lines: { label: string; valueVnd: ResearchHistoryRow['profitVnd'] }[]; note: string }
export type Season52Props = {
  week: number; weeksTotal: 12 | 26 | 52; startWeekOfYear: number; seasons: Season[]; events: SeasonEvent[]
  summary: {
    state: LoadState | 'unfinished'; result: FinalRankedResult | null; playerCompanyId: RankedCompany['companyId']; names: Record<string, string>
    quarterlyProfit: QuarterlyProfit[]; moments: KeyMoment[]; initialEquityVnd?: RankedCompany['equityVnd']; error?: string
  }
  sector: {
    state: LoadState; view: SectorOwnerView | null; names: Record<string, string>; selectedCategoryId: SwitchSectorCommand['targetCategoryId'] | null
    dialogOpen: boolean; lockedReason?: string; error?: string; paybackWeeks?: number; impacts: SectorImpact[]; draft?: SwitchSectorCommand | null
    cashVnd?: SectorSwitchQuote['twoWeekCashRequiredVnd']; stayProfitVnd?: ResearchHistoryRow['profitVnd']; estimate?: SectorEstimate
    descriptions?: Record<string, string>; unavailableReasons?: Record<string, string>
  }
  onRetrySummary: () => void; onViewCalendar: () => void; onViewReport: (week: number) => void; onNewMatch: () => void
  onSelectSector: (categoryId: SwitchSectorCommand['targetCategoryId']) => void; onOpenSwitch: () => void; onCloseSwitch: () => void
  onRetrySwitch: () => void; onConfirmSwitch: (command: SwitchSectorCommand) => void; onUndoSwitch: () => void; onViewSwitchDetails: () => void
  onStaySector: () => void; onOpenDms: () => void; onOpenErp: () => void
}
const parts = [
  { key: 'equity', label: 'Vốn chủ', weight: 45, style: 'eq' },
  { key: 'profit', label: 'Lãi lũy kế', weight: 30, style: 'profit' },
  { key: 'marketShare', label: 'Thị phần', weight: 15, style: 'share' },
  { key: 'resilience', label: 'Chống chịu', weight: 10, style: 'res' },
] as const
const blockers: Record<SectorSwitchQuote['blockers'][number], string> = {
  PROJECT_IN_PROGRESS: 'Đang có dự án chuyển ngành.', COOLDOWN: 'Chưa hết thời gian chờ 14 ngày giữa hai lần chuyển ngành.', INSUFFICIENT_CASH: 'Không đủ tiền mặt cho hai tuần.',
}
const number = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 1 })
const signedVnd = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatVnd(Math.abs(n))}`
const clampPct = (n: number) => Math.max(0, Math.min(100, n))
const kindName = (quote: SectorSwitchQuote) => quote.kind === 'NEAR' ? 'Chuyển gần' : 'Chuyển xa'
const icons = {
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  alert: <><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" /></>,
  box: <><path d="M3 8l9-5 9 5v8l-9 5-9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></>,
  truck: <><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>,
  cash: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /></>,
  store: <><path d="M4 9l1.5-5h13L20 9M5 12v8h14v-8" /><path d="M4 9a3 3 0 006 0 3 3 0 006 0 3 3 0 004 0" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0113 0M16 5a3.5 3.5 0 010 7M18 20a6.5 6.5 0 00-3-5.5" /></>,
  chart: <path d="M4 20V4M4 20h16M8 16l4-5 3 3 5-7" />,
  trend: <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.5" /></>,
  swap: <path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  undo: <><path d="M9 7L4 12l5 5" /><path d="M4 12h10a6 6 0 010 8h-3" /></>,
}
function Icon({ name }: { name: keyof typeof icons }) { return <svg viewBox="0 0 24 24" className="tc-icon tc-icon--sm" aria-hidden="true">{icons[name]}</svg> }
function Loading({ text }: { text: string }) {
  return <div className="s52-skel-row" role="status"><span><span className="tc-spinner" aria-hidden="true" /> {text}</span><div className="tc-skeleton tc-skeleton--block" aria-hidden="true" /><div className="tc-skeleton" aria-hidden="true" /><div className="tc-skeleton tc-skeleton--short" aria-hidden="true" /></div>
}
function niceStep(range: number) {
  const raw = Math.max(range, 1) / 4, mag = 10 ** Math.floor(Math.log10(raw))
  return mag * ([1, 2, 2.5, 5, 10].find(m => m * mag >= raw) ?? 10)
}
function ProfitChart({ rows, ranges, id }: { rows: QuarterlyProfit[]; ranges: { start: number; end: number }[]; id: string }) {
  const values = rows.flatMap(row => row.medianVnd === undefined ? [row.profitVnd] : [row.profitVnd, row.medianVnd])
  const hi = Math.max(0, ...values), lo = Math.min(0, ...values)
  const step = hi === lo ? 1_000_000 : niceStep(hi - lo)
  const top = Math.ceil(hi / step) * step, bottom = Math.floor(lo / step) * step
  const ticks: number[] = []
  for (let v = bottom; v <= top + step / 2 && ticks.length < 9; v += step) ticks.push(Math.round(v))
  const y = (value: number) => 32 + (top - value) / (top - bottom || 1) * 154
  const big = Math.max(Math.abs(hi), Math.abs(lo)) >= 1e9
  const tickLabel = (v: number) => big ? formatVnd(Math.max(-Number.MAX_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, v))) : number(v / 1e6).replace('-', '−')
  const slot = 308 / rows.length
  return <svg className="s52-chart" viewBox="0 0 360 236" role="img" aria-labelledby={`${id}-title ${id}-desc`}>
    <title id={`${id}-title`}>Lợi nhuận theo quý</title><desc id={`${id}-desc`}>Cột là lợi nhuận của bạn; hình thoi là trung vị đối thủ. Số âm nằm dưới đường 0 và có sọc. Số liệu đầy đủ trong bảng bên cạnh.</desc>
    <defs><pattern id={`${id}-negative`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="var(--tc-danger-soft)" /><path d="M0 0v6" stroke="var(--tc-danger)" strokeWidth="2" /></pattern></defs>
    {!big && <text className="s52-chart__muted" x="6" y="12">triệu đồng</text>}
    {ticks.map(value => <g key={value}><line className={value === 0 ? 's52-chart__axis' : 's52-chart__grid'} x1="44" x2="352" y1={y(value)} y2={y(value)} /><text className="s52-chart__muted" x="40" y={y(value) + 4} textAnchor="end">{tickLabel(value)}</text></g>)}
    {rows.map((row, i) => {
      const x = 44 + slot * (i + .5), end = y(row.profitVnd), zero = y(0), median = row.medianVnd === undefined ? null : y(row.medianVnd)
      const tooltipX = Math.max(46, Math.min(206, x - 72))
      return <g key={row.quarter} className="s52-chart-hit" tabIndex={0} aria-label={`${row.quarter}: bạn ${signedVnd(row.profitVnd)}, trung vị đối thủ ${row.medianVnd === undefined ? 'chưa có' : signedVnd(row.medianVnd)}`}>
        <rect x={x - 36} y="20" width="72" height="186" fill="transparent" />
        <rect className={row.profitVnd < 0 ? 's52-bar-neg' : 's52-bar-pos'} x={x - 22} y={Math.min(end, zero)} width="44" height={Math.abs(end - zero)} rx="3" style={row.profitVnd < 0 ? { fill: `url(#${id}-negative)` } : undefined} />
        {median !== null && <path className="s52-bar-best" d={`M${x + 30} ${median - 6}l6 6-6 6-6-6z`} stroke="var(--tc-surface)" strokeWidth="1.5" />}
        <text className="s52-chart__val" x={x} y={row.profitVnd < 0 ? end + 16 : end - 6} textAnchor="middle">{signedVnd(row.profitVnd)}</text>
        <text x={x} y="212" textAnchor="middle">{row.quarter}</text><text className="s52-chart__muted" x={x} y="228" textAnchor="middle">{ranges[i] ? `T${ranges[i]!.start}–${ranges[i]!.end}` : ''}</text>
        <g className="s52-chart-tooltip" aria-hidden="true" pointerEvents="none"><rect x={tooltipX} y="2" width="148" height="46" rx="4" fill="var(--tc-surface)" stroke="var(--tc-border-control)" /><text x={tooltipX + 6} y="20">Bạn: {signedVnd(row.profitVnd)}</text><text x={tooltipX + 6} y="38">◆ {row.medianVnd === undefined ? 'Chưa có trung vị' : signedVnd(row.medianVnd)}</text></g>
      </g>
    })}
  </svg>
}

export default function Season52(props: Season52Props) {
  const { week, weeksTotal, seasons, events, summary, sector } = props
  const id = useId(), dialog = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null)
  const titleId = `${id}-dialog-title`, reasonsId = `${id}-reasons`, confirmHintId = `${id}-confirm-hint`
  useEffect(() => {
    if (!sector.dialogOpen) return
    dialog.current?.focus()
    return () => { opener.current?.focus() }
  }, [sector.dialogOpen])
  const close = () => { props.onCloseSwitch(); opener.current?.focus() }
  const quote = sector.view?.quotes.find(item => item.toCategoryId === sector.selectedCategoryId)
  const unavailable = sector.selectedCategoryId ? sector.unavailableReasons?.[sector.selectedCategoryId] : undefined
  const reasons = [...(quote?.blockers.map(item => blockers[item]) ?? []), ...(sector.lockedReason ? [sector.lockedReason] : []), ...(unavailable ? [unavailable] : [])]
  const downtime = quote && sector.view ? Math.ceil((quote.readyDay - sector.view.day) / 7) : 0
  const weeksLeft = Math.max(0, weeksTotal - week), sellingWeeks = Math.max(0, weeksLeft - downtime)
  const late = sector.paybackWeeks !== undefined && weeksLeft <= downtime + sector.paybackWeeks
  const quarters = Array.from({ length: 4 }, (_, i) => ({ start: Math.floor(i * weeksTotal / 4) + 1, end: Math.floor((i + 1) * weeksTotal / 4) }))
  const currentQuarter = quarters.findIndex(q => week >= q.start && week <= q.end)
  const seasonAt = (season: Season, matchWeek: number) => {
    const calendarWeek = (props.startWeekOfYear + matchWeek - 2) % 52 + 1
    return season.fromWeek <= season.toWeek ? calendarWeek >= season.fromWeek && calendarWeek <= season.toWeek : calendarWeek >= season.fromWeek || calendarWeek <= season.toWeek
  }
  const calendarItems = [
    ...seasons.flatMap(season => {
      const spans: SeasonEvent[] = []
      for (let w = 1; w <= weeksTotal; w++) {
        if (!seasonAt(season, w)) continue
        const previous = spans.at(-1)
        if (previous?.toWeek === w - 1) previous.toWeek = w
        else spans.push({ fromWeek: w, toWeek: w, news: { kind: 'SEASON', id: season.id, name: season.name, text: 'Mùa vụ theo kịch bản.', regionIds: season.scope.regionIds ?? [], categoryIds: season.scope.categoryIds ?? [], weeksLeft: 0 } })
      }
      return spans
    }), ...events,
  ].sort((a, b) => a.fromWeek - b.fromWeek || a.toWeek - b.toWeek)
  const upcoming = calendarItems.filter(item => item.toWeek >= week && item.fromWeek <= weeksTotal).slice(0, 3)
  const ranking = [...(summary.result?.rankings ?? [])].sort((a, b) => Number(a.insolvent) - Number(b.insolvent) || a.rank - b.rank)
  const playerIndex = ranking.findIndex(row => row.companyId === summary.playerCompanyId), player = ranking[playerIndex]
  const project = sector.view?.sector.activeProject
  const cash = sector.cashVnd, cashAfter = cash !== undefined && quote ? cash - quote.twoWeekCashRequiredVnd : undefined
  const confirmHint = sector.state === 'loading' ? 'Đang tính ước tính; chưa thể xác nhận.' : sector.state === 'error' ? 'Dự toán lỗi; thử lại trước khi xác nhận.' : !quote ? 'Chọn một ngành để xem ước tính.' : 'Chỉ là bản nháp: hủy được đến khi bấm Sẵn sàng. Sau khi chốt, phí tính một lần.'
  const costs = quote ? [
    ['Phí khảo sát, đào tạo, tái bố trí', quote.switchFeeVnd, 'Tính một lần khi chốt tuần, không hoàn lại'],
    ['Cải tạo, tái bố trí', quote.refitVnd, ''], ['Kho và bảo quản', quote.storageVnd, ''],
    ['Tồn mở bán ngành mới', quote.openingStockVnd, 'Vốn lưu động, thu hồi khi bán'],
    ['Vận hành hai tuần', quote.twoWeekOperatingVnd, ''], ['Tiền cần trong 2 tuần', quote.twoWeekCashRequiredVnd, ''],
  ] as const : []
  const name = (categoryId: string) => sector.names[categoryId] ?? 'Ngành chưa có tên'
  const canConfirm = sector.state === 'ready' && !!quote && reasons.length === 0
  return <div className="tc-viewport"><div className="tc-app">
    <header className="tc-hud s52-hud" aria-label="Tiến độ mùa giải"><strong>Thương Chiến Online</strong><span className="tc-hud__week-label">Tuần {week}/{weeksTotal}</span><span className="tc-badge tc-badge--phase">{summary.state === 'ready' && summary.result ? 'Kết thúc' : 'Mùa giải'}</span><span className="s52-hud-q">Quý {currentQuarter + 1} · tuần {currentQuarter < 0 ? '—' : week - quarters[currentQuarter]!.start + 1}/{currentQuarter < 0 ? '—' : quarters[currentQuarter]!.end - quarters[currentQuarter]!.start + 1}</span></header>
    <div className="tc-subbar"><h1 className="tc-subbar__title">Lịch mùa vụ {weeksTotal} tuần</h1><span className="tc-subbar__hint">Mùa vụ và sự kiện là dữ liệu của kịch bản.</span></div>
    <main className="tc-main"><div className="tc-page season52">
      <section className="s52-weekbar" aria-label="Tiến độ trận"><h2 className="tc-sr-only">Lộ trình mùa giải</h2>
        <ol className="s52-qline" aria-label={`Tiến độ 4 quý, hiện ở tuần ${week} trên ${weeksTotal}`}>{quarters.map((q, i) => {
          const length = q.end - q.start + 1, elapsed = Math.max(0, Math.min(length, week - q.start + 1))
          return <li className="s52-qline__seg" key={q.start} aria-current={i === currentQuarter ? 'step' : undefined}><span><span>Q{i + 1}</span><span className="s52-qline__wk">{elapsed}/{length}</span></span><span className="s52-qline__track"><span className="s52-qline__fill" style={{ width: `${elapsed / length * 100}%` }} /></span></li>
        })}</ol>
        {weeksTotal === 52 && <ol className="s52-phases" aria-label="Giai đoạn của trận">{[['Khởi đầu', 1, 10], ['Mở rộng', 11, 25], ['Tối ưu', 26, 45], ['Về đích', 46, 52]].map(([label, start, end]) => <li key={label} className="tc-chip" aria-current={week >= Number(start) && week <= Number(end) ? 'step' : undefined}>{label} · T{start}–{end}</li>)}</ol>}
      </section>
      <div className="s52-quarters">{quarters.map((q, i) => <article className={`s52-q ${i === currentQuarter ? 's52-q--now' : ''}`} key={q.start} aria-label={`Quý ${i + 1}`}>
        <header className="s52-q__head"><h3 className="s52-q__title">Quý {i + 1} {i === currentQuarter && <span className="tc-badge tc-badge--primary">Hiện tại</span>}</h3><span className="s52-q__range">Tuần {q.start}–{q.end}</span></header>
        <ol className="s52-weeks" aria-label={`Quý ${i + 1}, tuần ${q.start} đến ${q.end}`}>{Array.from({ length: q.end - q.start + 1 }, (_, n) => {
          const w = q.start + n, active = calendarItems.filter(event => w >= event.fromWeek && w <= event.toWeek)
          return <li key={w} aria-current={w === week ? 'step' : undefined} aria-label={`Tuần ${w}, ${w === week ? 'hiện tại' : w < week ? 'đã qua' : 'sắp tới'}${active.length ? `, ${active.map(e => e.news.name).join(', ')}` : ''}`} className={`s52-wk ${w < week ? 's52-wk--done' : ''} ${w === week ? 's52-wk--now' : ''} ${active.length ? 's52-wk--ev' : ''} ${w === weeksTotal ? 's52-wk--end' : ''}`}><span aria-hidden="true">{w}</span></li>
        })}</ol>
        <ul className="s52-events">{calendarItems.filter(e => e.fromWeek <= q.end && e.toWeek >= q.start).map(e => <li key={`${e.news.kind}-${e.news.id}-${e.fromWeek}`}><span className="tc-badge tc-badge--warn">T{e.fromWeek}{e.toWeek !== e.fromWeek ? `–${e.toWeek}` : ''}</span><span><b>{e.news.name}</b> · {e.news.text}</span></li>)}{!calendarItems.some(e => e.fromWeek <= q.end && e.toWeek >= q.start) && <li className="s52-events__empty">Chưa có mùa hoặc sự kiện</li>}</ul>
      </article>)}</div>
      <ul className="s52-wk-legend" aria-label="Chú giải">{[['done', 'Đã qua'], ['now', 'Tuần này'], ['', 'Sắp tới'], ['ev', 'Có sự kiện (thanh vàng)'], ['end', 'Tuần cuối']].map(([state, label]) => <li key={label}><span className={`s52-wk ${state ? `s52-wk--${state}` : ''}`} aria-hidden="true">{state === 'end' ? weeksTotal : state === 'now' ? week : '1'}</span>{label}</li>)}</ul>
      <section className="tc-card"><header className="tc-card__head"><h2 className="tc-card__title">Sắp tới</h2><span className="tc-card__sub">Tối đa 3 mục</span></header><div className="tc-card__body">{upcoming.length ? <ul className="s52-next">{upcoming.map(e => <li key={`${e.news.kind}-${e.news.id}-${e.fromWeek}`}><span className={`tc-badge tc-badge--${e.fromWeek <= week ? 'warn' : 'info'}`}><Icon name={e.fromWeek <= week ? 'alert' : 'clock'} />{e.fromWeek <= week ? 'Đang diễn ra' : 'Báo trước'}</span><span><b>{e.news.name}</b><br /><span className="tc-muted">Tuần {e.fromWeek}–{e.toWeek} · {e.news.text}</span></span><span className="tc-badge">{e.fromWeek <= week ? `Còn ${e.toWeek - week + 1} tuần` : `Sau ${e.fromWeek - week} tuần`}</span></li>)}</ul> : <p className="tc-muted">Chưa có sự kiện được công bố.</p>}</div></section>

      <section className="s52-summary" aria-label="Tổng kết trận đấu"><div className="tc-page__head"><div><h2 className="tc-page__title">Tổng kết {weeksTotal} tuần</h2><p className="tc-page__sub">Kết quả đã chốt không đổi khi tải lại.</p></div>{summary.state === 'ready' && ranking.length > 0 && <span className="tc-badge tc-badge--ok"><Icon name="lock" />Đã chốt</span>}</div>
        {summary.state === 'loading' ? <div className="tc-card tc-card__body"><Loading text="Đang tính kết quả…" /></div> : summary.state === 'error' ? <div className="tc-card tc-state tc-state--error" role="alert"><span className="tc-state__icon"><Icon name="alert" /></span><h3 className="tc-state__title">Không tải được bảng tổng kết</h3><p className="tc-state__text">{summary.error ?? 'Kết quả trận vẫn được lưu trên máy chủ. Thử tải lại.'}</p><button className="tc-btn tc-btn--primary" onClick={props.onRetrySummary}>Thử lại tổng kết</button></div> : summary.state === 'unfinished' ? <div className="tc-card tc-state"><span className="tc-state__icon"><Icon name="clock" /></span><h3 className="tc-state__title">Trận đấu chưa kết thúc.</h3><p className="tc-state__text">Trận đang ở tuần {week}/{weeksTotal}. Tổng kết hiện sau khi tuần {weeksTotal} kết thúc.</p><button className="tc-btn" onClick={props.onViewCalendar}>Xem lịch mùa giải</button></div> : !ranking.length ? <div className="tc-card tc-state tc-state--empty"><h3 className="tc-state__title">Chưa có bảng xếp hạng.</h3><p className="tc-state__text">Chưa có kết quả đã chốt để hiển thị.</p></div> : <>
          <section className="s52-win" aria-label="Kết quả của bạn"><div><div className="s52-win__rank"><strong className="s52-win__num">Hạng {player ? playerIndex + 1 : '—'}</strong><span className="tc-muted">/ {ranking.length} công ty</span></div><p>Điểm cuối: {player ? number(player.scoreBps / 100) : '—'} / 200{player && playerIndex > 0 ? ` · Chênh ${number((ranking[0]!.scoreBps - player.scoreBps) / 100)} điểm so với hạng 1.` : ''}</p>{player?.insolvent && <span className="tc-badge tc-badge--danger"><Icon name="alert" />Mất khả năng thanh toán</span>}</div><button className="tc-btn" onClick={() => props.onViewReport(summary.result!.round)}>Xem báo cáo tuần {summary.result!.round}</button></section>
          {player && <div className="s52-kpis">
            <div className="tc-kpi"><span className="tc-kpi__label">Vốn chủ cuối trận</span><span className="tc-kpi__value">{formatVnd(player.equityVnd)}</span><span className="tc-kpi__hint">{summary.initialEquityVnd === undefined ? 'Theo báo cáo cuối trận' : `Vốn đầu ${formatVnd(summary.initialEquityVnd)}`}</span></div>
            <div className="tc-kpi tc-kpi--profit"><span className="tc-kpi__label">Lợi nhuận lũy kế</span><span className="tc-kpi__value">{signedVnd(player.cumulativeProfitVnd)}</span><span className="tc-kpi__hint">Cộng các quý</span></div>
            <div className="tc-kpi"><span className="tc-kpi__label">Thị phần giá trị</span><span className="tc-kpi__value">{number(player.lastFourWeekShareBps / 100)}%</span><span className="tc-kpi__hint">Trung bình 4 tuần cuối</span></div>
            <div className="tc-kpi"><span className="tc-kpi__label">Chống chịu tài chính</span><span className="tc-kpi__value">{number(player.componentsBps.resilience / 100)}</span><span className="tc-kpi__hint">Quỹ tiền mặt, trả nợ (thang 200)</span></div>
          </div>}
          <section className="tc-card"><header className="tc-card__head"><div><h3 className="tc-card__title">Bảng xếp hạng cuối trận</h3><p className="tc-card__sub">Điểm = 45% vốn chủ + 30% lãi lũy kế + 15% thị phần + 10% chống chịu. Mỗi phần tính theo mục tiêu của kịch bản (0–200).</p></div></header>
            <div className="s52-rank__head" aria-hidden="true"><span>Hạng</span><span>Công ty</span>{parts.map(p => <span key={p.key}>{p.label}<br />{p.weight}%</span>)}<span>Tổng điểm</span></div>
            <ol className="s52-rank" aria-label={`Xếp hạng ${ranking.length} công ty`}>{ranking.map((row, i) => <li key={row.companyId} className={`s52-rank__row ${row.companyId === summary.playerCompanyId ? 's52-rank__row--me' : ''} ${row.insolvent ? 's52-rank__row--out' : ''}`} aria-current={row.companyId === summary.playerCompanyId ? 'true' : undefined}>
              <span className="s52-rank__pos"><span className="tc-sr-only">Hạng </span>{i + 1}</span><span className="s52-rank__name">{summary.names[row.companyId] ?? 'Công ty chưa có tên'} {row.companyId === summary.playerCompanyId && <span className="tc-badge tc-badge--me">Bạn</span>}{row.insolvent && <span className="tc-badge tc-badge--danger"><Icon name="alert" />Mất khả năng thanh toán</span>}</span>
              <span className="s52-rank__parts">{parts.map(p => <span className="s52-rank__part" key={p.key}><span className="s52-rank__lab" aria-hidden="true">{p.label} {p.weight}%</span><span className="tc-sr-only">{p.label}: </span>{number(row.weightedPartsBps[p.key] / 100)}</span>)}</span><span className="s52-rank__total"><span className="tc-sr-only">Tổng </span>{number(row.scoreBps / 100)}</span>
              <span className="s52-rank__bar" tabIndex={0} role="img" aria-label={`Cấu thành điểm: ${parts.map(p => `${p.label} ${number(row.weightedPartsBps[p.key] / 100)}`).join(', ')}; tổng ${number(row.scoreBps / 100)} trên 200`}>{parts.map(p => <span key={p.key} className={`s52-seg s52-seg--${p.style}`} style={{ width: `${clampPct(row.weightedPartsBps[p.key] / 200)}%` }}><span className="s52-seg__tooltip">{p.label}: {number(row.weightedPartsBps[p.key] / 100)}</span></span>)}</span>
            </li>)}</ol>
            <footer className="tc-card__foot"><ul className="s52-formula" aria-label="Chú giải thanh cấu thành">{parts.map(p => <li key={p.key}><span className={`s52-key s52-seg--${p.style}`} />{p.label}{p.style === 'res' ? ' (sọc)' : ''}</li>)}</ul><span className="tc-card__sub">Công ty mất khả năng thanh toán luôn xếp cuối. Các số trong hàng là phần điểm đã nhân trọng số.</span></footer>
          </section>
          <section className="tc-card"><header className="tc-card__head"><h3 className="tc-card__title">Lợi nhuận theo quý</h3><span className="tc-card__sub">Cột = bạn · ◆ = trung vị đối thủ</span></header>{summary.quarterlyProfit.length ? <div className="tc-card__body s52-chartwrap"><ProfitChart rows={summary.quarterlyProfit} ranges={quarters} id={`${id}-profit`} /><div className="tc-table-wrap"><table className="tc-table"><caption className="tc-sr-only">Lợi nhuận theo quý, bạn và trung vị đối thủ</caption><thead><tr><th scope="col">Quý</th><th scope="col" className="tc-num">Bạn</th><th scope="col" className="tc-num">Đối thủ (trung vị)</th><th scope="col" className="tc-hide-phone">Ghi chú</th></tr></thead><tbody>{summary.quarterlyProfit.map((q, i) => <tr key={q.quarter}><th scope="row">{q.quarter} <span className="tc-table__meta">{quarters[i] ? `T${quarters[i]!.start}–${quarters[i]!.end}` : ''}</span></th><td className="tc-num tc-nowrap">{signedVnd(q.profitVnd)}</td><td className="tc-num tc-nowrap">{q.medianVnd === undefined ? '—' : signedVnd(q.medianVnd)}</td><td className="tc-hide-phone">{q.note ?? '—'}</td></tr>)}</tbody></table></div></div> : <p className="tc-card__body tc-muted">Chưa có dữ liệu lợi nhuận.</p>}</section>
          <section className="tc-card"><header className="tc-card__head"><h3 className="tc-card__title">Khoảnh khắc then chốt</h3><span className="tc-card__sub">Tối đa 6 sự kiện ảnh hưởng nhiều nhất đến điểm</span></header><div className="tc-card__body">{summary.moments.length ? <ol className="s52-moments">{summary.moments.slice(0, 6).map((moment, i) => <li className="s52-moment" key={`${moment.week}-${i}`}><span className="s52-moment__wk">Tuần {moment.week}</span><span className={`s52-moment__dot s52-moment__dot--${moment.tone}`}><Icon name={moment.tone === 'good' ? 'check' : moment.tone === 'bad' ? 'alert' : 'swap'} /><span className="tc-sr-only">{moment.tone === 'good' ? 'Thuận lợi' : moment.tone === 'bad' ? 'Rủi ro' : 'Thay đổi'}</span></span><div className="s52-moment__body"><h4 className="s52-moment__title">{moment.title}</h4><p className="s52-moment__text">{moment.text}</p></div></li>)}</ol> : <p className="tc-muted">Chưa có khoảnh khắc được ghi nhận.</p>}</div></section>
          <button className="tc-btn tc-btn--primary" onClick={props.onNewMatch}>Trận đấu mới</button>
        </>}
      </section>

      <section className="s52-sector" aria-label="Chuyển ngành"><div className="tc-page__head"><div><h2 className="tc-page__title">Ngành: {sector.view ? name(sector.view.sector.currentCategoryId) : 'Chưa có dữ liệu'}</h2><p className="tc-page__sub">Xem hai phương án cạnh nhau. Chuyển ngành dùng được cả khi chỉ có ba app miễn phí.</p></div>{sector.state === 'ready' && quote && <span className={`tc-badge tc-badge--${reasons.length ? 'warn' : 'ok'}`}><Icon name={reasons.length ? 'lock' : 'check'} />{reasons.length ? 'Chưa thể chuyển ngành' : 'Đủ điều kiện chuyển'}</span>}</div>
        {project && sector.view && <section className="s52-banner" aria-label="Đang chuyển ngành"><span className="tc-badge tc-badge--warn"><Icon name="clock" />Đang chuyển</span><div className="s52-banner__main"><div className="s52-banner__title">{name(project.fromCategoryId)} → {name(project.toCategoryId)}</div><p className="s52-banner__text">Còn {Math.max(0, project.readyDay - sector.view.day)} ngày chuẩn bị. Sẵn sàng ngày {project.readyDay}. Kệ cũ vẫn bán nốt.</p><div className="tc-bar" role="img" aria-label={`Đã qua ${number(clampPct((sector.view.day - project.committedDay) / (project.readyDay - project.committedDay) * 100))}% thời gian chuẩn bị`}><span className="tc-bar__fill" style={{ width: `${clampPct((sector.view.day - project.committedDay) / (project.readyDay - project.committedDay) * 100)}%` }} /></div></div><button className="tc-btn" onClick={props.onViewSwitchDetails}>Xem chi tiết</button></section>}
        {sector.state === 'loading' ? <div className="tc-card tc-card__body"><Loading text="Đang tải ngành…" /></div> : sector.state === 'error' ? <div className="tc-card tc-state tc-state--error" role="alert"><h3 className="tc-state__title">Không thể tải ngành.</h3><p className="tc-state__text">{sector.error ?? 'Bản nháp hiện tại không bị đổi.'}</p><button className="tc-btn tc-btn--primary" onClick={props.onRetrySwitch}>Thử lại ngành</button></div> : !sector.view?.quotes.length ? <div className="tc-card tc-state tc-state--empty"><h3 className="tc-state__title">Chưa có ngành để chuyển.</h3><p className="tc-state__text">Bạn vẫn có thể ở lại và điều chỉnh ngành hiện tại.</p><button className="tc-btn" onClick={props.onStaySector}>Giữ ngành, chỉnh giá và vùng</button></div> : <>
          <div className="s52-compare"><section className="s52-opt"><h3 className="s52-opt__title">Ở lại <span className="tc-badge">Hiện tại</span></h3><span className="s52-opt__big">{sector.stayProfitVnd === undefined ? 'Chưa có lãi đóng góp' : `${signedVnd(sector.stayProfitVnd)}/tuần`}</span><span className="tc-muted">Lãi đóng góp tuần trước. Còn {weeksLeft} tuần. Đổi giá, vùng, kênh theo quyền hiện tại.</span><button className="tc-btn" onClick={props.onStaySector}>Giữ ngành, chỉnh giá và vùng</button></section><section className="s52-opt s52-opt--pick"><h3 className="s52-opt__title">Chuyển ngành {quote && <span className="tc-badge tc-badge--primary">Đã chọn: {name(quote.toCategoryId)}</span>}</h3><span className="s52-opt__big">{quote ? `${formatVnd(quote.twoWeekCashRequiredVnd)} trong 2 tuần` : 'Chọn một ngành'}</span><span className="tc-muted">{sector.paybackWeeks === undefined ? 'Chưa có ước tính hoàn vốn.' : `Hoàn vốn sau khoảng ${sector.paybackWeeks} tuần kể từ ngày mở bán.`} Còn {sellingWeeks} tuần bán.</span><button ref={opener} className="tc-btn tc-btn--primary" disabled={!quote} aria-describedby={!quote ? `${id}-select-hint` : undefined} onClick={props.onOpenSwitch}><Icon name="swap" />Xem dự toán chi tiết</button>{!quote && <p id={`${id}-select-hint`}>Chọn một ngành để xem ước tính.</p>}</section></div>
          <section className="tc-card"><header className="tc-card__head"><h3 className="tc-card__title" id={`${id}-target`}>Chọn ngành đích</h3><span className="tc-card__sub">Gợi ý theo vùng và mạng điểm bán</span></header><fieldset className="tc-card__body s52-choices" disabled={!!sector.lockedReason}><legend className="tc-sr-only">Ngành muốn chuyển</legend>{sector.view.quotes.map(q => {
            const reason = sector.unavailableReasons?.[q.toCategoryId] ?? sector.lockedReason, reasonId = `${id}-target-${q.toCategoryId}`
            return <label className="tc-category" key={q.toCategoryId}><input className="tc-category__input" type="radio" name={`${id}-sector`} value={q.toCategoryId} checked={q.toCategoryId === sector.selectedCategoryId} disabled={!!reason} aria-describedby={reason ? reasonId : undefined} onChange={() => { if (!reason) props.onSelectSector(q.toCategoryId) }} /><span className="tc-category__body"><span className="tc-category__name">{name(q.toCategoryId)}</span><span className="tc-category__meta">{sector.descriptions?.[q.toCategoryId] ?? (q.kind === 'NEAR' ? 'Cùng nhóm bảo quản và mạng điểm bán' : 'Đổi nhóm bảo quản hoặc mạng điểm bán')}</span><span className="tc-category__tags"><span className={`tc-badge tc-badge--${q.kind === 'NEAR' ? 'ok' : 'warn'}`}>{kindName(q)} · {formatVnd(q.switchFeeVnd)} · {q.kind === 'NEAR' ? 1 : 2} tuần</span></span>{reason && <span id={reasonId} className="s52-choice-reason"><Icon name="lock" />{reason}</span>}</span></label>
          })}</fieldset></section>
        </>}
        {sector.lockedReason && <p className="s52-note s52-note--warn"><Icon name="lock" />Tuần đã chốt, chỉ xem. {sector.lockedReason}</p>}
        {sector.draft && <section className="tc-card" aria-label="Bản nháp chuyển ngành"><header className="tc-card__head"><h3 className="tc-card__title">Bản nháp · 1 thay đổi</h3><button className="tc-btn tc-btn--ghost" onClick={props.onUndoSwitch}><Icon name="undo" />Hoàn tác hết</button></header><ul className="tc-card__body tc-draft"><li className="tc-draft__item"><span>Chuyển ngành · {sector.view ? name(sector.view.sector.currentCategoryId) : 'Ngành hiện tại'} → <span className="tc-draft__to">{name(sector.draft.targetCategoryId)}</span></span><button className="tc-btn tc-btn--ghost" onClick={props.onUndoSwitch}>Hoàn tác</button></li></ul></section>}
      </section>
    </div></main>
    {sector.dialogOpen && <div className="s52-overlay"><div ref={dialog} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby={titleId} className="s52-dialog" onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); close() } }}>
      <header className="s52-dialog__head"><div><h2 id={titleId} className="s52-dialog__title">{reasons.length ? 'Chưa thể chuyển ngành' : 'Chuyển ngành: dự toán'}</h2>{quote && <div className="s52-dialog__route"><span className="tc-badge">{name(quote.fromCategoryId)}</span><span aria-hidden="true">→</span><span className="tc-badge tc-badge--primary">{name(quote.toCategoryId)}</span><span className={`tc-badge tc-badge--${reasons.length ? 'warn' : quote.kind === 'NEAR' ? 'ok' : 'warn'}`}><Icon name={reasons.length ? 'lock' : 'swap'} />{kindName(quote)}</span></div>}</div><button className="tc-btn tc-btn--icon tc-btn--ghost" onClick={close} aria-label="Đóng hộp thoại"><Icon name="close" /></button></header>
      <div className="s52-dialog__body">{sector.state === 'loading' ? <Loading text="Đang tính ước tính…" /> : sector.state === 'error' ? <div className="tc-state tc-state--error" role="alert"><h3 className="tc-state__title">Không thể tính ước tính.</h3><p className="tc-state__text">{sector.error ?? 'Máy chủ chưa trả số liệu ERP. Bản nháp hiện tại không bị đổi.'}</p><button className="tc-btn tc-btn--primary" onClick={props.onRetrySwitch}>Thử lại dự toán</button></div> : !quote ? <div className="tc-state tc-state--empty"><h3 className="tc-state__title">Chưa có ước tính cho ngành này.</h3><p className="tc-state__text">Đóng hộp thoại và chọn một ngành để tiếp tục.</p></div> : <>
        <p className="s52-note">Chuyển <b>gần</b> khi cùng nhóm thiết bị bảo quản <b>và</b> cùng mạng điểm bán. Đổi một trong hai là chuyển <b>xa</b>. Chỉ chọn ngành phù hợp năng lực bảo quản sẵn có của điểm bán; Beta không có mua thêm tủ.</p>
        {reasons.length > 0 && <section className="s52-sec" id={reasonsId}><h3 className="s52-sec__title">Vì sao chưa thể xác nhận</h3><ul className="s52-reasons">{reasons.map(reason => <li key={reason} className="s52-reason"><span className="s52-reason__icon"><Icon name="lock" /></span><div><strong className="s52-reason__title">{reason}</strong>{reason === blockers.COOLDOWN && sector.view?.sector.lastCompletedDay !== null && sector.view?.sector.lastCompletedDay !== undefined && <p className="s52-reason__text">Chuyển lại từ ngày {sector.view.sector.lastCompletedDay + 14}.</p>}{reason === blockers.PROJECT_IN_PROGRESS && project && <p className="s52-reason__text">Dự án hiện tại sẵn sàng ngày {project.readyDay}.</p>}</div></li>)}</ul></section>}
        <section className="s52-sec"><h3 className="s52-sec__title">Chi phí và vốn cần</h3><dl className="s52-costs">{costs.map(([label, value, hint], i) => <Fragment key={label}><dt className={i === costs.length - 1 ? 's52-costs__total' : undefined}>{label}{hint && <small>{hint}</small>}</dt><dd className={i === costs.length - 1 ? 's52-costs__total' : undefined}>{formatVnd(value)}</dd></Fragment>)}</dl>
          <div className={`s52-cashbar ${cashAfter !== undefined && cashAfter < 0 ? 's52-cashbar--short' : ''}`}><div className="tc-row tc-row--between"><span>Tiền mặt hiện có <b>{cash === undefined ? 'Chưa có dữ liệu' : formatVnd(cash)}</b></span><strong>{cashAfter === undefined ? 'Chưa thể đối chiếu tiền mặt' : cashAfter >= 0 ? `✓ Đủ, còn ${formatVnd(cashAfter)}` : `⚠ Thiếu ${formatVnd(-cashAfter)}`}</strong></div>{cash !== undefined && <div className="tc-bar tc-bar--lg" role="img" aria-label={`Tiền cần bằng ${cash > 0 ? number(quote.twoWeekCashRequiredVnd / cash * 100) : '—'}% tiền mặt`}><span className={`tc-bar__fill tc-bar__fill--${cashAfter! < 0 ? 'danger' : 'ok'}`} style={{ width: `${cash > 0 ? clampPct(quote.twoWeekCashRequiredVnd / cash * 100) : quote.twoWeekCashRequiredVnd > 0 ? 100 : 0}%` }} /></div>}</div>
        </section>
        <section className="s52-sec"><h3 className="s52-sec__title">Thời gian không bán ngành mới</h3><p className="s52-sec__sub">Chuẩn bị {downtime * 7} ngày ({downtime} tuần). Kệ cũ vẫn bán nốt.</p><ol className="s52-steps" aria-label="Các mốc thời gian"><li className="s52-step"><span className="s52-step__wk">Tuần {week} · chốt kế hoạch</span><strong className="s52-step__t">Trừ phí {formatVnd(quote.switchFeeVnd)}</strong><span>Ngừng đặt mới ngành cũ, kể cả auto-PO.</span></li><li className="s52-step s52-step--dead"><span className="s52-step__wk">Ngày {sector.view!.day}–{quote.readyDay - 1} · chuẩn bị</span><strong className="s52-step__t">Không bán ngành mới</strong><span>Kệ cũ bán nốt, đặt trước hàng mới theo ETA.</span></li><li className="s52-step s52-step--go"><span className="s52-step__wk">Ngày {quote.readyDay} · sẵn sàng</span><strong className="s52-step__t">Mở bán ngành mới</strong><span>Khi đủ hàng và điểm bán phù hợp bảo quản.</span></li><li className="s52-step s52-step--wait"><span className="s52-step__wk">Ngày {quote.readyDay}–{quote.readyDay + 13} · chờ 14 ngày</span><strong className="s52-step__t">Chưa được chuyển lại</strong><span>Chuyển tiếp từ ngày {quote.readyDay + 14}.</span></li></ol></section>
        <section className="s52-sec"><h3 className="s52-sec__title">Điều gì xảy ra với tài sản của bạn</h3>{sector.impacts.length ? <ul className="s52-impact" aria-label="Điều gì xảy ra với từng phần">{sector.impacts.map(impact => <li className="s52-impact__row" key={impact.label}><span className="s52-impact__icon"><Icon name={impact.icon ?? 'info'} /></span><strong className="s52-impact__label">{impact.label}</strong><span className="s52-impact__text">{impact.text}</span>{impact.status && <span className={`tc-badge tc-badge--${impact.tone ?? 'info'}`}>{impact.status}</span>}</li>)}</ul> : <p className="s52-sec__sub">Chưa có thông tin tác động.</p>}</section>
        <section className="s52-sec"><h3 className="s52-sec__title">Có đáng không?</h3>{sector.estimate ? <div className={`s52-gain s52-gain--${sector.estimate.netGainVnd < 0 ? 'neg' : 'pos'}`} role="group" aria-label="Lợi ích ước tính so với ở lại"><span className="s52-sec__sub">Còn {sellingWeeks} tuần bán sau {downtime} tuần chuẩn bị.</span><strong className="s52-gain__num"><Icon name={sector.estimate.netGainVnd < 0 ? 'alert' : 'trend'} /> {signedVnd(sector.estimate.netGainVnd)}</strong><dl className="s52-costs">{sector.estimate.lines.map(line => <Fragment key={line.label}><dt>{line.label}</dt><dd>{signedVnd(line.valueVnd)}</dd></Fragment>)}</dl><p className="s52-sec__sub">{sector.estimate.note}</p></div> : <p className="s52-sec__sub">Chưa có ước tính lợi ích so với ở lại.</p>}<p className="s52-sec__sub">{sector.paybackWeeks === undefined ? 'Chưa có ước tính hoàn vốn.' : `Hoàn vốn sau khoảng ${sector.paybackWeeks} tuần kể từ ngày mở bán.`} Dự báo là ước tính; đối thủ cũng có thể chuyển vào cùng ngành.</p>{late && <p className="s52-note s52-note--warn"><Icon name="alert" />Cảnh báo: số tuần còn lại không vượt quá thời gian chuẩn bị và hoàn vốn. Không đủ tuần để hoàn vốn. Bạn vẫn có thể chuyển ngành.</p>}</section>
        {reasons.length > 0 && <section className="s52-sec"><h3 className="s52-sec__title">Trong lúc chờ bạn vẫn có thể</h3><ul className="s52-next"><li><span className="tc-badge tc-badge--ok">Làm được</span><span><b>Ở lại và chỉnh giá, vùng, kênh</b><br /><span className="tc-muted">Quyền DMS hiện tại không đổi.</span></span><button className="tc-btn" onClick={props.onOpenDms}>Mở DMS</button></li><li><span className="tc-badge tc-badge--info">Xem trước</span><span><b>Đối chiếu tiền mặt, khoản phải thu</b><br /><span className="tc-muted">Xem các khoản đến hạn trước khi chốt.</span></span><button className="tc-btn" onClick={props.onOpenErp}>Mở ERP</button></li></ul></section>}
      </>}
        <p className="s52-sec__sub s52-phone-note">{confirmHint}</p>
      </div>
      <footer className="s52-dialog__foot"><p className="s52-dialog__foot-note" id={confirmHintId}>{confirmHint}</p><div className="s52-dialog__actions"><button className="tc-btn" onClick={close}>Hủy</button><button className="tc-btn tc-btn--primary" disabled={!canConfirm} aria-disabled={!canConfirm} aria-describedby={reasons.length && sector.state === 'ready' && quote ? `${reasonsId} ${confirmHintId}` : confirmHintId} onClick={() => { if (canConfirm && quote) props.onConfirmSwitch({ type: 'SWITCH_SECTOR', targetCategoryId: quote.toCategoryId }) }}><Icon name={canConfirm ? 'swap' : 'lock'} />Đưa vào kế hoạch{quote ? ` · ${formatVnd(quote.switchFeeVnd)}` : ''}</button></div></footer>
    </div></div>}
  </div></div>
}
