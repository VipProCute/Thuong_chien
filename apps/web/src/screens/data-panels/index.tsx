import { Fragment, useId, type ReactNode } from 'react'
import { MoneyVndSchema, QtySchema, ResearchHistoryRowSchema, ResearchOwnerViewSchema, TechContentSchema, TechOwnedProductSchema, type ResearchHistoryRow, type TechOwnedProduct } from '@tc/contracts'
import { Icon, KpiTile as Tile, formatVnd } from '@tc/ui'
import HistoryChart from './chart.tsx'
import type { ConfidenceLevel, DataPanel, DataPanelsProps, PanelState } from './types.ts'
import './styles.css'

export type * from './types.ts'
const n = (value: number) => value.toLocaleString('vi-VN')
const confidenceLabels = ['Chưa đủ dữ liệu', 'Chưa chắc', 'Khá chắc', 'Chắc'] as const
const capacities = [0, 4, 12, 52] as const
function DataIcon({ name }: { name: 'chip' | 'db' | 'refresh' | 'sliders' | 'ban' | 'hourglass' }) {
  const paths = { chip: 'M6 6h12v12H6zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4', db: 'M5 6v12c0 4 14 4 14 0V6M5 12c0 4 14 4 14 0', refresh: 'M20 11a8 8 0 00-14-4.5L4 9M4 4v5h5M4 13a8 8 0 0014 4.5L20 15M20 20v-5h-5', sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5h4v4h-4zM6 15h4v4H6z', ban: 'M5.6 5.6l12.8 12.8', hourglass: 'M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9' }
  return <svg className="tc-icon tc-icon--sm" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={paths[name]} />{name === 'db' && <ellipse cx="12" cy="6" rx="7" ry="3" />}{name === 'ban' && <circle cx="12" cy="12" r="9" />}</svg>
}
function Confidence({ level, coverage }: { level: ConfidenceLevel; coverage?: string }) {
  return <span className="tc-conf"><span className="tc-pips" role="img" aria-label={`${confidenceLabels[level]}, ${level} trên 3`}>{[1, 2, 3].map(i => <span key={i} className={`tc-pips__p${i <= level ? ' tc-pips__p--on' : ''}`} />)}</span>{confidenceLabels[level]}{coverage && ` · ${coverage}`}</span>
}
function Estimate() { return <span className="tc-badge tc-badge--est">ước tính</span> }
function Notice({ title, children, warn = false }: { title: string; children: ReactNode; warn?: boolean }) {
  return <div className={`tc-notice tc-notice--${warn ? 'warn' : 'info'}`} role="status"><Icon name={warn ? 'alert' : 'info'} /><div className="tc-grow"><strong className="tc-notice__title">{title}</strong><div className="tc-notice__text">{children}</div></div></div>
}
function Card({ title, sub, children, footer }: { title: string; sub: string; children: ReactNode; footer?: ReactNode }) {
  return <section className="tc-card" aria-label={title}><header className="tc-card__head"><div><h2 className="tc-card__title">{title}</h2><p className="tc-card__sub">{sub}</p></div></header><div className="tc-card__body tc-stack">{children}</div>{footer && <footer className="tc-card__foot"><span className="tc-card__sub">{footer}</span></footer>}</section>
}
function State({ title, text, loading = false, error = false, children }: { title: string; text?: string; loading?: boolean; error?: boolean; children?: ReactNode }) {
  return <div className={`tc-state${error ? ' tc-state--error' : ''}`} role={error ? 'alert' : 'status'} aria-busy={loading || undefined}>{loading ? <div className="tc-spinner" aria-hidden="true" /> : <span className="tc-state__icon"><Icon name={error ? 'alert' : 'chart'} size="lg" /></span>}<h3 className="tc-state__title">{title}</h3>{text && <p className="tc-state__text">{text}</p>}{loading && <><span className="tc-skeleton tc-skeleton--short" /><span className="tc-skeleton tc-skeleton--block" /><span className="tc-skeleton tc-skeleton--block" /></>}{children}</div>
}
function RemoteState({ state, panel, title, onRetry }: { state: PanelState; panel: DataPanel; title: string; onRetry: DataPanelsProps['onRetry'] }) {
  return state.status === 'loading' ? <State title={`Đang tải ${title}`} loading /> : <State title={`Không tải được ${title}`} error text={state.error ?? 'Sổ cái vẫn an toàn; chỉ cửa sổ xem bị lỗi. Lệnh nháp vẫn được giữ.'}><button type="button" className="tc-btn" onClick={() => onRetry(panel)}><DataIcon name="refresh" />Thử lại</button></State>
}
function Lock({ id, label, reason, onClick }: { id: string; label: string; reason?: string; onClick?: () => void }) {
  return <span className={reason ? 'tc-locked' : 'tc-data-action'}><button type="button" className="tc-btn" disabled={!!reason} aria-disabled={!!reason} aria-describedby={reason ? id : undefined} onClick={() => { if (!reason) onClick?.() }}><DataIcon name="sliders" />{label}</button>{reason && <span className="tc-locked__chip" id={id}><Icon name="lock" size="sm" />{reason}</span>}</span>
}
function packs(row: ResearchHistoryRow) {
  const total = row.sectors.reduce((sum, sector) => sum + BigInt(sector.packsSold), 0n)
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Lượng bán vượt giới hạn an toàn')
  return Number(total)
}
function validate(p: DataPanelsProps) {
  TechContentSchema.parse(p.content)
  p.products.forEach(product => TechOwnedProductSchema.parse(product))
  if (p.history) {
    ResearchOwnerViewSchema.parse(p.history)
    if (p.history.companyId !== p.companyId || (!p.live && p.history.throughRound >= p.week)) throw new Error('Lịch sử không thuộc công ty hoặc chưa đóng tuần')
  }
  if (p.previousWeek) {
    ResearchHistoryRowSchema.parse(p.previousWeek)
    if (p.previousWeek.companyId !== p.companyId || p.previousWeek.round !== (p.live?.throughRound ?? p.week - 1)) throw new Error('Kỳ trước không hợp lệ')
  }
  QtySchema.max(52).parse(p.forecast.observedWeeks)
  if (p.forecast.points.length > 3) throw new Error('Dự báo tối đa 3 tuần')
  p.forecast.points.forEach((point, i) => {
    if (point.round !== p.week + i || point.round > p.weeksTotal) throw new Error('Kỳ dự báo không hợp lệ')
    for (const value of [point.packsSold, point.lowerPacks, point.upperPacks]) QtySchema.parse(value)
    if (point.lowerPacks > point.packsSold || point.packsSold > point.upperPacks) throw new Error('Khoảng dự báo không hợp lệ')
  })
  for (const row of p.roi.rows) {
    MoneyVndSchema.parse(row.paidVnd); MoneyVndSchema.parse(row.weeklyFeeVnd)
    if (!p.products.some(product => product.productId === row.productId)) throw new Error('Thiếu công nghệ để tính hoàn vốn')
    if (row.result.kind === 'estimate' && (!Number.isFinite(row.result.weeks) || row.result.weeks < 0)) throw new Error('Hoàn vốn không hợp lệ')
  }
  if (new Set(p.products.map(product => product.productId)).size !== p.products.length) throw new Error('Công nghệ bị lặp')
  if (p.basic) { QtySchema.parse(p.basic.demandPacks); QtySchema.parse(p.basic.activeCompetitors) }
  if (p.summary) {
    QtySchema.parse(p.summary.averagePacks); QtySchema.parse(p.summary.stockouts)
    if (!Number.isFinite(p.summary.variationPercent) || p.summary.variationPercent < 0) throw new Error('Dao động không hợp lệ')
  }
  for (const row of [...p.diagnoses.rows, ...p.roi.rows]) {
    if (row.confidence !== null && (!Number.isInteger(row.confidence) || row.confidence < 0 || row.confidence > 3)) throw new Error('Tin cậy không hợp lệ')
  }
  for (const row of p.roi.rows) if (row.result.kind === 'waiting') QtySchema.max(3).parse(row.result.observedWeeks)
}
export default function DataPanels(p: DataPanelsProps) {
  const id = useId()
  try { validate(p) } catch {
    return <div className="tc-data-screen"><State title="Dữ liệu không hợp lệ" error text="Không hiển thị số liệu chưa xác thực. Sổ cái và lệnh nháp vẫn được giữ."><button type="button" className="tc-btn" onClick={() => p.onRetry('history')}>Thử lại</button></State></div>
  }
  const equipped = (family: TechOwnedProduct['familyId']) => p.products.find(product => product.familyId === family && product.equipped && (product.suspendedFromWeek === null || product.suspendedFromWeek > p.week))
  const dwh = equipped('dwh'), bi = equipped('bi'), ai = equipped('ai_forecast')
  const cap = p.live?.windowWeeks ?? capacities[dwh?.stars ?? 0]
  const windowAllowed = p.selectedWindow <= cap
  const rows = p.selectedWindow === 0 ? (p.previousWeek ? [p.previousWeek] : []) : (p.history?.history ?? []).filter(row => row.round > (p.history?.throughRound ?? 0) - p.selectedWindow)
  const throughRound = p.live?.throughRound ?? (p.selectedWindow === 0 ? p.previousWeek?.round ?? p.week - 1 : p.history?.throughRound ?? p.week - 1)
  let chartRows: Array<{ round: number; packsSold: number }>
  try { chartRows = rows.map(row => ({ round: row.round, packsSold: packs(row) })) } catch {
    return <div className="tc-data-screen"><State title="Lượng bán vượt giới hạn an toàn" error><button type="button" className="tc-btn" onClick={() => p.onRetry('history')}>Thử lại</button></State></div>
  }
  const forecastReason = !dwh ? 'Cần DWH đang trang bị' : !ai ? 'Cần AI Forecast đang trang bị' : p.forecast.observedWeeks < 4 ? `Cần 4 tuần dữ liệu · còn ${4 - p.forecast.observedWeeks} tuần` : undefined
  const points = !forecastReason && p.forecast.status === 'ready' ? p.forecast.points : []
  const effect = (family: TechOwnedProduct['familyId'], metric: 'forecast_error' | 'diagnosis') => {
    const product = equipped(family), content = p.content.families.find(f => f.id === family)
    return product && content?.kind === 'PASSIVE' ? content.stars[product.stars - 1].effects.find(e => e.metric === metric)?.value : undefined
  }
  const reduction = p.live ? p.live.forecastReductionBps ?? undefined : effect('ai_forecast', 'forecast_error')
  const diagnosisLevel = p.live?.diagnosisLevel ?? effect('bi', 'diagnosis') ?? 0
  const productName = (product: TechOwnedProduct) => `${p.content.families.find(f => f.id === product.familyId)?.name ?? 'Công nghệ'} · ${p.content.vendors.find(v => v.id === product.vendorId)?.publicName ?? 'Chưa có tên công khai'} ${'★'.repeat(product.stars)}`
  const shopButton = <button type="button" className="tc-btn tc-btn--ghost" disabled={!p.onOpenShop} onClick={p.onOpenShop}><DataIcon name="chip" />Mở Shop công nghệ</button>
  const prerequisites = <ul className="tc-prereq" aria-label="Điều kiện dự báo">{[{ ok: !!dwh, label: 'DWH đang trang bị', value: dwh ? `${dwh.stars}★` : 'chưa có' }, { ok: !!ai, label: 'AI Forecast đang trang bị', value: ai ? `${ai.stars}★` : 'chưa có' }, { ok: p.forecast.observedWeeks >= 4, label: 'Cần 4 tuần dữ liệu', value: `${p.forecast.observedWeeks < 4 ? 'mới có ' : ''}${p.forecast.observedWeeks}/4 tuần`, wait: true }].map(item => <li key={item.label}><span className={`tc-prereq__${item.ok ? 'ok' : item.wait ? 'wait' : 'no'}`}><Icon name={item.ok ? 'check' : item.wait ? 'clock' : 'close'} size="sm" /></span><span>{item.label}</span><span className="tc-card__sub">{item.value}</span></li>)}</ul>
  return <div className="tc-data-screen tc-stack">
    <div className="tc-page__head"><div><h1 className="tc-page__title">{p.app ?? 'DMS'} · Dữ liệu và dự báo</h1><p className="tc-page__sub">DWH, BI và Forecast nằm ngay trong DMS, ERP, HRMS. Chỉ dùng dữ liệu công ty bạn và thông tin công khai; không có thông tin ngầm.</p></div>{shopButton}</div>
    <div className="tc-grid tc-grid--3">
      <Tile label={dwh ? productName(dwh) : 'DWH · chưa trang bị'} value={cap > 1 ? `Lịch sử ${cap} tuần` : p.live?.windowWeeks === 0 ? 'Chưa có cửa sổ lịch sử' : 'Kỳ trước miễn phí'} hint="Giữ 4 / 12 / 52 tuần theo 1 / 2 / 3★. Tháo ra chỉ thu hẹp truy vấn, không xóa sổ cái." />
      <Tile label={bi ? productName(bi) : 'BI · chưa trang bị'} value={`Chẩn đoán mức ${diagnosisLevel}/3${p.live ? ' · cấu hình' : ''}`} hint="Cảnh báo điểm nghẽn tự động. Mức 3 cần BI 3★." />
      <Tile label={ai ? productName(ai) : 'AI Forecast · chưa trang bị'} value={reduction === undefined ? 'Chưa có dự báo' : `Sai số −${n(reduction / 100)}%${p.live ? ' · cấu hình' : ''}`} hint="Cần DWH đang trang bị và 4 tuần dữ liệu." />
    </div>
    {p.live && <Notice title="Chỉ dùng dữ liệu đã quan sát">Mức BI và giảm sai số là cấu hình công nghệ đang trang bị, không phải kết quả đo được. Hiệu lực còn phụ thuộc điều kiện sử dụng; không tự tính dự báo hay suy đoán nguyên nhân.</Notice>}
    <div className="tc-layout tc-layout--wide-rail"><div className="tc-layout__main">
      <Card title="Lịch sử của bạn" sub="Chỉ dữ liệu của công ty bạn. Không có số liệu riêng của đối thủ ngoài thông tin công khai.">
        <fieldset className="tc-field tc-data-window"><legend className="tc-field__label">Cửa sổ xem</legend><div className="tc-segmented tc-segmented--block">
          {capacities.map((window, star) => <label key={window} className={`tc-data-radio${window > cap ? ' tc-data-radio--locked' : ''}`}><input type="radio" name={`${id}-window`} value={window} checked={p.selectedWindow === window} disabled={window > cap} aria-describedby={`${id}-window-${window}`} onChange={() => { if (window <= cap) p.onWindowChange(window) }} /><span className="tc-segmented__btn" aria-disabled={window > cap} aria-checked={p.selectedWindow === window}>{window > cap && <Icon name="lock" size="sm" />}{window === 0 ? 'Kỳ trước' : `${window} tuần`}<span className="tc-segmented__sub" id={`${id}-window-${window}`}>{star === 0 ? 'miễn phí' : `${window > cap ? 'Cần ' : ''}DWH ${star}★`}</span></span></label>)}
        </div><span className="tc-field__hint">{p.live ? `Dữ liệu đã đóng đến tuần ${throughRound}` : `Tuần ${p.week} đang chuẩn bị`}; có {windowAllowed ? rows.length : 0}/{p.selectedWindow || 1} tuần đã đóng trong cửa sổ. Cửa sổ 52 tuần cần DWH 3★.</span></fieldset>
        {!windowAllowed ? <Notice title="Cửa sổ lịch sử đã khóa">DWH đã thay đổi. Chọn cửa sổ đang mở; sổ cái không bị xóa.</Notice> : p.historyState.status !== 'ready' ? <RemoteState state={p.historyState} panel="history" title={`lịch sử ${p.selectedWindow || 1} tuần`} onRetry={p.onRetry} /> : <>
          {rows.length === 0 ? <State title={p.live && throughRound > 0 ? 'Chưa có dữ liệu trong cửa sổ này' : 'Chưa có tuần nào đã đóng'} text={p.live ? (p.live.windowWeeks === 0 ? 'Máy chủ chưa cấp cửa sổ lịch sử. Không dùng dữ liệu cũ hay dữ liệu minh họa thay thế.' : 'Chỉ hiển thị các tuần máy chủ cung cấp; tuần thiếu dữ liệu không được thay bằng số 0.') : 'Biểu đồ xuất hiện sau khi hết tuần đầu tiên. Bạn vẫn xem được cầu ước tính kỳ trước.'} /> : <>
            <HistoryChart windowWeeks={p.selectedWindow} throughRound={throughRound} rows={chartRows} forecast={points} />
            <div className="tc-chart-key"><span><svg viewBox="0 0 28 12" aria-hidden="true"><line className="tc-chart__line" x1="2" x2="26" y1="6" y2="6" /><circle className="tc-chart__dot" cx="14" cy="6" r="4" /></svg>Đã xảy ra (của bạn)</span>{points.length > 0 && <><span><svg viewBox="0 0 28 12" aria-hidden="true"><line className="tc-chart__fc" x1="2" x2="26" y1="6" y2="6" /><path className="tc-chart__fdot" d="M14 1l5 5-5 5-5-5z" /></svg>Dự báo</span><span><svg viewBox="0 0 28 12" aria-hidden="true"><rect className="tc-chart__band" x="2" y="1" width="24" height="10" /></svg>Khoảng dự báo (rộng dần theo thời gian)</span></>}<span><svg viewBox="0 0 28 12" aria-hidden="true"><rect className="tc-chart__gap" x="2" y="1" width="24" height="10" /></svg>Chưa có dữ liệu</span></div>
            {p.selectedWindow !== 0 && p.summary && <div className="tc-grid tc-grid--3 tc-grid--sm"><Tile label="Trung bình 4 tuần" value={`${n(p.summary.averagePacks)} gói`} hint={p.summary.averagePeriod} /><Tile label="Dao động" value={`±${n(p.summary.variationPercent)}%`} hint={p.summary.variationPeriod} /><Tile label="Lần hết hàng" value={`${n(p.summary.stockouts)} lần`} hint={p.summary.stockoutPeriod} /></div>}
            <details onToggle={p.onHistoryTableToggle ? event => p.onHistoryTableToggle?.(event.currentTarget.open) : undefined}><summary className="tc-btn tc-btn--ghost tc-btn--sm"><Icon name="chevron" size="sm" />Xem bảng số liệu</summary><div className="tc-table-wrap"><table className="tc-table tc-table--compact tc-table--stack"><caption className="tc-sr-only">Lượng bán theo tuần</caption><thead><tr><th scope="col">Tuần</th><th scope="col" className="tc-num">Lượng bán</th><th scope="col">Loại</th></tr></thead><tbody>{chartRows.map(row => <tr key={row.round}><td>Tuần {row.round}</td><td className="tc-num" data-label="Lượng bán">{n(row.packsSold)} gói</td><td data-label="Loại">Đã xảy ra</td></tr>)}{points.map(point => <tr key={`fc-${point.round}`}><td>Tuần {point.round}</td><td className="tc-num" data-label="Lượng bán">{n(point.packsSold)} gói ({n(point.lowerPacks)} – {n(point.upperPacks)})</td><td data-label="Loại">Dự báo · ước tính</td></tr>)}</tbody></table></div></details>
          </>}
          {p.selectedWindow === 0 && <>{p.basic && <div className="tc-grid tc-grid--3 tc-grid--sm"><Tile label="Cầu ước tính kỳ trước" value={`${n(p.basic.demandPacks)} gói`} hint="miễn phí" /><Tile label="Đối thủ đang hoạt động" value={p.basic.activeCompetitors} hint="miễn phí" /><Tile label="Giá quan sát kỳ trước" value={p.basic.priceRange} hint="so với giá tham chiếu" /></div>}<Notice title="Dữ liệu cơ bản luôn miễn phí">DWH mở lịch sử sâu 4/12/52 tuần. Không mua DWH vẫn chơi đủ.{!dwh && <div className="tc-notice__acts">{shopButton}</div>}</Notice></>}
        </>}
      </Card>
    </div><aside className="tc-layout__rail" aria-label="Chẩn đoán và dự báo">
      <Card title="Dự báo của AI Forecast" sub="Chỉ dựa trên điều đã quan sát và sai số mô phỏng, không đọc kết quả tương lai.">
        {!p.products.some(product => product.familyId === 'ai_forecast') ? <State title="Bạn chưa sở hữu AI Forecast" text="Forecast là công nghệ tier 4, chưa chắc xuất hiện ở shop. Lịch sử và chẩn đoán vẫn dùng được.">{shopButton}</State> : <>
          {(forecastReason || p.forecast.status !== 'ready' || points.length === 0) && prerequisites}
          {forecastReason ? <>{p.forecast.observedWeeks < 4 && <div className="tc-bar" role="progressbar" aria-label="Dữ liệu dự báo" aria-valuenow={p.forecast.observedWeeks} aria-valuemin={0} aria-valuemax={4} aria-valuetext={`${p.forecast.observedWeeks} trên 4 tuần dữ liệu`}><span className="tc-bar__fill tc-bar__fill--warn" style={{ width: `${p.forecast.observedWeeks / 4 * 100}%` }} /></div>}<Lock id={`${id}-forecast`} label="Xem dự báo" reason={forecastReason} /><p className="tc-card__sub">{p.live ? 'Chưa đủ điều kiện sử dụng. Máy chủ chưa cung cấp dự báo; không tự tạo ước tính thay thế.' : 'Dự báo sẽ tự mở khi đủ. Số trên màn hình không bao giờ là số bịa.'}</p>{!dwh && shopButton}</> : p.forecast.status !== 'ready' ? <RemoteState state={p.forecast} panel="forecast" title="dự báo" onRetry={p.onRetry} /> : points.length === 0 ? <State title="Chưa có dự báo" text={p.live ? 'Máy chủ chưa cung cấp dự báo hoặc khoảng dự báo. Đủ điều kiện không có nghĩa là đã có kết quả; không tự kéo dài đường lịch sử.' : 'Chưa có ước tính từ dữ liệu quan sát.'} /> : <>
            <div className="tc-fc-big"><span className="tc-fc-big__v">{n(points[0]!.packsSold)} gói</span><span className="tc-fc-big__r">tuần {points[0]!.round} · khoảng {n(points[0]!.lowerPacks)} – {n(points[0]!.upperPacks)}</span><Estimate /></div>
            <dl className="tc-kv tc-kv--sm tc-kv--rows">{points.slice(1).map(point => <Fragment key={point.round}><dt>Tuần {point.round}</dt><dd>{n(point.packsSold)} · khoảng {n(point.lowerPacks)} – {n(point.upperPacks)}</dd></Fragment>)}<dt>Giảm sai số</dt><dd>{reduction === undefined ? 'Chưa đo được' : `${n(reduction / 100)}% (Forecast ${ai?.stars}★)`}</dd></dl>
            {prerequisites}<p className="tc-card__sub">Khoảng dự báo rộng dần theo thời gian. Dự báo xa hơn kém chắc hơn; đây là ước tính, không phải lời hứa.</p>
          </>}
          {p.live?.vendorEffects.map((effect, index) => <p className="tc-card__sub" key={index}>Hiệu ứng nhóm {effect.name}: giảm {n(effect.reductionBps / 100)}% sai số còn lại theo dữ liệu máy chủ; không phải cộng trực tiếp vào phần trăm cấu hình.</p>)}
          {p.forecast.vendorNotice && <Notice title={p.forecast.vendorNotice.title} warn>{p.forecast.vendorNotice.text}</Notice>}
        </>}
      </Card>
      <Card title="Chẩn đoán của BI" sub={`Mức ${diagnosisLevel}/3${p.live ? ' theo cấu hình' : ''}. Mỗi kết luận ghi rõ dựa trên bao nhiêu dữ liệu; chưa đủ thì nói chưa đủ.`}>
        {!bi ? <><Lock id={`${id}-bi`} label="Xem chẩn đoán" reason="Cần BI 1★ đang trang bị" /><p className="tc-card__sub">Không có BI thì DMS vẫn hiện cảnh báo cơ bản, không có phân tích nguyên nhân.</p></> : p.diagnoses.status !== 'ready' ? <RemoteState state={p.diagnoses} panel="diagnoses" title="chẩn đoán" onRetry={p.onRetry} /> : p.live || p.diagnoses.rows.length === 0 ? <><State title="Chưa có kết luận BI" text={p.live ? `Máy chủ cung cấp ${p.forecast.observedWeeks} tuần quan sát, nhưng chưa cung cấp kết luận BI hoặc bằng chứng chẩn đoán. Không suy đoán nguyên nhân từ cấu hình công nghệ.` : 'Chưa có kết luận hoặc bằng chứng chẩn đoán. Không suy đoán nguyên nhân khi chưa có dữ liệu.'} /><Lock id={`${id}-deep`} label="Phân tích sâu nguyên nhân" reason={diagnosisLevel < 3 ? `Cần BI 3★ (đang mức ${diagnosisLevel})` : 'Máy chủ chưa cung cấp phân tích sâu'} /></> : <>
          {p.diagnoses.rows.map(row => <article className={`tc-diag${row.confidence === 0 ? ' tc-diag--none' : ''}`} key={row.id}><div className="tc-diag__top"><strong className="tc-diag__title">{row.title}</strong><Confidence level={row.confidence} coverage={row.coverage} /></div><p>{row.explanation}</p><p className="tc-diag__ev"><DataIcon name="db" /> Dựa trên: {row.evidence}</p>{'action' in row && row.action && <span className={!p.onDiagnosisAction ? 'tc-locked' : 'tc-data-action'}><button type="button" className="tc-btn tc-btn--sm" disabled={!p.onDiagnosisAction} aria-disabled={!p.onDiagnosisAction} aria-describedby={!p.onDiagnosisAction ? `${id}-action-${row.id}` : undefined} onClick={() => p.onDiagnosisAction?.({ diagnosisId: row.id, target: row.action!.target })}><Icon name={row.action.target === 'delivery' ? 'truck' : 'store'} size="sm" />{row.action.label}</button>{!p.onDiagnosisAction && <span className="tc-locked__chip" id={`${id}-action-${row.id}`}>Chưa có điều hướng cho chẩn đoán này</span>}</span>}</article>)}
          <Lock id={`${id}-deep`} label="Phân tích sâu nguyên nhân" reason={bi.stars < 3 ? `Cần BI 3★ (đang ${bi.stars}★)` : !p.onAnalyze ? 'Máy chủ chưa cung cấp phân tích sâu' : undefined} onClick={() => p.onAnalyze?.()} />
          <Notice title="BI không đoán điều nó không thấy">Chẩn đoán chỉ dùng dữ liệu hiện có và thông tin công khai. Nó không biết kế hoạch của đối thủ hay kết quả ngẫu nhiên sắp tới.</Notice>
        </>}
      </Card>
    </aside></div>
    <Card title="Hoàn vốn công nghệ" sub={p.live ? 'Chi phí mua và phí niêm yết từ công nghệ của bạn. Lợi ích và hoàn vốn chưa có số đo từ máy chủ.' : 'Tính từ 4 tuần gần nhất của bạn. Con số nào chưa đo được thì ghi chưa đo được.'} footer={p.live ? 'Không suy ra lợi ích hoặc hoàn vốn từ hệ số công nghệ. Không có số đo thì ghi chưa đo được.' : 'Cửa sổ tính 4 tuần cố định; có thể đổi khi cân bằng. Mỗi giá trị gắn nhãn ước tính là tính toán từ dữ liệu của bạn.'}>
      {p.roi.status !== 'ready' ? <RemoteState state={p.roi} panel="roi" title="hoàn vốn" onRetry={p.onRetry} /> : p.roi.rows.length === 0 ? <State title="Chưa có công nghệ nào để tính" text={p.live ? 'Chưa có công nghệ đang trang bị trong dữ liệu máy chủ. Không có lợi ích hoặc hoàn vốn đo được để hiển thị.' : 'Mua công nghệ ở Shop, sau 4 tuần bạn sẽ thấy hoàn vốn ước tính ở đây.'}>{shopButton}</State> : <>
        <div className="tc-table-wrap"><table className="tc-table tc-table--stack"><caption className="tc-sr-only">Hoàn vốn công nghệ đang trang bị</caption><thead><tr>{['Công nghệ', 'Đã bỏ ra', 'Phí/tuần', 'Lợi ích đo được', 'Hoàn vốn', 'Tin cậy'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{p.roi.rows.map(row => <tr key={row.productId}><td className="tc-table__sku">{productName(p.products.find(product => product.productId === row.productId)!)}</td><td className="tc-num" data-label="Đã bỏ ra">{formatVnd(row.paidVnd)}</td><td className="tc-num" data-label="Phí/tuần">{formatVnd(row.weeklyFeeVnd)}</td><td data-label="Lợi ích">{row.result.kind === 'waiting' ? 'Chưa đủ 4 tuần sau trang bị' : row.benefit} {row.result.kind === 'estimate' && <Estimate />}</td><td className="tc-num" data-label="Hoàn vốn">{row.result.kind === 'estimate' ? <>≈ {n(row.result.weeks)} tuần <Estimate /></> : <span className="tc-badge"><DataIcon name={row.result.kind === 'unmeasurable' ? 'ban' : 'hourglass'} />{row.result.kind === 'unmeasurable' ? 'Không đo được' : row.result.kind === 'unmeasured' ? 'Chưa đo được' : `— chưa đủ 4 tuần (${row.result.observedWeeks}/4)`}</span>}</td><td data-label="Tin cậy">{row.confidence === null ? '—' : <Confidence level={row.confidence} />}</td></tr>)}</tbody></table></div>
        {p.roi.rows.filter(row => row.result.kind === 'waiting').map(row => <div key={row.productId} className="tc-payback tc-payback--none" role="group" aria-label="Chưa đủ dữ liệu"><span className="tc-payback__value">— <small>chưa đủ 4 tuần</small></span><span className="tc-payback__verdict"><Icon name="info" size="sm" />{productName(p.products.find(product => product.productId === row.productId)!)} mới trang bị {row.result.kind === 'waiting' ? row.result.observedWeeks : 0} tuần. Hoàn vốn ước tính chỉ hiện khi có 4 tuần sau trang bị.</span></div>)}
        {p.roi.note && <div className="tc-payback tc-payback--none" role="group" aria-label="Lưu ý hoàn vốn"><span className="tc-payback__verdict"><Icon name="info" size="sm" />{p.roi.note}</span></div>}
        <button type="button" className="tc-btn tc-btn--ghost tc-btn--sm" disabled={!p.onOpenEffects} onClick={p.onOpenEffects}><DataIcon name="chip" />Xem tác động từng công nghệ</button>
      </>}
    </Card>
  </div>
}
