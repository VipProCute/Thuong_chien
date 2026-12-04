import { useId, useState } from 'react'
import './styles.css'
import { MAX_COMMAND_QTY, type Command } from '@tc/contracts'
import { Badge, Button, Card, DataTable, EmptyState, KpiTile, Money, Segmented, Stepper, formatVnd } from '@tc/ui'
import type { ScreenProps } from '../types.ts'
import { projectedWageBill } from '../hrms/selectors.ts'
import { cashAfterDraft, clampQty, draftPoTotal, outstandingTotal, qtyPresets } from './selectors.ts'
import ErpAdvanced from './advanced.tsx'
import { erpAdvancedProps, type ErpAdvancedSync } from '../../api/erp-advanced.ts'

function LockedSwitch({ label }: { label: string }) {
  const id = useId()
  return <span className="tc-locked"><label className="tc-switch"><input className="tc-switch__input" type="checkbox" role="switch" disabled aria-label={label} aria-describedby={id} /><span className="tc-switch__track" /><span className="tc-switch__label">Tự bổ sung: tắt</span></label><span className="tc-locked__chip" id={id}><svg className="tc-icon tc-icon--sm" aria-hidden="true"><use href="#i-lock" /></svg>Cần ERP 3★</span></span>
}

function Trait({ label, pct, tone, value, valueClass, strong }: { label: string; pct: number; tone?: 'ok' | 'warn'; value: string; valueClass?: string; strong?: boolean }) {
  return <div className="tc-trait"><span className={`tc-trait__label${strong ? ' tc-strong' : ''}`}>{label}</span><div className="tc-bar tc-bar--lg" role="img" aria-label={`${label} ${value}`}><span className={`tc-bar__fill${tone ? ` tc-bar__fill--${tone}` : ''}`} style={{ width: `${Math.max(0, Math.min(100, Math.round(pct)))}%` }} /></div><span className={`tc-trait__value${valueClass ? ` ${valueClass}` : ''}`}>{value}</span></div>
}

type PoRow = { key: string; id: string; sku: string; supplier: string; qty: string; unitCost: number | null; total: number | null; eta: string; status: 'edit' | 'draft' | 'transit' }

export default function ErpScreen({ view, content, draft, report, onOpenTech, erpAdvancedSync, refresh }: ScreenProps & { onOpenTech?: () => void; erpAdvancedSync?: ErpAdvancedSync }) {
  const { state } = view
  const skus = content.skus.filter(sku => sku.categoryId === state.company.categoryId)
  const [selectedSku, setSelectedSku] = useState(skus[0]?.id ?? '')
  const sku = skus.find(item => item.id === selectedSku) ?? skus[0]
  const suppliers = content.suppliers.filter(supplier => supplier.offers.some(offer => offer.skuId === sku?.id))
  const [selectedSupplier, setSelectedSupplier] = useState('')
  const supplier = suppliers.find(item => item.id === selectedSupplier) ?? suppliers[0]
  const offer = supplier?.offers.find(item => item.skuId === sku?.id)
  const [qty, setQty] = useState(0)
  const moq = offer?.moq ?? 1
  const effectiveQty = clampQty(qty, moq)
  const presets = qtyPresets(report, sku?.id ?? '', moq)
  const existing = draft.commands.find(command => command.type === 'PLACE_PO' && command.skuId === sku?.id && command.supplierId === supplier?.id)
  const candidate: Command | null = sku && supplier && effectiveQty > 0 ? { type: 'PLACE_PO', skuId: sku.id, supplierId: supplier.id, qty: effectiveQty } : null
  const preview = candidate ? [...draft.commands.filter(command => command !== existing), candidate] : draft.commands
  const draftTotal = draftPoTotal(draft.commands, content.suppliers)
  const savedPoCount = draft.commands.filter(command => command.type === 'PLACE_PO').length
  const savedAfterDraft = cashAfterDraft(state.company.cash, draft.commands, content.suppliers)
  const previewAfterCandidate = cashAfterDraft(state.company.cash, preview, content.suppliers)
  const receivables = outstandingTotal(state.receivables)
  const payables = outstandingTotal(state.payables)
  const currentDay = (state.round - 1) * 7
  const nameSku = (id: string) => content.skus.find(item => item.id === id)?.name ?? id
  const nameSupplier = (id: string) => content.suppliers.find(item => item.id === id)?.name ?? id
  const due = (day: number) => day < currentDay ? `Quá hạn ${currentDay - day} ngày` : `Còn ${day - currentDay} ngày`
  const warehouseQty = state.inventoryLots.filter(lot => lot.skuId === sku?.id && lot.owner.kind === 'COMPANY').reduce((sum, lot) => sum + lot.qty, 0)
  const editable = state.phase === 'PREPARE'
  const nameCluster = (outletId: string) => { const outlet = content.outlets.find(item => item.id === outletId); return content.clusters.find(item => item.id === outlet?.clusterId)?.name ?? outletId }
  const dueBadge = (day: number) => <Badge tone={day < currentDay ? 'danger' : day - currentDay <= 5 ? 'warn' : undefined}>{due(day)}</Badge>
  const packOf = (id: string) => content.skus.find(item => item.id === id)?.pack.label ?? ''
  const draftPos: PoRow[] = preview.flatMap((command, index) => {
    if (command.type !== 'PLACE_PO') return []
    const po = content.suppliers.find(item => item.id === command.supplierId)?.offers.find(item => item.skuId === command.skuId)
    const editing = command === candidate
    return [{ key: `draft-${index}`, id: editing ? 'PO mới' : 'PO nháp', sku: nameSku(command.skuId), supplier: nameSupplier(command.supplierId), qty: `${command.qty.toLocaleString('vi-VN')} ${packOf(command.skuId)}`, unitCost: po?.unitCostVnd ?? null, total: po && Number.isSafeInteger(po.unitCostVnd * command.qty) ? po.unitCostVnd * command.qty : null, eta: po ? `sau ${po.leadTimeDays} ngày` : '—', status: editing ? 'edit' as const : 'draft' as const }]
  })
  const transitPos: PoRow[] = state.purchaseOrders.map(po => ({ key: po.id, id: po.id, sku: nameSku(po.skuId), supplier: nameSupplier(po.supplierId), qty: `${po.qty.toLocaleString('vi-VN')} ${packOf(po.skuId)}`, unitCost: po.unitCostVnd, total: po.qty * po.unitCostVnd, eta: po.etaDay > currentDay ? `còn ${po.etaDay - currentDay} ngày` : 'đã về', status: 'transit' as const }))
  const [sortDir, setSortDir] = useState<'ascending' | 'descending'>()
  const poRows = [...draftPos, ...transitPos].sort((a, b) => sortDir ? ((a.total ?? 0) - (b.total ?? 0)) * (sortDir === 'ascending' ? 1 : -1) : 0)
  const overdue = state.receivables.filter(row => row.dueDay < currentDay)
  const overdueTotal = outstandingTotal(overdue)
  const worstOverdue = [...overdue].sort((a, b) => b.outstandingVnd - a.outstandingVnd)[0]
  const nearestPayable = state.payables.length ? Math.min(...state.payables.map(row => row.dueDay)) - currentDay : null
  const wageBill = projectedWageBill(state.company.workforce)
  const cash = state.company.cash
  type SkuRow = (typeof skus)[number]
  type ReceivableRow = (typeof state.receivables)[number]
  type PayableRow = (typeof state.payables)[number]


  return <div className="tc-page tc-erp">
    <div className="tc-page__head"><div><h1 className="tc-page__title">ERP · Tài chính và nguồn lực</h1><p className="tc-page__sub">Tiền mặt, công nợ, đơn mua hàng và quy tắc bổ sung. Lãi không phải là tiền: hàng đã giao nhưng chưa thu chưa vào tiền mặt.</p></div>
      {onOpenTech && <button type="button" className="tc-btn tc-btn--primary" onClick={onOpenTech}>Cửa hàng công nghệ</button>}
      <button type="button" className="tc-btn tc-btn--soon" disabled aria-disabled="true" aria-describedby="mkt-note"><svg className="tc-icon" aria-hidden="true"><use href="#i-shop" /></svg>Marketplace<span className="tc-badge tc-badge--soon">Sắp có</span><kbd className="tc-kbd">M</kbd></button><span className="tc-sr-only" id="mkt-note">Marketplace chưa có trong bản này</span>
    </div>
    <div className="tc-grid tc-grid--4">
      <KpiTile label="Tiền mặt" value={<Money value={cash} />} hint={draftTotal === null ? 'Không rõ tổng PO nháp' : `PO nháp sẽ giữ chỗ ${formatVnd(draftTotal)}`} />
      <KpiTile tone={overdue.length ? 'danger' : 'default'} label="Phải thu" value={<Money value={receivables} />} hint={overdue.length && worstOverdue ? <span className="tc-delta--bad tc-strong">{formatVnd(overdueTotal)} quá hạn · {nameCluster(worstOverdue.outletId)}</span> : `${state.receivables.length} khoản phải thu`} />
      <KpiTile label="Phải trả" value={<Money value={payables} />} hint={nearestPayable === null ? '0 khoản phải trả' : `${new Set(state.payables.map(row => row.supplierId)).size} nhà cung cấp · ${nearestPayable < 0 ? 'đã quá hạn' : `gần nhất sau ${nearestPayable} ngày`}`} />
      <KpiTile label="Điểm hòa vốn" value="Chưa có dữ liệu" hint="Doanh thu/tuần cần để hòa vốn" />
    </div>
    <div className="tc-layout tc-layout--wide-rail"><div className="tc-layout__main">
      <section className="tc-card" aria-labelledby="cf-title">
        <header className="tc-card__head"><div><h2 className="tc-card__title" id="cf-title">Dòng tiền tuần {state.round} (dự kiến)</h2><p className="tc-card__sub">Thanh dài theo số tiền, so với tiền mặt đầu tuần</p></div><Badge tone="primary">PO nháp đã lưu</Badge></header>
        <div className="tc-card__body tc-stack">
          <Trait label="Tiền đầu tuần" pct={100} value={formatVnd(cash)} />
          <Trait label={`− Mua hàng (${savedPoCount} PO)`} pct={cash > 0 ? (draftTotal ?? 0) / cash * 100 : 0} tone="warn" value={draftTotal === null ? '—' : formatVnd(-draftTotal)} />
          <Trait label="− Lương" pct={cash > 0 ? wageBill / cash * 100 : 0} tone="warn" value={formatVnd(-wageBill)} />
          <hr className="tc-divider" />
          <Trait label="Còn lại sau PO nháp đã lưu" strong pct={cash > 0 && savedAfterDraft !== null ? (savedAfterDraft - wageBill) / cash * 100 : 0} value={savedAfterDraft === null ? 'Không rõ' : formatVnd(savedAfterDraft - wageBill)} />
          {candidate && <div className="tc-row tc-row--between"><span>Ước tính nếu thêm PO đang soạn <Badge tone="warn">Chưa lưu</Badge></span><strong>{previewAfterCandidate === null ? 'Không rõ' : formatVnd(previewAfterCandidate - wageBill)}</strong></div>}
          <div className="tc-suggest"><svg className="tc-icon" aria-hidden="true"><use href="#i-info" /></svg><span className="tc-grow">Lãi không phải là tiền: hàng đã giao nhưng chưa thu chưa vào tiền mặt.{report && <> Lãi tuần trước: <strong><Money value={report.kpi.profitLastWeek} signed /></strong>.</>} Thu từ tạp hóa, vận chuyển và thuê kho chưa có trong dữ liệu dự kiến.</span></div>
        </div>
      </section>
      <section className="tc-card" aria-labelledby="po-title">
        <header className="tc-card__head"><div><h2 className="tc-card__title" id="po-title">Đơn mua hàng (PO)</h2><p className="tc-card__sub">Mỗi PO chọn một nguồn cung. Tổng nháp {draftTotal === null ? 'chưa rõ' : formatVnd(draftTotal)}.</p></div></header>
        <div className="tc-card__body tc-card__body--flush">
          {poRows.length === 0 ? <EmptyState title="Chưa có đơn mua hàng" text="Soạn PO ở cột bên phải để nhập hàng cho tuần sau." /> : <div className="tc-table-wrap"><table className="tc-table tc-table--nowrap">
            <caption className="tc-sr-only">Danh sách đơn mua hàng</caption>
            <thead><tr><th scope="col">Mã PO</th><th scope="col">SKU</th><th scope="col">Nguồn cung</th><th scope="col" className="tc-num">Số lượng</th><th scope="col" className="tc-num">Giá vốn</th><th scope="col" className="tc-num" aria-sort={sortDir}><button type="button" className="tc-table__sort" onClick={() => setSortDir(sortDir === 'ascending' ? 'descending' : 'ascending')}>Thành tiền<svg className="tc-icon" aria-hidden="true"><use href="#i-sort" /></svg></button></th><th scope="col" className="tc-num">Hàng về</th><th scope="col">Trạng thái</th></tr></thead>
            <tbody>{poRows.map(po => <tr key={po.key} className={po.status === 'edit' ? 'tc-table__row--focus' : undefined}><td className="tc-strong">{po.id}</td><td className="tc-table__sku">{po.sku}</td><td>{po.supplier}</td><td className="tc-num">{po.qty}</td><td className="tc-num">{po.unitCost === null ? '—' : <Money value={po.unitCost} />}</td><td className="tc-num">{po.total === null ? '—' : <Money value={po.total} />}</td><td className="tc-num">{po.eta}</td><td>{po.status === 'edit' ? <Badge tone="warn">Chưa lưu</Badge> : po.status === 'draft' ? <Badge>Nháp</Badge> : <Badge tone="info">Đang về</Badge>}</td></tr>)}</tbody>
            <tfoot><tr className="tc-table__foot"><td colSpan={5}>Tổng PO nháp</td><td className="tc-num">{draftTotal === null ? '—' : <Money value={draftTotal} />}</td><td colSpan={2} /></tr></tfoot>
          </table></div>}
        </div>
      </section>
      {state.finance && <section className="tc-card tc-erp-finance" aria-labelledby="finance-title">
        <header className="tc-card__head"><div><h2 className="tc-card__title" id="finance-title">Khoản vay và hạn mức tín dụng</h2><p className="tc-card__sub">Chỉ xem · Dữ liệu tài chính của công ty bạn.</p></div></header>
        <div className="tc-card__body tc-stack tc-stack--lg">
          <dl className="tc-kv" aria-label="Hạn mức tín dụng">
            <dt>Hạn mức phải thu</dt><dd>{state.finance.creditLimits === null ? 'Chưa thiết lập' : <Money value={state.finance.creditLimits.receivableLimitVnd} />}</dd>
            <dt>Hạn mức phải trả</dt><dd>{state.finance.creditLimits === null ? 'Chưa thiết lập' : <Money value={state.finance.creditLimits.payableLimitVnd} />}</dd>
          </dl>
          {state.finance.loans.length === 0 ? <EmptyState title="Chưa có khoản vay" text={content.finance?.loanOffers.length ? 'Các khoản vay của công ty sẽ hiển thị tại đây. Hiện chỉ hỗ trợ xem.' : 'Khoản vay chưa khả dụng. Các gói vay sẽ được bổ sung sau đợt cân bằng.'} /> : state.finance.loans.map(loan => <article key={loan.id} className="tc-erp-finance__loan tc-stack" aria-label={`Khoản vay ${loan.id}`}>
            <div className="tc-row tc-row--between tc-row--wrap"><h3 className="tc-card__title">{loan.id}</h3>{loan.outstandingPrincipalVnd === 0 && loan.outstandingInterestVnd === 0 ? <Badge tone="ok">Đã tất toán</Badge> : dueBadge(loan.dueDay)}</div>
            <dl className="tc-kv">
              <dt>Gốc ban đầu</dt><dd><Money value={loan.principalVnd} /></dd>
              <dt>Dư nợ gốc</dt><dd><Money value={loan.outstandingPrincipalVnd} /></dd>
              <dt>Lãi chưa trả</dt><dd><Money value={loan.outstandingInterestVnd} /></dd>
              <dt>Lãi suất</dt><dd>{(loan.rateBpsPerPeriod / 100).toLocaleString('vi-VN')}% / {loan.periodDays} ngày</dd>
              <dt>Ngày vay</dt><dd>Ngày {loan.openedDay}</dd>
              <dt>Ngày đáo hạn</dt><dd>Ngày {loan.dueDay}</dd>
            </dl>
          </article>)}
        </div>
      </section>}
      {state.tech || state.erp?.assets?.length ? <ErpAdvanced {...erpAdvancedProps({ state, content, draft, sync: erpAdvancedSync ?? {
        preview: null, pending: draft.status === 'saving', error: null, rejected: [],
        lockedReason: 'Chưa kết nối kiểm tra nháp ERP nâng cao; các điều khiển tạm khóa.', onRetry: () => { void refresh().catch(() => {}) },
      } })} /> : <Card title="Quy tắc bổ sung hàng (tự động)" subtitle="Tự đặt PO theo mức tối thiểu và mục tiêu mở khi có ERP 3★. Hiện bạn nhập hàng thủ công bằng PO ở trên.">
        <DataTable<SkuRow> caption="Quy tắc bổ sung tồn theo SKU" rows={skus} rowKey={item => item.id} empty={<EmptyState title="Không có SKU trong ngành này" />} columns={[
          { key: 'name', header: 'SKU', render: item => <span className="tc-table__sku">{item.name}</span> },
          { key: 'id', header: 'Tồn tối thiểu', render: item => <Stepper size="sm" label={`Tồn tối thiểu ${item.name}`} value={0} min={0} max={30} unit="ngày" onChange={() => {}} disabled /> },
          { key: 'categoryId', header: 'Tồn mục tiêu', render: item => <Stepper size="sm" label={`Tồn mục tiêu ${item.name}`} value={0} min={0} max={30} unit="ngày" onChange={() => {}} disabled /> },
          { key: 'pack', header: 'Tự bổ sung', render: item => <LockedSwitch label={`Tự bổ sung ${item.name}`} /> },
        ]} />
      </Card>}
    </div><aside className="tc-layout__rail" aria-label="Công cụ ERP">
      <Card tone="primary" title={sku ? `Soạn PO · ${sku.name}` : 'Soạn PO'} actions={existing && <Badge tone="warn">PO nháp</Badge>} footer={<><Button variant="plain" onClick={() => draft.undo()} disabled={!editable || !draft.commands.length}><svg className="tc-icon" aria-hidden="true"><use href="#i-undo" /></svg>Hoàn tác</Button><Button variant="primary" disabled={!editable || !candidate || !offer || offer.moq > MAX_COMMAND_QTY || previewAfterCandidate === null} onClick={() => { if (candidate) draft.add(candidate) }}>Cập nhật nháp</Button></>}>
        <div className="tc-stack">
          <div className="tc-field"><label className="tc-field__label" htmlFor="po-sku">SKU</label><select className="tc-select" id="po-sku" value={sku?.id ?? ''} disabled={!editable || !sku} onChange={event => { setSelectedSku(event.target.value); setSelectedSupplier(''); setQty(0) }}>{!sku && <option value="">Không có SKU</option>}{skus.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div className="tc-field"><label className="tc-field__label" htmlFor="po-src">Nguồn cung (một nguồn mỗi PO)</label><select className="tc-select" id="po-src" value={supplier?.id ?? ''} disabled={!editable || !supplier} onChange={event => { setSelectedSupplier(event.target.value); setQty(0) }}>{!supplier && <option value="">Không có nguồn cung</option>}{suppliers.map(item => { const itemOffer = item.offers.find(row => row.skuId === sku?.id)!; return <option key={item.id} value={item.id}>{item.name} · {formatVnd(itemOffer.unitCostVnd)} · về sau {itemOffer.leadTimeDays} ngày</option> })}</select></div>
          <div className="tc-field"><span className="tc-field__label">Số lượng nhanh (kho còn {warehouseQty.toLocaleString('vi-VN')})</span><Segmented label="Số lượng nhanh" disabled={!editable || !offer || moq > MAX_COMMAND_QTY} value={String(presets.indexOf(effectiveQty))} onChange={value => setQty(presets[Number(value)] ?? 0)} options={['Không nhập', 'Đủ 1 tuần', 'Đủ 2 tuần'].map((label, index) => ({ value: String(index), label, sub: presets[index]?.toLocaleString('vi-VN') }))} /></div>
          <div className="tc-field"><span className="tc-field__label">Số lượng chính xác · tối thiểu {moq.toLocaleString('vi-VN')}</span><Stepper label={`Số lượng ${sku?.name ?? 'PO'}`} value={effectiveQty} min={0} max={MAX_COMMAND_QTY} step={moq} unit={sku?.pack.label} disabled={!editable || !offer || moq > MAX_COMMAND_QTY} onChange={value => setQty(clampQty(value, moq))} /></div>
          <dl className="tc-kv"><dt>Giá vốn</dt><dd>{offer ? <Money value={offer.unitCostVnd} /> : '—'}</dd><dt>Thành tiền</dt><dd>{candidate && offer && Number.isSafeInteger(candidate.qty * offer.unitCostVnd) ? <Money value={candidate.qty * offer.unitCostVnd} /> : '—'}</dd><dt>Hàng về</dt><dd>{offer ? `sau ${offer.leadTimeDays} ngày` : '—'}</dd><dt className="tc-kv__total">{candidate ? <>Tiền mặt sau PO đang soạn <Badge tone="warn">Chưa lưu</Badge></> : 'Tiền mặt còn sau PO nháp đã lưu'}</dt><dd className="tc-kv__total">{previewAfterCandidate === null ? 'Không rõ' : <Money value={previewAfterCandidate} />}</dd></dl>
        </div>
      </Card>
      <Card title="Điểm hòa vốn"><p className="tc-card__sub">Chưa có dữ liệu chi phí cố định và biên gộp để tính điểm hòa vốn.{report && <> Doanh thu tuần trước: <Money value={report.revenue} />.</>}</p></Card>
      <Card title="Phải thu theo cụm" actions={<span className="tc-card__sub"><Money value={receivables} /></span>}><DataTable<ReceivableRow> caption="Khoản phải thu theo cụm tạp hóa" rows={state.receivables} rowKey={row => row.id} empty={<p className="tc-card__sub">Không có khoản phải thu.</p>} columns={[
        { key: 'outletId', header: 'Cụm', render: row => nameCluster(row.outletId) },
        { key: 'outstandingVnd', header: 'Số tiền', align: 'right', render: row => <Money value={row.outstandingVnd} /> }, { key: 'dueDay', header: 'Hạn thu', render: row => dueBadge(row.dueDay) },
      ]} /></Card>
      <Card title="Phải trả nhà cung cấp" actions={<span className="tc-card__sub"><Money value={payables} /></span>}><DataTable<PayableRow> caption="Khoản phải trả theo nhà cung cấp" rows={state.payables} rowKey={row => row.id} empty={<p className="tc-card__sub">Không có khoản phải trả.</p>} columns={[
        { key: 'supplierId', header: 'Nhà cung cấp', render: row => nameSupplier(row.supplierId) }, { key: 'outstandingVnd', header: 'Số tiền', align: 'right', render: row => <Money value={row.outstandingVnd} /> }, { key: 'dueDay', header: 'Hạn trả', render: row => dueBadge(row.dueDay) },
      ]} /><p className="tc-card__sub">Khoản đến hạn được trả tự động từ tiền mặt, không cần ERP.</p></Card>
    </aside></div>
  </div>
}
