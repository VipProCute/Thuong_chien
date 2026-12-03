import { useEffect, useState } from 'react'
import type { ClusterSkuReport, WeeklyReport } from '@tc/contracts'
import { Button, Card, DataTable, EmptyState, ErrorState, LoadingState, Money, type DataColumn } from '@tc/ui'
import { getReport, nextWeek } from '../../api/client.ts'
import { matchWeeks } from '../../shell/duration.ts'
import SeasonCalendar from '../../shell/SeasonCalendar.tsx'
import type { ScreenProps } from '../types.ts'
import { deliveryExample, moneyTone, opportunities, reportTotals } from './selectors.ts'
import MatchSummary, { RankedMatchSummary } from './summary.tsx'
import OpeningGtCard from './opening-gt.tsx'
import { MarketEventAlert, NewsPanel } from '../dms/news.tsx'
import './styles.css'

const number = (value: number) => value.toLocaleString('vi-VN')
const share = (value: number | null) => value === null ? '—' : `${(value / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`

type TableRow = ClusterSkuReport & { rowId: string; total?: boolean }

export default function ReportScreen(props: ScreenProps) {
  const { state } = props.view
  const weeks = matchWeeks(state)
  const latestRound = Math.min(weeks, state.phase === 'REPORT' || state.phase === 'FINISHED' ? state.round : Math.max(0, state.round - 1))
  return <ReportHistory key={`${state.matchId}-${latestRound}-${state.phase === 'FINISHED'}`} {...props} weeks={weeks} latestRound={latestRound} />
}

function ReportHistory(props: ScreenProps & { weeks: number; latestRound: number }) {
  const { view, content, report, weeks, latestRound } = props
  const finished = view.state.phase === 'FINISHED'
  const [selectedRound, setSelectedRound] = useState<number | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<WeeklyReport | null>(null)
  const [failure, setFailure] = useState<{ round: number; cause: unknown } | null>(null)
  const historical = selectedRound !== null && (finished || selectedRound !== latestRound)
  useEffect(() => {
    if (!historical || selectedRound === null) return
    let active = true
    setLoaded(null)
    setFailure(null)
    getReport(view.state.matchId, selectedRound)
      .then(value => { if (active) setLoaded(value.report) })
      .catch(cause => { if (active) setFailure({ round: selectedRound, cause }) })
    return () => { active = false }
  }, [view.state.matchId, selectedRound, historical, attempt])
  const selectedReport = historical ? loaded?.round === selectedRound ? loaded : null : report
  const error = historical && failure?.round === selectedRound ? failure : null
  return <>
    {latestRound > 0 && <section className="tc-page tc-report-history" aria-label="Lịch sử báo cáo">
      <label className="tc-field"><span className="tc-field__label">Xem báo cáo</span><select className="tc-select" value={selectedRound ?? ''} onChange={event => { setSelectedRound(event.target.value === '' ? null : Number(event.target.value)); setLoaded(null); setFailure(null) }}>
        <option value="">{finished ? 'Tổng kết trận đấu' : `Tuần ${latestRound}/${weeks} (mới nhất)`}</option>
        {Array.from({ length: finished ? latestRound : latestRound - 1 }, (_, index) => <option key={index + 1} value={index + 1}>Tuần {index + 1}/{weeks}</option>)}
      </select></label>
    </section>}
    {(weeks > 12 || !finished) && (!historical || selectedReport) && <details className="tc-page"><summary className="tc-btn">Lịch mùa vụ {weeks} tuần</summary><SeasonCalendar state={view.state} content={content} report={finished && selectedRound === null ? undefined : selectedReport} /></details>}
    {finished && selectedRound === null ? weeks === 12
      ? <MatchSummary matchId={view.state.matchId} startingCash={content.startingCashVnd} weeks={weeks} />
      : <RankedMatchSummary state={view.state} report={report} onViewReport={setSelectedRound} />
      : error ? <div className="tc-page"><ErrorState title={`Không thể tải báo cáo tuần ${selectedRound}`} text={error.cause instanceof Error ? error.cause.message : 'Vui lòng thử lại.'} onRetry={() => { setFailure(null); setAttempt(value => value + 1) }} /></div>
      : historical && !selectedReport ? <div className="tc-page"><LoadingState title={`Đang tải báo cáo tuần ${selectedRound}…`} /></div>
      : <WeeklyReportView key={selectedReport?.round ?? 'empty'} {...props} report={selectedReport} weeks={weeks} latest={!historical} />}
  </>
}

function WeeklyReportView({ view, content, report, refresh, weeks, latest }: ScreenProps & { weeks: number; latest: boolean }) {
  const [pending, setPending] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const clusterName = (id: string) => content.clusters.find(cluster => cluster.id === id)?.name ?? id
  const skuName = (id: string) => content.skus.find(sku => sku.id === id)?.name ?? id
  const advance = async () => {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      if (!advanced) {
        await nextWeek(view.state.matchId, view.state.round)
        setAdvanced(true)
      }
      await refresh()
    } catch (cause) { setError(cause) } finally { setPending(false) }
  }

  if (!report) return <div className="tc-page"><EmptyState title="Chưa có báo cáo tuần" text="Báo cáo sẽ xuất hiện sau khi tuần được chốt." /></div>
  const rows: TableRow[] = [...report.clusterSku.map((row, index) => ({ ...row, rowId: `row-${index}` })), { clusterId: '', skuId: '', ...reportTotals(report.clusterSku), stockoutDays: 0, total: true, rowId: 'total' }]
  const rowKey = (row: TableRow) => row.rowId
  const columns: DataColumn<TableRow>[] = [
    { key: 'clusterId', header: 'Cụm', render: (row: TableRow) => row.total ? <strong>Tổng</strong> : clusterName(row.clusterId) },
    { key: 'skuId', header: 'SKU', render: (row: TableRow) => row.total ? '—' : skuName(row.skuId) },
    { key: 'delivered', header: 'Giao', align: 'right' as const, render: (row: TableRow) => number(row.delivered) },
    { key: 'shelfSold', header: 'Bán tại quầy', align: 'right' as const, render: (row: TableRow) => number(row.shelfSold) },
    { key: 'warehouseStock', header: 'Tồn kho DN', align: 'right' as const, render: (row: TableRow) => number(row.warehouseStock) },
    { key: 'shelfStock', header: 'Tồn tại quầy', align: 'right' as const, render: (row: TableRow) => number(row.shelfStock) },
    { key: 'stockoutDays', header: 'Ngày hết hàng', align: 'right' as const, render: (row: TableRow) => row.total ? '—' : number(row.stockoutDays) },
  ]
  const chances = opportunities(report.clusterSku)
  const example = deliveryExample(report.clusterSku)
  const sameSeat = (rival: typeof report.competitors[number]) => view.state.company.regionId !== null && view.state.company.categoryId !== null
    && rival.regionId === view.state.company.regionId && rival.categoryId === view.state.company.categoryId
  const rivals = [...report.competitors].sort((a, b) => (sameSeat(b) ? b.marketShareBps ?? -1 : -1) - (sameSeat(a) ? a.marketShareBps ?? -1 : -1))
  return <div className="tc-page">
    <div className="tc-page__head"><div><h1 className="tc-page__title">{`Báo cáo tuần ${report.round}/${weeks}`}</h1><p className="tc-page__sub">7 ngày đã chạy xong. Số liệu dưới đây là kết quả đã chốt, không thể sửa.</p></div><span className="tc-badge tc-badge--ok">Đã chốt · không đổi khi tải lại</span></div>
    {report.commandsDropped && <div className="tc-alert tc-alert--p2 tc-report-warning" role="alert"><span className="tc-alert__prio"><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-alert" /></svg>Cảnh báo</span><span className="tc-alert__title">Lệnh tuần này không được áp dụng</span><span className="tc-alert__text">Máy chủ không xử lý được các lệnh bạn gửi nên đã chạy tuần với lệnh trống. Kiểm tra lại đơn nhập, giá và giới hạn giao rồi đặt lại ở tuần sau.</span></div>}
    <div className="tc-grid tc-grid--3">
      <div className={`tc-kpi tc-kpi--lg tc-kpi--${moneyTone(report.kpi.cash)}`}><span className="tc-kpi__label">Tiền mặt cuối tuần</span><span className={`tc-kpi__value ${moneyTone(report.kpi.cash) === 'danger' ? 'tc-delta--bad' : ''}`}><Money value={report.kpi.cash} /></span></div>
      <div className={`tc-kpi tc-kpi--lg tc-kpi--${moneyTone(report.kpi.profitLastWeek)}`}><span className="tc-kpi__label">Lợi nhuận tuần</span><span className={`tc-kpi__value ${moneyTone(report.kpi.profitLastWeek) === 'danger' ? 'tc-delta--bad' : ''}`}><Money value={report.kpi.profitLastWeek} signed /></span></div>
      <div className="tc-kpi tc-kpi--lg"><span className="tc-kpi__label">Thị phần</span><span className="tc-kpi__value">{share(report.kpi.marketShareBps)}</span></div>
    </div>
    <div className="tc-grid tc-grid--2">
      <section id="van-de" aria-labelledby="issues-title" className="tc-stack"><h2 className="tc-card__title" id="issues-title">{report.alerts.length} vấn đề cần xử lý</h2>
        {report.alerts.length ? report.alerts.slice(0, 3).map((alert, i) => alert.kind === 'MARKET_EVENT' ? <MarketEventAlert key={`${alert.clusterId}-${alert.skuId}-${i}`} priority={i + 1} message={alert.message} targetId="report-market-news" hasNews={Boolean(report.marketNews?.length)} /> : <article className={`tc-alert tc-alert--p${i + 1}`} key={`${alert.clusterId}-${alert.skuId}-${i}`}><span className="tc-alert__prio"><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href={`#i-${['alert', 'trend', 'cash'][i]}`} /></svg>Ưu tiên {i + 1}</span><span className="tc-alert__title">{alert.message}</span><span className="tc-alert__text">{clusterName(alert.clusterId)} · {skuName(alert.skuId)}</span><span className="tc-card__sub">Trong giai đoạn Chuẩn bị tuần sau, mở DMS để xem và điều chỉnh cụm này.</span></article>) : <EmptyState title="Không có vấn đề ưu tiên" />}
      </section>
      <section aria-labelledby="opp-title" className="tc-stack"><h2 className="tc-card__title" id="opp-title">{chances.length} cơ hội</h2>
        {chances.length ? chances.map(row => <article className="tc-card tc-card--primary" key={`${row.clusterId}-${row.skuId}`}><div className="tc-card__body tc-stack tc-stack--sm"><div className="tc-row tc-row--between"><h3 className="tc-card__title">Xem giao {skuName(row.skuId)} ở {clusterName(row.clusterId)}</h3><span className="tc-badge tc-badge--info">Còn hàng trong kho</span></div><p className="tc-muted">Hết hàng {row.stockoutDays} ngày; kho DN còn {number(row.warehouseStock)} gói. Kiểm tra khả năng giao tại DMS.</p><p className="tc-card__sub">Trong giai đoạn Chuẩn bị tuần sau, mở DMS để xem và điều chỉnh cụm này.</p></div></article>) : <EmptyState title="Chưa có cơ hội từ dữ liệu tuần này" />}
      </section>
    </div>
    <NewsPanel id="report-market-news" title="Tin thị trường tuần tới" news={report.marketNews} content={content} />
    <div className="tc-layout"><div className="tc-layout__main"><section className="tc-card" aria-labelledby="stock-title"><header className="tc-card__head"><div><h2 className="tc-card__title" id="stock-title">Giao hàng, bán tại quầy và tồn theo vị trí</h2><p className="tc-card__sub">Kho là kho của bạn, được lặp lại theo SKU ở mỗi cụm và chỉ tính một lần trong tổng. Quầy là kệ các tạp hóa đối tác. Đơn vị: gói.</p></div></header><div className="tc-card__body tc-card__body--flush">
      {report.ownStockoutDays !== undefined && <div className="tc-card__body tc-stack tc-stack--sm"><p><strong>Số ngày kệ của bạn hết hàng: {report.ownStockoutDays}/7</strong></p><p className="tc-card__sub">Đếm số ngày có ít nhất một kệ của bạn hết hàng, mỗi ngày chỉ tính một lần; đối thủ NPC dùng cùng con số này để ra quyết định, khác với ngày hết hàng của thị trường ở từng dòng dưới đây.</p></div>}
      <div className="tc-hide-phone"><DataTable columns={columns} rows={rows} rowKey={rowKey} caption="Giao, bán và tồn theo cụm và SKU" /></div>
      <div className="tc-show-phone" style={{ display: 'flex', flexDirection: 'column' }}><DataTable variant="cards" columns={columns} rows={rows} rowKey={rowKey} caption="Giao, bán và tồn theo cụm và SKU" /></div>
      {example && <div className="tc-card__body tc-stack"><h3 className="tc-field__label">Số liệu tuần này · {clusterName(example.clusterId)} · {skuName(example.skuId)}</h3><div className="tc-flow" role="group" aria-label={`Số liệu tuần: giao ${number(example.delivered)} gói, quầy bán ${number(example.shelfSold)}, tồn kho doanh nghiệp ${number(example.warehouseStock)} và tồn quầy ${number(example.shelfStock)}`}><div className="tc-flow__node"><span className="tc-flow__label">Đã giao tuần này</span><span className="tc-flow__value">{number(example.delivered)}</span></div><div className="tc-flow__node"><span className="tc-flow__label">Bán tại quầy</span><span className="tc-flow__value">{number(example.shelfSold)}</span></div><div className="tc-flow__node tc-flow__node--result"><span className="tc-flow__label">Tồn cuối tuần · kho DN / quầy</span><span className="tc-flow__value">{number(example.warehouseStock)} · {number(example.shelfStock)}</span></div></div><p className="tc-card__sub">Doanh thu của bạn tính trên {number(example.delivered)} gói giao theo giá sỉ. Thị phần tính trên {number(example.shelfSold)} gói bán tại quầy theo giá kệ.</p></div>}
    </div></section>
      {report.round === 1 && report.openingGtDay1 && <OpeningGtCard opening={report.openingGtDay1} content={content} />}
    </div><aside className="tc-layout__rail" aria-label="Doanh thu và thị phần"><Card title="Doanh thu và tiền đã thu"><div className="tc-stack tc-stack--sm"><div className="tc-row tc-row--between"><span>Doanh thu (giá sỉ)</span><strong><Money value={report.revenue} /></strong></div><div className="tc-row tc-row--between"><span>Giá trị bán tại kệ</span><strong><Money value={report.shelfValueSold} /></strong></div><div className="tc-row tc-row--between"><span>Tiền đã thu</span><strong><Money value={report.cashCollected} /></strong></div><div className="tc-row tc-row--between"><span>Phải thu còn mở</span><strong><Money value={report.receivablesOpen} /></strong></div><p className="tc-card__sub">Doanh thu tính theo hàng giao giá sỉ; thị phần tính theo hàng bán tại quầy giá kệ. Phải thu còn mở chưa phải tiền mặt.</p></div></Card>
      <Card title="Đối thủ · tín hiệu công khai"><ul className="tc-stack tc-report-rivals">{rivals.map((rival, index) => <li className="tc-report-rival" key={rival.companyId}><span className={`tc-badge${index < 3 ? ` tc-badge--${['a', 'b', 'c'][index]}` : ''}`}>{rival.name}</span><span className="tc-muted">{number(rival.activeOutletCount)} điểm bán</span><strong>{sameSeat(rival) ? share(rival.marketShareBps) : 'Khác khu/ngành'}</strong></li>)}</ul>{!rivals.length && <p className="tc-muted">Chưa có tín hiệu đối thủ.</p>}</Card></aside></div>
    {latest && report.round === view.state.round && view.state.phase === 'REPORT' && view.state.round < weeks && <div className="tc-report-next"><Button variant="primary" loading={pending} onClick={() => { void advance() }}>{pending ? 'Đang chuyển tuần…' : advanced ? 'Tải lại trạng thái' : 'Tuần tiếp'}</Button></div>}
    {Boolean(error) && <ErrorState title={advanced ? 'Không thể tải trạng thái mới' : 'Không thể chuyển tuần'} text={error instanceof Error ? error.message : 'Vui lòng thử lại.'} onRetry={() => { void advance() }} />}
  </div>
}
