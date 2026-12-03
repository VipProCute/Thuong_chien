import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { SectorSwitchQuote } from '@tc/contracts'
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, Money, formatVnd } from '@tc/ui'
import type { SectorSwitchProps } from '../../api/sector-switch.ts'
import { quoteReasons, sectorImpact, sectorName, sectorReportNews, simulationDate, storageLabels } from './selectors.ts'
import './styles.css'

function Icon({ name }: { name: string }) {
  return <svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href={`#i-${name}`} /></svg>
}
const draftNote = 'Chỉ là bản nháp: hủy được đến khi bấm Sẵn sàng. Sau khi chốt, phí tính một lần.'
const amount = (value: number | null) => value === null ? 'Vượt giới hạn hiển thị' : formatVnd(value)

export function SectorSwitchStatus(p: SectorSwitchProps) {
  if (!p.owner) return null
  const project = p.owner.sector.activeProject
  const preparationDays = project ? project.readyDay - project.committedDay : 0
  const elapsedDays = project ? Math.max(0, p.owner.day - project.committedDay) : 0
  const progress = preparationDays > 0 ? Math.min(100, elapsedDays / preparationDays * 100) : 100
  const news = sectorReportNews(p.report)
  return <div className="tc-sector-switch tc-sector-status">
    {project && <section className="tcb-banner" aria-label="Đang chuyển ngành">
      <Badge tone="warn"><Icon name="clock" />Đang chuyển</Badge><div className="tcb-banner__main">
        <div className="tcb-banner__title">{sectorName(p.content, project.fromCategoryId)} → {sectorName(p.content, project.toCategoryId)}</div>
        <div className="tcb-banner__text">Bắt đầu {simulationDate(project.committedDay)}. Sẵn sàng sớm nhất: {simulationDate(project.readyDay)}. Đã trả <Money value={project.chargedFeeVnd} />.</div>
        <p className="tcb-banner__text">{p.owner.day < project.readyDay ? `Còn ${project.readyDay - p.owner.day} ngày chuẩn bị. Không bán ngành mới trong thời gian này.` : 'Đã đến ngày dự kiến; đang chờ máy chủ xác nhận đủ hàng, bảo quản và điểm bán.'} Kệ cũ vẫn bán nốt. Không thể hủy hoặc hoàn phí sau khi chốt.</p>
        <div className="tc-sector-progress" tabIndex={0} role="meter" aria-label="Số ngày chuẩn bị đã qua"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}
          aria-valuetext={`${elapsedDays} ngày kể từ khi bắt đầu`}>
          <div className="tc-bar"><span className="tc-bar__fill" style={{ width: `${progress}%` }} /></div>
          <span className="tc-sector-progress__tip">Ngày hiện tại: {p.owner.day} · bắt đầu: {project.committedDay} · sớm nhất: {project.readyDay}</span>
        </div>
      </div>
    </section>}
    {p.owner.sector.lastCompletedDay !== null && !project && <p className="tcb-note"><Icon name="check" /> Đã hoàn tất chuyển ngành vào {simulationDate(p.owner.sector.lastCompletedDay)}. Ngành hiện tại: {sectorName(p.content, p.owner.sector.currentCategoryId)}. Chuyển tiếp sớm nhất sau 14 ngày kể từ ngày hoàn tất.</p>}
    {news.length > 0 && <Card title={`Báo cáo tuần ${p.report!.round} · Chuyển ngành`}><ul className="tcb-reasons">{news.map(row => <li key={row.id} className={row.kind === 'WARNING' ? 'tcb-reason' : 'tcb-note'}>{row.kind === 'WARNING' && <span className="tcb-reason__icon"><Icon name="alert" /></span>}<div><strong>{row.name}</strong><p>{row.text}</p></div></li>)}</ul></Card>}
  </div>
}

function Rejections({ p, targetId }: { p: SectorSwitchProps; targetId?: string }) {
  return <>{p.rejections.filter(row => targetId === undefined || (row.command.type === 'SWITCH_SECTOR' && row.command.targetCategoryId === targetId)).map((row, index) =>
    <p className="tcb-note tcb-note--danger" role="alert" key={index}><Icon name="alert" /> Máy chủ từ chối · {row.command.type === 'SWITCH_SECTOR' ? sectorName(p.content, row.command.targetCategoryId) : ''}: {row.reason}</p>)}</>
}

function Impacts({ p, quote }: { p: SectorSwitchProps; quote: SectorSwitchQuote }) {
  const impact = sectorImpact(p.state, p.content, p.owner!)
  const rule = p.content.sector?.rules.find(row => row.kind === quote.kind)
  const rows: Array<{ icon: string; label: string; text: ReactNode; badge: string; warn?: boolean }> = [
    { icon: 'box', label: 'Tồn kho cũ', text: <>{impact.packs === null ? 'Vượt giới hạn hiển thị' : impact.packs.toLocaleString('vi-VN')} gói trong kho và trên kệ GT. Lô cũ giữ ngành, hạn dùng và giá vốn; vẫn bán nốt theo nhu cầu thực, không tự thanh lý hay tạo tiền.</>, badge: 'Bán nốt', warn: true },
    { icon: 'truck', label: 'Đơn đặt hàng (PO)', text: <>{impact.purchaseOrders} PO đã ký vẫn được nhận và thanh toán; đơn GT và giao/hoàn hàng online vẫn tiếp tục. Từ lệnh chuyển trở đi, đặt mới và auto-PO chỉ theo ngành đích. Thứ tự lệnh trong nháp có ý nghĩa.</>, badge: 'Giữ nguyên' },
    { icon: 'cash', label: 'Công nợ và phải thu', text: <>Phải trả {amount(impact.payableVnd)}, phải thu {amount(impact.receivableVnd)} vẫn đến hạn như cũ. Chuyển ngành không xóa nợ, khoản vay hoặc lãi vay.</>, badge: 'Giữ nguyên' },
    { icon: 'store', label: 'Điểm bán, kho, đại lý', text: <>Giữ {impact.outlets} quan hệ điểm bán, kho, tài sản, đối tác và hợp đồng thuê. Ngành mới cần bảo quản và điểm bán phù hợp; mọi cửa hàng đã ký chưa đóng phải hỗ trợ ngành đích. Không có tùy chọn mua tủ trong Beta.</>, badge: 'Cần phù hợp', warn: true },
    { icon: 'users', label: 'Nhân sự', text: <>{impact.staff} người ở lại. Lương và cam kết nhân sự không đổi. Đào tạo nằm trong phí chuyển.</>, badge: 'Giữ nguyên' },
    { icon: 'chart', label: 'Công nghệ và sao', text: 'DMS, ERP, HRMS và mọi license giữ nguyên, kể cả sao và nghĩa vụ thanh toán. Chuyển ngành không tự mở thêm quyền công nghệ.', badge: 'Giữ nguyên' },
    { icon: 'trend', label: 'Uy tín với người mua', text: <>Uy tín ngành mới do máy chủ xác định{rule ? `, tối đa ${rule.recognitionTransferCapBps / 100}% uy tín ngành cũ × độ phù hợp vùng` : ''}. Quay lại ngành cũ dùng mức đã suy giảm theo thời gian.</>, badge: 'Thay đổi', warn: true },
  ]
  return <ul className="tcb-impact" aria-label="Điều gì xảy ra với từng phần">{rows.map(row => <li className="tcb-impact__row" key={row.label}>
    <span className="tcb-impact__icon"><Icon name={row.icon} /></span><span className="tcb-impact__label">{row.label}</span><span className="tcb-impact__text">{row.text}</span><Badge tone={row.warn ? 'warn' : 'ok'}>{row.badge}</Badge>
  </li>)}</ul>
}

export function SectorSwitchDialog({ p, targetId, onClose }: { p: SectorSwitchProps; targetId: string; onClose(): void }) {
  const id = useId()
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const node = dialog.current
    if (!node) return
    const background: HTMLElement[] = []
    for (let branch: HTMLElement = node; branch.parentElement; branch = branch.parentElement) {
      for (const sibling of branch.parentElement.children) {
        if (sibling !== branch && sibling instanceof HTMLElement && !sibling.inert) { sibling.inert = true; background.push(sibling) }
      }
    }
    const keepFocus = (event: FocusEvent) => { if (!node.contains(event.target as Node)) node.focus() }
    node.focus()
    document.addEventListener('focusin', keepFocus)
    return () => {
      document.removeEventListener('focusin', keepFocus)
      background.forEach(element => { element.inert = false })
      if (previous?.isConnected) previous.focus()
    }
  }, [])
  const target = p.targets.find(row => row.category.id === targetId)
  const quote = target?.quote
  const reasons = quote && p.owner ? quoteReasons(quote, p.owner) : [target?.reason || 'Dự toán không còn trong trạng thái máy chủ. Tải lại để thử lại.']
  const disabledReason = p.disabledReason || target?.reason || (!quote ? reasons.join(' ') : undefined)
  const note = disabledReason || draftNote
  const costs = quote ? [
    ['Phí khảo sát, đào tạo, tái bố trí', quote.switchFeeVnd], ['Tái bố trí, thiết bị (dự toán)', quote.refitVnd],
    ['Bảo quản (dự toán)', quote.storageVnd], ['Tồn ngành mới mở bán (vốn lưu động)', quote.openingStockVnd], ['Vận hành 2 tuần (dự toán)', quote.twoWeekOperatingVnd],
  ] as const : []
  return <div className="tcb-overlay tc-sector-overlay"><div className="tcb-dialog tc-sector-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1}
    onKeyDownCapture={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose() } }}
    onKeyDown={event => {
      event.stopPropagation()
      if (event.key === 'Enter' && event.target === event.currentTarget) event.preventDefault()
      if (event.key !== 'Tab') return
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex], [contenteditable="true"]'))
        .filter(item => item.tabIndex >= 0 && !item.matches(':disabled') && item.getClientRects().length > 0)
      const first = items[0], last = items[items.length - 1]
      if (!items.includes(document.activeElement as HTMLElement)) { event.preventDefault(); (event.shiftKey ? last : first)?.focus() }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }}>
    <header className="tcb-dialog__head"><div><h2 className="tcb-dialog__title" id={`${id}-title`}>{reasons.length ? 'Chưa thể chuyển ngành' : 'Chuyển ngành: dự toán'}</h2>
      <div className="tcb-dialog__route"><Badge>{p.owner ? sectorName(p.content, p.owner.sector.currentCategoryId) : 'Ngành hiện tại'}</Badge><Icon name="arrow" /><Badge tone="primary">{sectorName(p.content, targetId)}</Badge>
        {quote && <Badge tone={quote.kind === 'NEAR' ? 'ok' : 'warn'}><Icon name={quote.kind === 'NEAR' ? 'check' : 'alert'} />Chuyển {quote.kind === 'NEAR' ? 'gần' : 'xa'}</Badge>}</div>
    </div><Button size="icon" variant="plain" onClick={onClose} aria-label="Đóng hộp thoại"><Icon name="close" /></Button></header>
    <div className="tcb-dialog__body">
      {p.pending && <LoadingState title="Đang tính dự toán" />}
      {p.error && <ErrorState title="Không tính được dự toán" text={p.error} onRetry={p.onRetry} />}
      <Rejections p={p} targetId={targetId} />
      {reasons.length > 0 && <section className="tcb-sec"><h3 className="tcb-sec__title">Vì sao</h3><ul className="tcb-reasons">{reasons.map(reason => <li className="tcb-reason" key={reason}><span className="tcb-reason__icon"><Icon name="lock" /></span><div><p className="tcb-reason__title">{reason}</p><p className="tcb-reason__text">Trong lúc chờ bạn vẫn có thể ở lại và chỉnh giá, vùng, kênh theo quyền DMS hiện tại.</p></div></li>)}</ul></section>}
      {quote && p.owner && <>
        <p className="tcb-note">Phân loại gần/xa và số tiền do máy chủ báo. Chuẩn bị {quote.readyDay - p.owner.day} ngày. Tái bố trí, bảo quản và tồn mở bán là dự toán riêng, không tự mua hoặc trừ lần hai khi chốt.</p>
        <section className="tcb-sec" aria-labelledby={`${id}-costs`}><h3 className="tcb-sec__title" id={`${id}-costs`}>Chi phí và vốn cần</h3><dl className="tcb-costs">{costs.map(([label, value], index) => <Fragment key={label}><dt>{label}{index === 0 && <small>Tính một lần khi chốt tuần, không hoàn lại</small>}</dt><dd><Money value={value} /></dd></Fragment>)}
          <dt className="tcb-costs__total">Tiền cần trong 2 tuần</dt><dd className="tcb-costs__total"><Money value={quote.twoWeekCashRequiredVnd} /></dd></dl>
          <div className={`tcb-cashbar${quote.blockers.includes('INSUFFICIENT_CASH') ? ' tcb-cashbar--short' : ''}`}><span>Tiền mặt hiện có <b><Money value={p.state.company.cash} /></b></span><span>Chỉ phí chuyển được tính khi chốt; máy chủ kiểm tra vốn khả dụng sau các nghĩa vụ và lệnh đứng trước.</span></div>
          {quote.blockers.includes('INSUFFICIENT_CASH') && <p className="tcb-note tcb-note--warn"><Icon name="alert" /> Không đủ vốn theo dự toán 2 tuần. Đây là cảnh báo, không tự chặn nếu vẫn đủ phí chuyển. Máy chủ xác thực khi lưu nháp.</p>}
        </section>
        <section className="tcb-sec" aria-labelledby={`${id}-time`}><h3 className="tcb-sec__title" id={`${id}-time`}>Thời gian không bán ngành mới</h3><p className="tcb-sec__sub">Ngành cũ không ngừng bán hoàn toàn. Ngày sẵn sàng là sớm nhất, không phải cam kết mở bán.</p><ol className="tcb-steps" aria-label="Các mốc thời gian">
          <li className="tcb-step"><span className="tcb-step__wk">{simulationDate(p.owner.day)} · chốt kế hoạch</span><span className="tcb-step__t">Trừ phí <Money value={quote.switchFeeVnd} /></span><span>Ngừng đặt mới ngành cũ, kể cả auto-PO, từ vị trí lệnh chuyển.</span></li>
          <li className="tcb-step tcb-step--dead"><span className="tcb-step__wk">Chuẩn bị {quote.readyDay - p.owner.day} ngày</span><span className="tcb-step__t">Không bán ngành mới</span><span>Kệ cũ bán nốt, đặt trước hàng mới theo ETA và vốn.</span></li>
          <li className="tcb-step tcb-step--go"><span className="tcb-step__wk">{simulationDate(quote.readyDay)} · sớm nhất</span><span className="tcb-step__t">Mở bán ngành mới</span><span>Chỉ khi đủ hàng đã nhận, bảo quản và điểm bán. Thiếu điều kiện sẽ chậm hơn, không tính lại phí.</span></li>
          <li className="tcb-step tcb-step--wait"><span className="tcb-step__wk">Sau khi thực sự hoàn tất</span><span className="tcb-step__t">Chờ thêm 14 ngày</span><span>Chưa được chuyển lại trong thời gian chờ.</span></li>
        </ol></section>
        <section className="tcb-sec" aria-labelledby={`${id}-impact`}><h3 className="tcb-sec__title" id={`${id}-impact`}>Điều gì xảy ra với tài sản của bạn</h3><Impacts p={p} quote={quote} /></section>
        <section className="tcb-sec"><h3 className="tcb-sec__title">Có đáng không?</h3><div className="tcb-gain"><p className="tcb-sec__sub">Máy chủ chưa cung cấp dự báo lợi ích hoặc thời gian hoàn vốn. Không thể suy ra từ lãi tuần trước; đối thủ cũng có thể chuyển vào cùng ngành.</p></div>
          {quote.readyDay > (p.state.weeks ?? 12) * 7 && <p className="tcb-note tcb-note--warn"><Icon name="alert" /> Chuyển muộn: ngày sẵn sàng sớm nhất đã qua cuối trận. Cảnh báo, không chặn.</p>}
        </section>
      </>}
      <p className="tcb-sec__sub tcb-phone-note">{note}</p>
    </div>
    <footer className="tcb-dialog__foot"><p className="tcb-dialog__foot-note" id={`${id}-note`}>{note}</p><div className="tcb-dialog__actions"><Button onClick={onClose}>Hủy</Button><Button variant="primary" disabled={Boolean(disabledReason)} aria-disabled={Boolean(disabledReason)} aria-describedby={`${id}-note`} onClick={() => { if (p.onCommand({ type: 'SWITCH_SECTOR', targetCategoryId: targetId })) onClose() }}><Icon name={disabledReason ? 'lock' : 'swap'} />Đưa vào kế hoạch{quote ? ` · ${formatVnd(quote.switchFeeVnd)}` : ''}</Button></div></footer>
  </div></div>
}

export default function SectorSwitchScreen(p: SectorSwitchProps) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const [selected, setSelected] = useState('')
  const [open, setOpen] = useState(false)
  const [host, setHost] = useState<Element | null>(null)
  useEffect(() => { setHost(root.current?.closest('.tc-app') ?? null) }, [])
  const target = selected ? p.targets.find(row => row.category.id === selected) : p.targets.find(row => row.quote && !row.reason) ?? p.targets[0]
  useEffect(() => { if (open && !target) setOpen(false) }, [open, target?.category.id])
  if (!p.owner && !p.error) return null
  const dialog = open && target ? <SectorSwitchDialog p={p} targetId={target.category.id} onClose={() => setOpen(false)} /> : null
  const eligible = Boolean(target?.quote && !target.reason && !p.disabledReason)
  return <div className="tc-page tc-sector-switch" ref={root}>
    <div className="tc-page__head"><div><h1 className="tc-page__title">Ngành: {p.owner ? sectorName(p.content, p.owner.sector.currentCategoryId) : 'Chuyển ngành'}</h1><p className="tc-page__sub">Xem hai phương án cạnh nhau. Chuyển ngành dùng được cả khi chỉ có ba app miễn phí.</p></div><Badge tone={eligible ? 'ok' : 'warn'}><Icon name={eligible ? 'check' : 'lock'} />{p.lockedReason ? 'Tuần đã chốt, chỉ xem' : p.pending ? 'Đang kiểm tra dự toán' : eligible ? 'Đủ điều kiện chuyển' : 'Chưa thể chuyển ngành'}</Badge></div>
    <SectorSwitchStatus {...p} />
    {p.pending && <LoadingState title="Đang tính dự toán" />}
    {p.error && <ErrorState title="Không tính được dự toán" text={`${p.error} Bản nháp hiện tại không bị đổi.`} onRetry={p.onRetry} />}
    {p.disabledReason && <p className="tcb-note" id={`${id}-disabled`} role="status"><Icon name="lock" /> {p.disabledReason}</p>}
    <Rejections p={p} />
    {p.owner && <>
      <div className="tcb-compare"><section className="tcb-opt"><h2 className="tcb-opt__title">Ở lại <Badge>Hiện tại</Badge></h2><span className="tcb-opt__big">{p.report ? `${formatVnd(p.report.kpi.profitLastWeek)}/tuần` : 'Chưa có báo cáo tuần trước'}</span><span className="tc-muted">{p.report ? 'Lợi nhuận tuần trước (không phải dự báo lãi đóng góp).' : 'Chưa có số liệu lợi nhuận.'} Đổi giá, vùng, kênh theo quyền hiện tại.</span><Button onClick={p.onStay}>Giữ ngành, chỉnh giá và vùng</Button></section>
        <section className="tcb-opt tcb-opt--pick"><h2 className="tcb-opt__title">Chuyển ngành {target && <Badge tone="primary">Đã chọn: {target.category.name}</Badge>}</h2><span className="tcb-opt__big">{target?.quote ? `${formatVnd(target.quote.twoWeekCashRequiredVnd)} trong 2 tuần` : 'Chưa có dự toán'}</span><span className="tc-muted">ERP: tiền cần 2 tuần tới. Dự toán do máy chủ cấp; không tự suy đoán chi phí hoặc hoàn vốn.</span><Button variant="primary" disabled={!target || p.pending || Boolean(p.error)} onClick={() => { if (target) { setSelected(target.category.id); setOpen(true) } }}><Icon name="swap" />Xem dự toán chi tiết</Button></section></div>
      <Card title="Chọn ngành đích" subtitle="Gợi ý theo vùng và mạng điểm bán">
        <p className="tcb-sec__sub">Vùng hiện tại: {p.content.regions.find(row => row.id === p.state.company.regionId)?.name ?? 'Chưa chọn vùng'}. Chuyển ngành không chuyển vùng; khả năng bảo quản bên dưới là thông tin công khai, không phải quyền mở vùng.</p>
        {p.targets.length ? <div className="tc-category-list" role="radiogroup" aria-label="Chọn ngành đích">{p.targets.map(row => <label className="tc-category" key={row.category.id}><input className="tc-category__input" type="radio" name={`${id}-target`} value={row.category.id} checked={row.category.id === target?.category.id}
          disabled={Boolean(p.lockedReason) || p.pending || Boolean(p.error) || !row.quote} aria-describedby={`${id}-${row.category.id}-reason`} onChange={() => setSelected(row.category.id)} /><span className="tc-category__body"><span className="tc-category__name">{row.category.name}</span><span className="tc-category__meta">{storageLabels[row.category.storage]} · {row.category.publicProfile?.buyingPattern}</span><span className="tc-category__tags">{row.quote ? <Badge tone={row.quote.kind === 'NEAR' ? 'ok' : 'warn'}>Chuyển {row.quote.kind === 'NEAR' ? 'gần' : 'xa'} · {formatVnd(row.quote.switchFeeVnd)} · {row.quote.readyDay - p.owner!.day} ngày</Badge> : <Badge><Icon name="lock" />Chưa có dự toán</Badge>}</span>
          <span className="tc-category__meta" id={`${id}-${row.category.id}-reason`}>{row.reason || 'Có dự toán máy chủ; xác thực khi lưu nháp.'}</span><span className="tc-category__meta">{row.regions.map(region => `${region.name}: ${region.compatible}/${region.total} điểm phù hợp`).join(' · ')}</span></span></label>)}</div>
          : <EmptyState title="Chưa có ngành đích" text="Máy chủ chưa cung cấp ngành hoặc dự toán đủ điều kiện cho vùng hiện tại." />}
      </Card>
      {p.drafts.length > 0 && <Card title={`Bản nháp · ${p.drafts.length} lệnh chuyển ngành`} actions={<Button variant="plain" size="sm" disabled={!p.canUndo} onClick={p.onUndo}><Icon name="undo" />Hoàn tác thay đổi cuối</Button>}><p className="tc-muted">Hoàn tác theo lịch sử chung, kể cả thay đổi cuối ở DMS, ERP hoặc HRMS; không xóa các lệnh khác.</p><ul className="tc-draft">{p.drafts.map(({ command, index }) => <li className="tc-draft__item" key={index}><span>Lệnh {index + 1} · Chuyển ngành · <span className="tc-draft__from">{sectorName(p.content, p.owner!.sector.currentCategoryId)}</span> → <span className="tc-draft__to">{sectorName(p.content, command.targetCategoryId)}</span></span><Badge>Chưa chốt</Badge></li>)}</ul></Card>}
      <Card title="Tín hiệu đối thủ công khai"><ul className="tcb-next">{p.state.competitors.map(row => <li key={row.companyId}><Badge>Đã quan sát</Badge><span>{row.name} · {row.categoryId ? sectorName(p.content, row.categoryId) : 'Chưa công bố ngành'} · {p.content.regions.find(region => region.id === row.regionId)?.name ?? 'Chưa công bố vùng'}</span><span>{row.activeOutletCount} điểm bán</span></li>)}</ul><p className="tc-muted">Ngành đích của đối thủ chỉ công khai khi thực sự hoàn tất. Không có dự án, ngày sẵn sàng, phí hoặc dự toán riêng của đối thủ.</p></Card>
    </>}
    {host && dialog ? createPortal(dialog, host) : dialog}
  </div>
}
