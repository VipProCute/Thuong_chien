import { useState } from 'react'
import { MAX_COMMAND_QTY, type Command } from '@tc/contracts'
import { Button, Card, DataTable, KpiTile, Locked, Money, Segmented, Stepper, formatVnd } from '@tc/ui'
import type { ScreenProps } from '../types.ts'
import { cashAfterDraft, clampQty, draftPoTotal, outstandingTotal, qtyPresets } from './selectors.ts'

export default function ErpScreen({ view, content, draft, report }: ScreenProps) {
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
  const afterDraft = cashAfterDraft(state.company.cash, preview, content.suppliers)
  const receivables = outstandingTotal(state.receivables)
  const payables = outstandingTotal(state.payables)
  const currentDay = (state.round - 1) * 7
  const nameSku = (id: string) => content.skus.find(item => item.id === id)?.name ?? id
  const nameSupplier = (id: string) => content.suppliers.find(item => item.id === id)?.name ?? id
  const due = (day: number) => day < currentDay ? `Quá hạn ${currentDay - day} ngày` : `Còn ${day - currentDay} ngày`
  const warehouseQty = state.inventoryLots.filter(lot => lot.skuId === sku?.id && lot.owner.kind === 'COMPANY').reduce((sum, lot) => sum + lot.qty, 0)
  const editable = state.phase === 'PREPARE'
  const purchaseOrders = state.purchaseOrders.map(po => ({ ...po, total: po.qty * po.unitCostVnd }))
  type PurchaseOrderRow = (typeof purchaseOrders)[number]
  type SkuRow = (typeof skus)[number]
  type ReceivableRow = (typeof state.receivables)[number]
  type PayableRow = (typeof state.payables)[number]

  return <div className="tc-page">
    <div className="tc-page__head"><div><h1 className="tc-page__title">ERP · Tài chính và nguồn lực</h1><p className="tc-page__sub">Tiền mặt, công nợ, đơn mua hàng và quy tắc bổ sung. Lãi không phải là tiền: hàng đã giao nhưng chưa thu chưa vào tiền mặt.</p></div>
      <button type="button" className="tc-btn tc-btn--soon" disabled aria-describedby="mkt-note"><svg className="tc-icon" aria-hidden="true"><use href="#i-shop" /></svg>Marketplace<span className="tc-badge tc-badge--soon">Sắp có</span><kbd className="tc-kbd">M</kbd></button><span className="tc-sr-only" id="mkt-note">Marketplace chưa có trong bản này</span>
    </div>
    <div className="tc-grid tc-grid--4">
      <KpiTile label="Tiền mặt" value={<Money value={state.company.cash} />} hint={draftTotal === null ? 'Không rõ tổng PO nháp' : `PO nháp: ${formatVnd(draftTotal)}`} />
      <KpiTile label="Phải thu" value={<Money value={receivables} />} hint={`${state.receivables.length} khoản phải thu`} />
      <KpiTile label="Phải trả" value={<Money value={payables} />} hint={`${state.payables.length} khoản phải trả`} />
      <KpiTile label="Điểm hòa vốn" value="Chưa có dữ liệu" hint="Doanh thu/tuần cần để hòa vốn" />
    </div>
    <div className="tc-layout tc-layout--wide-rail"><div className="tc-layout__main">
      <Card title={`Dòng tiền tuần ${state.round}`} subtitle="Tiền mặt và công nợ hiện tại"><div className="tc-stack">
        <div className="tc-row tc-row--between"><span>Tiền mặt</span><strong><Money value={state.company.cash} /></strong></div>
        <div className="tc-row tc-row--between"><span>Phải thu chưa vào tiền mặt</span><strong><Money value={receivables} /></strong></div>
        <div className="tc-row tc-row--between"><span>Phải trả</span><strong><Money value={payables} /></strong></div>
        <div className="tc-suggest"><svg className="tc-icon" aria-hidden="true"><use href="#i-info" /></svg><span>Lãi không phải là tiền: hàng đã giao nhưng chưa thu chưa vào tiền mặt.{report && <> Lãi tuần trước: <Money value={report.kpi.profitLastWeek} signed />.</>}</span></div>
      </div></Card>
      <Card title="Đơn mua hàng (PO)" subtitle={`Mỗi PO chọn một nguồn cung. Tổng nháp ${draftTotal === null ? 'chưa rõ' : formatVnd(draftTotal)}.`}>
        <DataTable<PurchaseOrderRow> caption="Danh sách đơn mua hàng" rows={purchaseOrders} rowKey={po => po.id} empty="Chưa có đơn mua hàng." columns={[
          { key: 'id', header: 'Mã PO' }, { key: 'skuId', header: 'SKU', render: po => nameSku(po.skuId) },
          { key: 'supplierId', header: 'Nguồn cung', render: po => nameSupplier(po.supplierId) },
          { key: 'qty', header: 'Số lượng', align: 'right', render: po => po.qty.toLocaleString('vi-VN') },
          { key: 'unitCostVnd', header: 'Giá vốn', align: 'right', render: po => <Money value={po.unitCostVnd} /> },
          { key: 'total', header: 'Thành tiền', align: 'right', sortable: true, render: po => <Money value={po.total} /> },
          { key: 'etaDay', header: 'Hàng về', align: 'right', render: po => `Ngày ${po.etaDay}` },
        ]} />
      </Card>
      <Card title="Quy tắc bổ sung hàng (tự động)" subtitle="Tự đặt PO theo mức tối thiểu và mục tiêu mở khi có ERP 3★. Hiện bạn nhập hàng thủ công bằng PO ở trên.">
        <DataTable<SkuRow> caption="Quy tắc bổ sung tồn theo SKU" rows={skus} rowKey={item => item.id} empty="Không có SKU trong ngành này." columns={[
          { key: 'name', header: 'SKU' },
          { key: 'id', header: 'Tồn tối thiểu', render: item => <Stepper label={`Tồn tối thiểu ${item.name}`} value={0} min={0} max={MAX_COMMAND_QTY} onChange={() => {}} disabled /> },
          { key: 'categoryId', header: 'Tồn mục tiêu', render: item => <Stepper label={`Tồn mục tiêu ${item.name}`} value={0} min={0} max={MAX_COMMAND_QTY} onChange={() => {}} disabled /> },
          { key: 'pack', header: 'Tự bổ sung', render: item => <Locked feature="ERP" stars={3}><button type="button" className="tc-btn tc-btn--ghost" aria-label={`Tự bổ sung ${item.name}`}>Tự bổ sung: tắt</button></Locked> },
        ]} />
      </Card>
    </div><aside className="tc-layout__rail" aria-label="Công cụ ERP">
      <Card tone="primary" title={sku ? `Soạn PO · ${sku.name}` : 'Soạn PO'} footer={<><Button variant="plain" onClick={() => draft.undo()} disabled={!editable || !draft.commands.length}><svg className="tc-icon" aria-hidden="true"><use href="#i-undo" /></svg>Hoàn tác</Button><Button variant="primary" disabled={!editable || !candidate || !offer || offer.moq > MAX_COMMAND_QTY || afterDraft === null} onClick={() => { if (candidate) draft.add(candidate) }}>Cập nhật nháp</Button></>}>
        <div className="tc-stack">
          <div className="tc-field"><label className="tc-field__label" htmlFor="po-sku">SKU</label><select className="tc-select" id="po-sku" value={sku?.id ?? ''} disabled={!editable || !sku} onChange={event => { setSelectedSku(event.target.value); setSelectedSupplier(''); setQty(0) }}>{!sku && <option value="">Không có SKU</option>}{skus.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div className="tc-field"><label className="tc-field__label" htmlFor="po-src">Nguồn cung (một nguồn mỗi PO)</label><select className="tc-select" id="po-src" value={supplier?.id ?? ''} disabled={!editable || !supplier} onChange={event => { setSelectedSupplier(event.target.value); setQty(0) }}>{!supplier && <option value="">Không có nguồn cung</option>}{suppliers.map(item => { const itemOffer = item.offers.find(row => row.skuId === sku?.id)!; return <option key={item.id} value={item.id}>{item.name} · {formatVnd(itemOffer.unitCostVnd)} · về sau {itemOffer.leadTimeDays} ngày</option> })}</select></div>
          <div className="tc-field"><span className="tc-field__label">Số lượng nhanh (kho còn {warehouseQty.toLocaleString('vi-VN')})</span><Segmented label="Số lượng nhanh" disabled={!editable || !offer || moq > MAX_COMMAND_QTY} value={String(presets.indexOf(effectiveQty))} onChange={value => setQty(presets[Number(value)] ?? 0)} options={['Không nhập', 'Đủ 1 tuần', 'Đủ 2 tuần'].map((label, index) => ({ value: String(index), label, sub: presets[index]?.toLocaleString('vi-VN') }))} /></div>
          <div className="tc-field"><span className="tc-field__label">Số lượng chính xác · tối thiểu {moq.toLocaleString('vi-VN')}</span><Stepper label={`Số lượng ${sku?.name ?? 'PO'}`} value={effectiveQty} min={0} max={MAX_COMMAND_QTY} step={moq} unit={sku?.pack.label} disabled={!editable || !offer || moq > MAX_COMMAND_QTY} onChange={value => setQty(clampQty(value, moq))} /></div>
          <dl className="tc-kv"><dt>Giá vốn</dt><dd>{offer ? <Money value={offer.unitCostVnd} /> : '—'}</dd><dt>Thành tiền</dt><dd>{candidate && offer && Number.isSafeInteger(candidate.qty * offer.unitCostVnd) ? <Money value={candidate.qty * offer.unitCostVnd} /> : '—'}</dd><dt>Hàng về</dt><dd>{offer ? `sau ${offer.leadTimeDays} ngày` : '—'}</dd><dt className="tc-kv__total">Tiền mặt còn sau mọi PO nháp</dt><dd className="tc-kv__total">{afterDraft === null ? 'Không rõ' : <Money value={afterDraft} />}</dd></dl>
        </div>
      </Card>
      <Card title="Điểm hòa vốn"><p className="tc-card__sub">Chưa có dữ liệu chi phí cố định và biên gộp để tính điểm hòa vốn.{report && <> Doanh thu tuần trước: <Money value={report.revenue} />.</>}</p></Card>
      <Card title="Phải thu theo cụm" actions={<Money value={receivables} />}><DataTable<ReceivableRow> caption="Khoản phải thu theo cụm tạp hóa" rows={state.receivables} rowKey={row => row.id} empty="Không có khoản phải thu." columns={[
        { key: 'outletId', header: 'Cụm', render: row => { const outlet = content.outlets.find(item => item.id === row.outletId); return content.clusters.find(item => item.id === outlet?.clusterId)?.name ?? row.outletId } },
        { key: 'outstandingVnd', header: 'Số tiền', align: 'right', render: row => <Money value={row.outstandingVnd} /> }, { key: 'dueDay', header: 'Hạn thu', render: row => due(row.dueDay) },
      ]} /></Card>
      <Card title="Phải trả nhà cung cấp" actions={<Money value={payables} />}><DataTable<PayableRow> caption="Khoản phải trả theo nhà cung cấp" rows={state.payables} rowKey={row => row.id} empty="Không có khoản phải trả." columns={[
        { key: 'supplierId', header: 'Nhà cung cấp', render: row => nameSupplier(row.supplierId) }, { key: 'outstandingVnd', header: 'Số tiền', align: 'right', render: row => <Money value={row.outstandingVnd} /> }, { key: 'dueDay', header: 'Hạn trả', render: row => due(row.dueDay) },
      ]} /></Card>
    </aside></div>
  </div>
}
