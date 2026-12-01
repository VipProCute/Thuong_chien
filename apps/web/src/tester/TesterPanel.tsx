import { useEffect, useState, type ReactNode } from 'react'
import type { PlanRequest, PlanResult } from '@tc/contracts'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, LoadingState, Money, formatVnd, Segmented, Stepper, ToastRegion, useToast, type DataColumn } from '@tc/ui'
import { ApiError, createMatch, runPlan } from '../api/client.ts'
import type { PublicContent } from '../screens/types.ts'
import { bpsToPercent, chartGeometry, formatBps, percentToBps, planLabel } from './plan.ts'
import './styles.css'

type Run = { id: number; label: string; result: PlanResult }
const TEST_MATCH_FORMATS = {
  m1: { contentVersion: 'an-phu-m1', weeks: 12 },
  beta: { contentVersion: 'an-phu-beta', weeks: 52 },
} as const

type Form = { contentVersion: string; regionId: string; categoryId: string; percent: number; coverDays: number; limited: boolean; limit: number; sales: number; warehouse: number; admin: number; seeds: string; weeks: number; events: boolean; startWeekOfYear: number; forceEventId: string }
type Loaded = { matchId: string; content: PublicContent; npcNames: Record<string, string> }

const number = (value: number) => value.toLocaleString('vi-VN')
const range = (stat: { p10: number; p90: number }) => <><Money value={stat.p10} /> – <Money value={stat.p90} /></>

export const toRequest = (form: Form): PlanRequest => ({
  contentVersion: form.contentVersion, regionId: form.regionId, categoryId: form.categoryId,
  priceIndexBps: percentToBps(form.percent), coverDays: form.coverDays, deliveryLimitPerDay: form.limited ? form.limit : null,
  hire: { sales: form.sales, warehouse: form.warehouse, admin: form.admin }, firstSeed: 1, seeds: Number(form.seeds), weeks: form.weeks,
  events: form.events ? 'on' : 'off', startWeekOfYear: form.startWeekOfYear,
  ...(form.events && form.forceEventId.trim() ? { forceEventId: form.forceEventId.trim() } : {}),
})

function ProfitChart({ result }: { result: PlanResult }) {
  const [width, height] = [640, 240]
  const { line, band, zeroY, xs, ys, min, max } = chartGeometry(result.weeks, width, height)
  return <div className="tc-stack tc-stack--sm">
    <svg className="tc-tester__chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Lợi nhuận trung vị theo tuần, dải p10 đến p90, từ ${formatVnd(min)} đến ${formatVnd(max)}`}>
      <line className="tc-tester__zero" x1={36} x2={width - 36} y1={zeroY} y2={zeroY} />
      <text className="tc-tester__axis" x={4} y={zeroY + 4}>0</text>
      <path className="tc-tester__band" d={band} />
      <path className="tc-tester__line" d={line} />
      {result.weeks.map((week, index) => {
        const x = xs[index]!, y = ys[index]!, half = (xs[1] === undefined ? width - 72 : xs[1] - xs[0]!) / 2
        const tooltipX = Math.min(width - 198, Math.max(0, x - 94))
        return <g key={week.week} className="tc-tester__point" tabIndex={0} aria-label={`Tuần ${week.week}: trung vị ${formatVnd(week.profit.median)}, p10 ${formatVnd(week.profit.p10)}, p90 ${formatVnd(week.profit.p90)}`}>
          <rect x={x - half} y={0} width={half * 2} height={height - 16} fill="transparent" />
          <circle className="tc-tester__dot" cx={x} cy={y} r={4} />
          {((index % Math.ceil(result.weeks.length / 12) === 0 && index < result.weeks.length - Math.ceil(result.weeks.length / 12)) || index === result.weeks.length - 1) && <text className="tc-tester__axis" x={x} y={height - 1} textAnchor="middle">T{week.week}</text>}
          <g className="tc-tester__tooltip" aria-hidden="true" pointerEvents="none">
            <line className="tc-tester__zero" x1={x} x2={x} y1={16} y2={height - 16} />
            <rect x={tooltipX} y={0} width={188} height={66} rx={4} />
            <text x={tooltipX + 8} y={18}>T{week.week} · Trung vị {formatVnd(week.profit.median)}</text>
            <text x={tooltipX + 8} y={38}>p10: {formatVnd(week.profit.p10)}</text>
            <text x={tooltipX + 8} y={56}>p90: {formatVnd(week.profit.p90)}</text>
          </g>
        </g>
      })}
    </svg>
    <div className="tc-tester__legend"><span><i className="tc-tester__swatch-line" />Lợi nhuận trung vị</span><span><i />Dải p10–p90 giữa các seed</span></div>
  </div>
}

export default function TesterPanel() {
  const [format, setFormat] = useState<keyof typeof TEST_MATCH_FORMATS>('m1')
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState<Form | null>(null)
  const [running, setRunning] = useState(false)
  const [runs, setRuns] = useState<Run[]>([])
  const [devOff, setDevOff] = useState(false)
  const [runError, setRunError] = useState<unknown>(null)
  const nextId = useState({ current: 0 })[0]
  const { toasts, show, dismiss } = useToast()

  useEffect(() => {
    let active = true
    const config = TEST_MATCH_FORMATS[format]
    createMatch({ ...config, mode: 'STANDARD_PVE' }).then(({ state, content }) => {
      if (!active) return
      const region = content.regions.find(item => item.open)
      const category = content.categories[0]
      if (!region || !category) throw new Error('Nội dung không có khu đang mở hoặc ngành nào.')
      setLoaded({ matchId: state.matchId, content, npcNames: Object.fromEntries(state.competitors.map(rival => [rival.companyId, rival.name])) })
      setForm({ contentVersion: content.contentVersion, regionId: region.id, categoryId: category.id, percent: 100, coverDays: 10, limited: false, limit: 100, sales: 0, warehouse: 0, admin: 0, seeds: '50', weeks: config.weeks, events: false, startWeekOfYear: content.scenarioStarts?.[0] ?? 1, forceEventId: '' })
    }).catch(cause => { if (active) setLoadError(cause) })
    return () => { active = false }
  }, [attempt, format])

  const shell = (children: ReactNode) => <div className="tc-viewport"><div className="tc-app"><main className="tc-main">
    <div className="tc-page"><Card title="Định dạng trận thử" subtitle="M1 cho hồi quy nhanh; Beta cho trận đầy đủ 52 tuần.">
      <div className="tc-row tc-row--wrap">
        <Segmented label="Định dạng trận thử" disabled={running} value={format} options={[{ value: 'm1', label: 'M1 · 12 tuần' }, { value: 'beta', label: 'Beta · 52 tuần' }]} onChange={value => {
          setFormat(value as keyof typeof TEST_MATCH_FORMATS); setLoaded(null); setForm(null); setLoadError(null); setRunError(null); setDevOff(false)
        }} />
        <Button disabled={!loaded || running} onClick={() => { if (loaded) location.assign(`?match=${encodeURIComponent(loaded.matchId)}`) }}>Chơi trận thử {TEST_MATCH_FORMATS[format].weeks} tuần</Button>
      </div>
    </Card></div>
    {children}</main><ToastRegion toasts={toasts} dismiss={dismiss} /></div></div>
  if (loadError && !loaded) return shell(<ErrorState title="Không tải được nội dung" text={loadError instanceof Error ? loadError.message : 'Vui lòng thử lại.'} onRetry={() => { setLoadError(null); setAttempt(n => n + 1) }} />)
  if (!loaded || !form) return shell(<LoadingState title="Đang tải nội dung…" />)

  const { content, npcNames } = loaded
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch })
  const request = toRequest(form)
  const names = { region: content.regions.find(item => item.id === form.regionId)?.name, category: content.categories.find(item => item.id === form.categoryId)?.name }
  const run = async () => {
    if (running) return
    setRunning(true)
    setRunError(null)
    try {
      const result = await runPlan(request)
      setDevOff(false)
      setRuns(current => [{ id: ++nextId.current, label: planLabel(result.request, names), result }, ...current].slice(0, 3))
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404 && !request.forceEventId) setDevOff(true)
      else if (cause instanceof ApiError && cause.status === 429) show({ title: 'Đang chạy một phương án khác', text: 'Chờ lần chạy trước xong rồi thử lại.', tone: 'warn' })
      else setRunError(cause)
    } finally { setRunning(false) }
  }
  const copy = () => { navigator.clipboard.writeText(JSON.stringify(request, null, 2)).then(() => show({ title: 'Đã sao chép JSON', tone: 'ok' }), () => show({ title: 'Không sao chép được', tone: 'danger' })) }

  const latest = runs[0]?.result
  const weekColumns: DataColumn<PlanResult['weeks'][number]>[] = [
    { key: 'week', header: 'Tuần', render: week => `Tuần ${week.week}` },
    { key: 'profit', header: 'Lợi nhuận (trung vị)', align: 'right', render: week => <Money value={week.profit.median} signed /> },
    { key: 'cash', header: 'Tiền mặt', align: 'right', render: week => <Money value={week.cash.median} /> },
    { key: 'shareBps', header: 'Thị phần', align: 'right', render: week => formatBps(week.shareBps.median) },
    { key: 'alerts', header: 'Cảnh báo', align: 'right', render: week => number(week.alerts.median) },
    { key: 'stockoutDays', header: 'Ngày hết hàng', align: 'right', render: week => number(week.stockoutDays.median) },
    { key: 'npcShareBps', header: 'Thị phần NPC', render: week => Object.entries(week.npcShareBps).map(([id, bps]) => `${npcNames[id] ?? id} ${formatBps(bps)}`).join(' · ') || '—' },
  ]
  const compareRows = runs.map(item => ({ id: item.id, label: item.label, latest: item.id === runs[0]?.id, profit: item.result.summary.totalProfit, cash: item.result.summary.finalCash, crisis: item.result.summary.cashCrisisSeeds, seeds: item.result.request.seeds }))
  type CompareRow = (typeof compareRows)[number]
  const compareColumns: DataColumn<CompareRow>[] = [
    { key: 'label', header: 'Phương án', render: row => <>{row.label}{row.latest && <> <Badge tone="primary">Mới nhất</Badge></>}</> },
    { key: 'profit', header: 'Tổng lợi nhuận · trung vị (p10 – p90)', align: 'right', render: row => <><strong><Money value={row.profit.median} signed /></strong><br /><span className="tc-card__sub">{range(row.profit)}</span></> },
    { key: 'cash', header: 'Tiền mặt cuối', align: 'right', render: row => <Money value={row.cash.median} /> },
    { key: 'crisis', header: 'Khủng hoảng tiền', align: 'right', render: row => `${number(row.crisis)}/${number(row.seeds)} seed` },
  ]
  const best = compareRows.reduce<CompareRow | undefined>((top, row) => !top || row.profit.median > top.profit.median ? row : top, undefined)

  return shell(<div className="tc-page tc-tester">
    <div className="tc-page__head"><div><h1 className="tc-page__title">Chế độ tester · Mô phỏng phương án</h1><p className="tc-page__sub">Một phương án kinh doanh chạy trên nhiều seed không đầu (headless). Chỉ dùng để cân bằng, không ảnh hưởng trận đang chơi.</p></div><Badge tone="info">Dev tools</Badge></div>

    <Card title="Phương án" subtitle="Chọn khu, ngành và các đòn bẩy; kết quả là p10 / trung vị / p90 qua các seed."
      footer={<div className="tc-tester__run"><Button variant="primary" loading={running} onClick={() => { void run() }}>{running ? 'Đang chạy…' : 'Chạy mô phỏng'}</Button><Button onClick={copy}>Sao chép JSON</Button><span className="tc-card__sub">{planLabel(request, names)}</span></div>}>
      <div className="tc-tester__form">
        <label className="tc-field"><span className="tc-field__label">Khu</span>
          <select className="tc-select" value={form.regionId} disabled={running} onChange={event => set({ regionId: event.target.value })}>{content.regions.filter(item => item.open).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="tc-field"><span className="tc-field__label">Ngành</span>
          <select className="tc-select" value={form.categoryId} disabled={running} onChange={event => set({ categoryId: event.target.value })}>{content.categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <div className="tc-field"><span className="tc-field__label">Chỉ số giá</span>
          <Segmented label="Chỉ số giá nhanh" disabled={running} value={String(form.percent)} options={[95, 100, 105].map(value => ({ value: String(value), label: `${value}%` }))} onChange={value => set({ percent: Number(value) })} />
          <Stepper label="Chỉ số giá (%)" unit="%" min={bpsToPercent(9500)} max={bpsToPercent(11000)} value={form.percent} disabled={running} onChange={percent => set({ percent })} /></div>
        <div className="tc-field"><span className="tc-field__label">Số ngày phủ hàng</span>
          <Stepper label="Số ngày phủ hàng" unit="ngày" min={0} max={28} value={form.coverDays} disabled={running} onChange={coverDays => set({ coverDays })} /></div>
        <div className="tc-field"><span className="tc-field__label">Giới hạn giao / ngày</span>
          <Segmented label="Giới hạn giao" disabled={running} value={form.limited ? 'limit' : 'none'} options={[{ value: 'none', label: 'Không giới hạn' }, { value: 'limit', label: 'Giới hạn' }]} onChange={value => set({ limited: value === 'limit' })} />
          {form.limited && <Stepper label="Giới hạn giao mỗi ngày" unit="gói" min={0} max={1_000_000} step={10} value={form.limit} disabled={running} onChange={limit => set({ limit })} />}</div>
        <div className="tc-field"><span className="tc-field__label">Tuyển thêm tuần 1</span>
          <Stepper label="Tuyển thêm: sales" unit="sales" min={0} max={20} value={form.sales} disabled={running} onChange={sales => set({ sales })} />
          <Stepper label="Tuyển thêm: kho" unit="kho" min={0} max={20} value={form.warehouse} disabled={running} onChange={warehouse => set({ warehouse })} />
          <Stepper label="Tuyển thêm: admin" unit="admin" min={0} max={20} value={form.admin} disabled={running} onChange={admin => set({ admin })} /></div>
        <div className="tc-field"><span className="tc-field__label">Số seed</span>
          <Segmented label="Số seed" disabled={running} value={form.seeds} options={['10', '50', '200'].map(value => ({ value, label: value }))} onChange={seeds => set({ seeds })} /></div>
        <div className="tc-field"><span className="tc-field__label">Số tuần</span>
          <Stepper label="Số tuần" unit="tuần" min={1} max={TEST_MATCH_FORMATS[format].weeks} value={form.weeks} disabled={running} onChange={weeks => set({ weeks })} /></div>
        <div className="tc-field"><span className="tc-field__label">Sự kiện</span>
          <Segmented label="Sự kiện" disabled={running} value={form.events ? 'on' : 'off'} options={[{ value: 'off', label: 'Tắt' }, { value: 'on', label: 'Bật' }]} onChange={value => set({ events: value === 'on' })} /></div>
        <label className="tc-field"><span className="tc-field__label">Tuần bắt đầu</span>
          <select className="tc-select" disabled={running} value={form.startWeekOfYear} onChange={event => set({ startWeekOfYear: Number(event.target.value) })}>{Array.from({ length: 52 }, (_, index) => <option key={index + 1} value={index + 1}>Tuần {index + 1}</option>)}</select></label>
        {form.events && <label className="tc-field"><span className="tc-field__label">Ép sự kiện</span>
          <input className="tc-input" type="text" value={form.forceEventId} disabled={running} onChange={event => set({ forceEventId: event.target.value })} placeholder="ID sự kiện (không bắt buộc)" /></label>}
      </div>
    </Card>

    {devOff && <EmptyState title="Dev tools đang tắt" text="Bật dev tools: chạy server với TC_DEV_TOOLS=1, rồi bấm Chạy mô phỏng lại." />}
    {Boolean(runError) && <ErrorState title="Không chạy được mô phỏng" text={runError instanceof Error ? runError.message : 'Vui lòng thử lại.'} onRetry={() => { void run() }} />}
    {running && !latest && <LoadingState title="Đang chạy mô phỏng…" />}
    {!latest && !running && !devOff && !runError && <EmptyState title="Chưa có kết quả" text="Chọn phương án rồi bấm Chạy mô phỏng." />}

    {latest && <>
      <div className="tc-grid tc-grid--4" aria-label="Tóm tắt phương án mới nhất">
        <div className={`tc-kpi tc-kpi--lg tc-kpi--${latest.summary.totalProfit.median < 0 ? 'danger' : 'profit'}`}><span className="tc-kpi__label">Tổng lợi nhuận (trung vị)</span><span className={`tc-kpi__value ${latest.summary.totalProfit.median < 0 ? 'tc-delta--bad' : ''}`}><Money value={latest.summary.totalProfit.median} signed /></span><span className="tc-kpi__hint">p10–p90: {range(latest.summary.totalProfit)}</span></div>
        <div className="tc-kpi tc-kpi--lg"><span className="tc-kpi__label">Tiền mặt cuối</span><span className="tc-kpi__value"><Money value={latest.summary.finalCash.median} /></span><span className="tc-kpi__hint">p10–p90: {range(latest.summary.finalCash)}</span></div>
        <div className={`tc-kpi tc-kpi--lg${latest.summary.cashCrisisSeeds ? ' tc-kpi--danger' : ''}`}><span className="tc-kpi__label">Seed khủng hoảng tiền</span><span className="tc-kpi__value">{number(latest.summary.cashCrisisSeeds)} / {number(latest.request.seeds)}</span><span className="tc-kpi__hint">Hết tiền và nợ lương</span></div>
        <div className={`tc-kpi tc-kpi--lg${latest.summary.invariantViolations ? ' tc-kpi--danger' : ''}`}><span className="tc-kpi__label">Vi phạm bất biến</span><span className="tc-kpi__value">{number(latest.summary.invariantViolations)}</span><span className="tc-kpi__hint">Chạy trong {latest.elapsedMs.toLocaleString('vi-VN')} ms · seed tốt nhất {latest.summary.bestSeed}, tệ nhất {latest.summary.worstSeed}</span></div>
      </div>
      <div className="tc-stack">
        <Card title="Lợi nhuận theo tuần" subtitle="Trung vị và dải p10–p90 qua các seed."><ProfitChart result={latest} /></Card>
        <Card title="Chi tiết theo tuần" subtitle="Số liệu trung vị qua các seed." flush>
          <div className="tc-hide-phone"><DataTable columns={weekColumns} rows={latest.weeks} rowKey={week => week.week} caption="Kết quả mô phỏng theo tuần" /></div>
          <div className="tc-show-phone" style={{ display: 'flex', flexDirection: 'column' }}><DataTable variant="cards" columns={weekColumns} rows={latest.weeks} rowKey={week => week.week} caption="Kết quả mô phỏng theo tuần" /></div>
        </Card>
      </div>
    </>}

    {runs.length > 0 && <Card title="So sánh" subtitle={`${runs.length} lần chạy gần nhất · phương án lãi nhất được tô nền`} flush>
      <div className="tc-tester__compare"><DataTable columns={compareColumns} rows={compareRows} rowKey={row => row.id} focusedKey={best?.id} caption="So sánh các phương án" /></div>
    </Card>}
  </div>)
}
