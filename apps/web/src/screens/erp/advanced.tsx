import { useId, useState, type ReactNode } from 'react'
import { MAX_COMMAND_MONEY_VND, MAX_COMMAND_QTY } from '@tc/contracts'
import { Button, Card, EmptyState, ErrorState, LoadingState, Locked, Money } from '@tc/ui'
import { ERP_ADVANCED_COMMANDS, erpAdvancedFormCommand, erpAdvancedLabel, type ErpAdvancedProps, type ErpAdvancedType } from '../../api/erp-advanced.ts'
import './advanced.css'

function NumberField({ name, label, value, min = 0, max = MAX_COMMAND_MONEY_VND }: {
  name: string; label: string; value: number; min?: number; max?: number
}) {
  return <label className="tc-field"><span className="tc-field__label">{label}</span><input key={value} className="tc-input" type="number" inputMode="numeric" name={name} aria-label={label} required min={min} max={max} step={1} defaultValue={value} /></label>
}
function SelectField({ name, label, value, options, onChange }: {
  name: string; label: string; value: string; options: { id: string; name: string }[]; onChange(value: string): void
}) {
  return <label className="tc-field"><span className="tc-field__label">{label}</span><select className="tc-select" name={name} aria-label={label} required value={value} disabled={!options.length} onChange={event => onChange(event.target.value)}>
    {!options.length && <option value="">Chưa có dữ liệu</option>}{options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
  </select></label>
}

function EnabledField({ label, enabled }: { label: string; enabled: boolean }) {
  return <label className="tc-field"><span className="tc-field__label">{label}</span><select key={String(enabled)} className="tc-select" name="enabled" aria-label={label} defaultValue={String(enabled)}><option value="false">Tắt</option><option value="true">Bật</option></select></label>
}

function Rows({ label, count, max, min = 0, children }: {
  label: string; count: number; max: number; min?: number; children(index: number): ReactNode
}) {
  const [keys, setKeys] = useState(() => Array.from({ length: count }, (_, index) => index))
  return <div className="tc-stack tc-erp-advanced__rows">
    {keys.map((key, index) => <div key={key} className="tc-erp-advanced__row" role="group" aria-label={`${label} ${index + 1}`}>
      <div className="tc-erp-advanced__fields">{children(key)}</div>
      <Button variant="plain" disabled={keys.length <= min} onClick={() => setKeys(old => old.filter(item => item !== key))} aria-label={`Xóa ${label.toLowerCase()} ${index + 1}`}>Xóa dòng</Button>
    </div>)}
    <Button variant="plain" disabled={keys.length >= max} onClick={() => setKeys(old => [...old, Math.max(count - 1, ...old) + 1])}>Thêm {label.toLowerCase()}</Button>
  </div>
}

function DepartmentFields({ p, shares = false }: { p: ErpAdvancedProps; shares?: boolean }) {
  const rows = shares ? p.owner?.policies?.autoBudget?.shares : p.owner?.budget?.departments
  const departments = p.owner?.budget?.departments ?? []
  return <Rows label="Phòng ban" count={rows?.length || 1} max={10_000} min={shares ? 1 : 0}>{index => {
    const row = rows?.[index]
    const departmentId = row?.departmentId ?? ''
    return <>
      <label className="tc-field"><span className="tc-field__label">Mã phòng ban</span><input className="tc-input" name="departmentId" aria-label={`Mã phòng ban ${index + 1}`} required defaultValue={departmentId} /></label>
      <NumberField name={shares ? 'shareBps' : 'limitVnd'} label={`${shares ? 'Tỷ lệ (bps)' : 'Hạn mức (VND)'} · phòng ban ${index + 1}`} value={row ? 'shareBps' in row ? row.shareBps : row.limitVnd : 0} max={shares ? 10_000 : Number.MAX_SAFE_INTEGER} />
      {!shares && <p className="tc-card__sub">Đã giữ chỗ · {departmentId || 'phòng ban mới'}: <Money value={departments.find(item => item.departmentId === departmentId)?.reservedVnd ?? 0} /></p>}
    </>
  }}</Rows>
}

export function ErpAdvancedForm({ type, p }: { type: Exclude<ErpAdvancedType, 'SELL_ERP_ASSET' | 'BUY_ERP_ASSET'>; p: ErpAdvancedProps }) {
  const id = useId()
  const [selection, setSelection] = useState({ skuId: '', supplierId: '', offerId: '', loanId: '' })
  const [invalid, setInvalid] = useState(false)
  const spec = ERP_ADVANCED_COMMANDS.find(row => row.type === type)!
  const { state, content } = p
  const skus = content.skus.filter(row => row.categoryId === state.company.categoryId)
  const skuId = skus.some(row => row.id === selection.skuId) ? selection.skuId : skus[0]?.id ?? ''
  const suppliers = content.suppliers.filter(row => row.offers.some(offer => offer.skuId === skuId)
    && (type !== 'PLACE_CREDIT_PO' || content.finance?.supplierCreditTerms.some(term => term.supplierId === row.id)))
  const supplierId = suppliers.some(row => row.id === selection.supplierId) ? selection.supplierId : suppliers[0]?.id ?? ''
  const creditTerm = content.finance?.supplierCreditTerms.find(row => row.supplierId === supplierId)
  const supplierOptions = suppliers.map(row => {
    const terms = row.offers.find(offer => offer.skuId === skuId)!
    return { id: row.id, name: `${row.name} · ${terms.unitCostVnd.toLocaleString('vi-VN')}đ · MOQ ${terms.moq} · về sau ${terms.leadTimeDays} ngày` }
  })
  const offers = content.finance?.loanOffers ?? []
  const offer = offers.find(row => row.id === selection.offerId) ?? offers[0]
  const loans = state.finance?.loans.filter(row => row.outstandingPrincipalVnd > 0 || row.outstandingInterestVnd > 0) ?? []
  const loan = loans.find(row => row.id === selection.loanId) ?? loans[0]
  const rule = state.company.policies.replenishment.find(row => row.skuId === skuId)
  const limits = state.finance?.creditLimits
  const emptyReason = type === 'BORROW_LOAN' && !offer ? 'Khoản vay chưa khả dụng. Các gói vay sẽ được bổ sung sau đợt cân bằng.'
    : type === 'REPAY_LOAN' && !state.finance ? 'Máy chủ chưa gửi sổ vay của bạn; chưa thể chọn khoản để trả.'
      : type === 'REPAY_LOAN' && !loan ? 'Không có khoản vay còn dư nợ.'
        : type === 'PLACE_CREDIT_PO' && (!skuId || !supplierId) ? 'Chưa có nguồn cung trả chậm cho SKU trong ngành này.'
          : type === 'SET_REPLENISHMENT' && !skuId ? 'Chưa có SKU trong ngành này.'
            : type === 'SET_ERP_INVESTMENT_PLAN' || (type === 'REFINANCE_ERP_LOAN' && !offer) ? 'Chưa có gói trong nội dung trận này'
              : type === 'REFINANCE_ERP_LOAN' && !state.finance ? 'Máy chủ chưa gửi sổ vay của bạn; chưa thể chọn khoản để tái cấp vốn.'
                : type === 'REFINANCE_ERP_LOAN' && !loan ? 'Không có khoản vay còn dư nợ.'
                  : (type === 'SIGN_ERP_CONTRACT' || type === 'SET_ERP_SOURCE_MIX') && (!skuId || !supplierId) ? 'Chưa có nguồn cung cho SKU trong ngành này.' : undefined
  const disabled = Boolean(p.disabledReason || emptyReason || p.commandCount >= 50)
  const reason = p.disabledReason ?? emptyReason ?? (p.commandCount >= 50 ? 'Bản nháp đã đủ 50 lệnh.' : undefined)
  const select = (name: keyof typeof selection, label: string, value: string, options: { id: string; name: string }[]) =>
    <SelectField name={name} label={label} value={value} options={options} onChange={value => { setSelection(old => ({ ...old, [name]: value })); setInvalid(false) }} />
  let fields: ReactNode
  let hint: ReactNode
  let values: unknown
  switch (type) {
    case 'BORROW_LOAN':
      fields = <>{select('offerId', 'Gói vay', offer?.id ?? '', offers.map(row => ({ id: row.id, name: row.id })))}<NumberField name="principalVnd" label="Số tiền vay (VND)" value={0} min={1} max={Math.min(MAX_COMMAND_MONEY_VND, offer?.maxPrincipalVnd ?? MAX_COMMAND_MONEY_VND)} /></>
      hint = offer ? <>Lãi suất {(offer.rateBpsPerPeriod / 100).toLocaleString('vi-VN')}% / {offer.periodDays} ngày · kỳ hạn {offer.termDays} ngày · tối đa <Money value={offer.maxPrincipalVnd} />. Điều kiện từ danh mục công khai; không tự tính khoản vay.</> : null
      values = offer
      break
    case 'REPAY_LOAN':
      fields = <>{select('loanId', 'Khoản vay cần trả', loan?.id ?? '', loans.map(row => ({ id: row.id, name: row.id })))}<NumberField name="principalVnd" label="Trả gốc (VND)" value={loan?.outstandingPrincipalVnd ?? 0} max={Math.min(MAX_COMMAND_MONEY_VND, loan?.outstandingPrincipalVnd ?? MAX_COMMAND_MONEY_VND)} /><NumberField name="interestVnd" label="Trả lãi (VND)" value={loan?.outstandingInterestVnd ?? 0} max={Math.min(MAX_COMMAND_MONEY_VND, loan?.outstandingInterestVnd ?? MAX_COMMAND_MONEY_VND)} /></>
      hint = 'Số gốc và lãi lấy từ sổ vay của bạn; có thể trả một phần. Server kiểm tra số dư và tiền mặt sau các lệnh đứng trước.'
      values = loan
      break
    case 'SET_CREDIT_LIMITS':
      fields = <><NumberField name="receivableLimitVnd" label="Hạn mức phải thu (VND)" value={limits?.receivableLimitVnd ?? 0} /><NumberField name="payableLimitVnd" label="Hạn mức phải trả (VND)" value={limits?.payableLimitVnd ?? 0} /></>
      hint = limits ? 'Giá trị từ hạn mức tín dụng của bạn.' : 'Chưa có hạn mức đã lưu; 0 là mặc định nhập lệnh, không phải hạn mức hiện tại.'
      values = limits
      break
    case 'PLACE_CREDIT_PO':
      fields = <>{select('skuId', 'SKU trả chậm', skuId, skus)}{select('supplierId', 'Nguồn cung trả chậm', supplierId, suppliers)}<NumberField name="qty" label="Số lượng trả chậm (gói)" value={0} min={1} max={MAX_COMMAND_QTY} /><NumberField name="paymentTermDays" label="Hạn trả (ngày)" value={creditTerm?.maxPaymentTermDays ?? 0} min={1} max={creditTerm?.maxPaymentTermDays ?? 364} /></>
      hint = 'Hạn trả mặc định là tối đa trong danh mục; số lượng 0 là ô nhập chưa soạn. Server kiểm tra MOQ, hạn mức và toàn bộ nháp.'
      values = [skuId, supplierId, creditTerm]
      break
    case 'SET_REPLENISHMENT':
      fields = <>{select('skuId', 'SKU bổ sung tự động', skuId, skus)}<NumberField name="minQty" label="Tồn tối thiểu (gói)" value={rule?.minQty ?? 0} max={MAX_COMMAND_QTY} /><NumberField name="targetQty" label="Tồn mục tiêu (gói)" value={rule?.targetQty ?? 0} max={MAX_COMMAND_QTY} /><NumberField name="maxSpendVnd" label="Trần mua bổ sung (VND)" value={rule?.maxSpendVnd ?? 0} /></>
      hint = <>{rule ? 'Giá trị từ quy tắc SKU của bạn.' : 'Chưa có quy tắc SKU; các ô 0 là mặc định nhập lệnh.'} Tối thiểu ≤ mục tiêu. Chờ đủ MOQ, không mua vượt mục tiêu để đủ MOQ. Server chọn nguồn cung và xử lý tồn, hàng đang về, tiền mặt. Trần 0 không cho chi mua bổ sung theo quy tắc này.</>
      values = [skuId, rule]
      break
    case 'SET_ERP_BUDGET':
      fields = <DepartmentFields p={p} />
      hint = 'Hạn mức và khoản giữ chỗ từ state.erp. Có thể thêm hoặc xóa phòng ban; server kiểm tra tiền và nghĩa vụ đã ký.'
      values = p.owner?.budget
      break
    case 'SIGN_ERP_CONTRACT':
      fields = <>{select('skuId', 'SKU hợp đồng', skuId, skus)}{select('supplierId', 'Nguồn cung hợp đồng', supplierId, supplierOptions)}
        <Rows label="Đợt đặt hàng" count={1} max={52} min={1}>{index => <>
          <NumberField name="placedDay" label={`Ngày đặt hàng · đợt ${index + 1}`} value={(state.round - 1) * 7 + 1} max={10_000} />
          <NumberField name="qty" label={`Số lượng (gói) · đợt ${index + 1}`} value={0} min={1} max={MAX_COMMAND_QTY} />
          <NumberField name="paymentTermDays" label={`Hạn trả (ngày) · đợt ${index + 1}`} value={0} max={364} />
        </>}</Rows></>
      hint = <>Ngày đặt hàng tính từ đầu trận, không phải ngày hàng về. Hạn trả 0 = tiền mặt{creditTerm ? `; nguồn cung có hạn trả công khai tối đa ${creditTerm.maxPaymentTermDays} ngày` : '; chưa có điều khoản trả chậm cho nguồn cung này'}. Giá, MOQ, thời gian vận chuyển và giữ chỗ do server quyết định.</>
      values = [skuId, supplierId, state.round]
      break
    case 'SET_ERP_SOURCE_MIX':
      fields = <>{select('skuId', 'SKU phối nguồn', skuId, skus)}<NumberField name="qty" label="Tổng số lượng phối nguồn (gói)" value={0} min={1} max={MAX_COMMAND_QTY} />
        <Rows label="Nguồn cung" count={1} max={50} min={1}>{index => <>
          <label className="tc-field"><span className="tc-field__label">Nguồn cung {index + 1}</span><select className="tc-select" name="supplierId" aria-label={`Nguồn cung ${index + 1}`} required defaultValue={supplierOptions[index]?.id ?? supplierId}>{supplierOptions.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <NumberField name="shareBps" label={`Tỷ lệ (bps) · nguồn ${index + 1}`} value={0} max={10_000} />
          <NumberField name="paymentTermDays" label={`Hạn trả (ngày) · nguồn ${index + 1}`} value={0} max={364} />
        </>}</Rows></>
      hint = <>Tổng tỷ lệ phải bằng 10000 bps (100%), không trùng nguồn cung. Hạn trả 0 = tiền mặt. Server chia số lượng, kiểm tra MOQ, giá và hạn mức.
        {suppliers.map(supplier => { const term = content.finance?.supplierCreditTerms.find(row => row.supplierId === supplier.id); return <span className="tc-erp-advanced__term" key={supplier.id}>{supplier.name}: {term ? `hạn trả công khai tối đa ${term.maxPaymentTermDays} ngày` : 'chưa có điều khoản trả chậm'}.</span> })}</>
      values = skuId
      break
    case 'SET_ERP_INVESTMENT_PLAN': {
      const plan = p.owner?.policies?.investmentPlan
      fields = <><EnabledField label="Tự đầu tư" enabled={plan?.enabled ?? false} /><NumberField name="maxSpendVnd" label="Trần đầu tư (VND)" value={plan?.maxSpendVnd ?? 0} max={Number.MAX_SAFE_INTEGER} />
        {plan?.schedule.map(row => <p className="tc-card__sub" key={row.assetId}>{row.assetId} · {row.offerId} · ngày {row.day}</p>)}</>
      hint = 'Chính sách đã lưu từ state.erp; chỉ xem khi nội dung chưa có đề nghị tài sản.'
      values = plan
      break
    }
    case 'REFINANCE_ERP_LOAN':
      fields = <>{select('loanId', 'Khoản vay cần tái cấp vốn', loan?.id ?? '', loans.map(row => ({ id: row.id, name: row.id })))}{select('offerId', 'Gói tái cấp vốn', offer?.id ?? '', offers.map(row => ({ id: row.id, name: row.id })))}<NumberField name="maxCashContributionVnd" label="Góp tiền mặt tối đa (VND)" value={0} max={Number.MAX_SAFE_INTEGER} /></>
      hint = <>{loan && <>Dư nợ gốc <Money value={loan.outstandingPrincipalVnd} /> · lãi <Money value={loan.outstandingInterestVnd} />. </>}{offer && <>Lãi suất {(offer.rateBpsPerPeriod / 100).toLocaleString('vi-VN')}% / {offer.periodDays} ngày · kỳ hạn {offer.termDays} ngày · tối đa <Money value={offer.maxPrincipalVnd} />. </>}Server quyết định khoản vay mới và tiền mặt cần góp; không tự tính điều khoản.</>
      values = [loan, offer]
      break
    case 'SET_ERP_CASH_FLOOR': {
      const floor = p.owner?.policies?.cashFloor
      fields = <><EnabledField label="Giữ sàn tiền mặt" enabled={floor?.enabled ?? false} /><NumberField name="minimumVnd" label="Tiền mặt tối thiểu (VND)" value={floor?.minimumVnd ?? 0} max={Number.MAX_SAFE_INTEGER} /></>
      hint = 'Giá trị từ chính sách ERP đã lưu. Server kiểm tra tiền và nghĩa vụ sau các lệnh đứng trước.'
      values = floor
      break
    }
    case 'SET_ERP_AUTO_BUDGET':
      fields = <><EnabledField label="Tự chia ngân sách" enabled={p.owner?.policies?.autoBudget?.enabled ?? false} /><DepartmentFields p={p} shares /></>
      hint = 'Tổng tỷ lệ phải bằng 10000 bps (100%), không trùng phòng ban. Server phân bổ tiền và bảo toàn các khoản đã giữ chỗ.'
      values = p.owner?.policies?.autoBudget
      break
  }
  return <section className="tc-erp-advanced__control" data-erp-command={type} aria-labelledby={`${id}-title`}>
    <h3 className="tc-card__title" id={`${id}-title`}>{spec.label}</h3>
    {!p.enabled(spec.feature) ? <Locked feature="ERP" stars={spec.stars}><Button>{spec.label}</Button></Locked> : <>
      {emptyReason && <EmptyState title={spec.label} text={emptyReason} />}
      <form className="tc-stack" onSubmit={event => {
        event.preventDefault()
        if (disabled) return
        try { setInvalid(!p.onCommand(erpAdvancedFormCommand(type, new FormData(event.currentTarget)))) }
        catch { setInvalid(true) }
      }}>
        <fieldset key={JSON.stringify(values)} disabled={disabled} aria-describedby={`${id}-hint${reason ? ` ${id}-reason` : ''}`}>
          <legend className="tc-sr-only">{spec.label}</legend><div className="tc-erp-advanced__fields">{fields}</div>
          {!emptyReason && <button type="submit" className="tc-btn tc-btn--primary" disabled={disabled}>Thêm vào nháp · {spec.label}</button>}
        </fieldset>
        <p className="tc-card__sub" id={`${id}-hint`}>{hint}</p>
        {reason && <p className="tc-card__sub" id={`${id}-reason`}>{reason}</p>}
        {invalid && <p className="tc-erp-advanced__error" role="alert">Chưa thêm lệnh: kiểm tra mã, số nguyên không âm, hạn trả và tồn tối thiểu ≤ mục tiêu. Tổng tỷ lệ phải bằng 10000 bps, không trùng phòng ban hoặc nguồn cung. Số lượng và khoản trả phải dương.</p>}
      </form>
    </>}
    {p.rejections.filter(row => row.command.type === type).map((row, index) => <p className="tc-erp-advanced__error" role="alert" key={index}><strong>Server từ chối · {erpAdvancedLabel(row.command as Parameters<typeof erpAdvancedLabel>[0], content)}</strong><br />{row.reason}</p>)}
  </section>
}


export function WarehouseAssets({ p }: { p: ErpAdvancedProps }) {
  const { state, content, owner } = p
  const offers = (content.erpAssetOffers ?? []).filter(offer => !offer.regionId || offer.regionId === state.company.regionId)
  const lots = state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === state.company.id)
  const stock = lots.reduce<bigint | null>((total, lot) => {
    const sku = content.skus.find(row => row.id === lot.skuId)
    return total === null || !sku ? null : total + BigInt(lot.qty) * BigInt(sku.pack.capacityUnits)
  }, 0n)
  const disabled = p.disabledReason ?? (p.commandCount >= 50 ? 'Bản nháp đã đủ 50 lệnh.' : undefined)
  const oldIds = new Set(p.originalState.erp?.assets?.map(asset => asset.id) ?? [])
  const previewAssets = p.previewValidated ? owner?.assets?.filter(asset => !oldIds.has(asset.id)) ?? [] : []
  return <>
    <section className="tc-erp-advanced__control" data-erp-command="BUY_ERP_ASSET" aria-labelledby="warehouse-buy-title">
      <h3 className="tc-card__title" id="warehouse-buy-title">Mua tài sản kho</h3>
      <p className="tc-card__sub">Có hiệu lực từ ngày hôm sau. Sức chứa hiện tại: {state.company.warehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị.</p>
      {!p.enabled('erp.asset_buy') && <p className="tc-card__sub" id="warehouse-buy-lock">Cần ERP 2★ để mua tài sản kho.</p>}
      {disabled && <p className="tc-card__sub" role="status" id="warehouse-buy-disabled">{disabled}</p>}
      {!offers.length ? <EmptyState title="Chưa có gói kho cho khu vực này" /> : <div className="tc-erp-advanced__asset-grid">{offers.map(offer => {
        const buys = p.drafts.filter(command => command.type === 'BUY_ERP_ASSET' && command.offerId === offer.offerId).length
        const rejected = p.rejections.filter(row => row.command.type === 'BUY_ERP_ASSET' && row.command.offerId === offer.offerId).length
        const prices = previewAssets.filter(asset => asset.offerId === offer.offerId).slice(0, Math.max(0, buys - rejected)).map(asset => asset.costVnd)
        return <article className="tc-erp-advanced__asset" key={offer.offerId}>
          <h4>Kho mở rộng +{offer.warehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị</h4><p>Thêm {offer.warehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị · Sau khi mua: {(state.company.warehouseCapacityUnits + offer.warehouseCapacityUnits).toLocaleString('vi-VN')} đơn vị</p>
          <p>Giá niêm yết: <Money value={offer.costVnd} /> · Giá thực tế do máy chủ quyết định.</p>
          {prices.map((price, index) => <p key={index}>Giá mua đã xác thực {prices.length > 1 ? `${index + 1}: ` : ': '}<Money value={price} /></p>)}
          <Button disabled={Boolean(disabled) || !p.enabled('erp.asset_buy')} aria-label={`Mua kho mở rộng ${offer.warehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị`} aria-describedby={[!p.enabled('erp.asset_buy') && 'warehouse-buy-lock', disabled && 'warehouse-buy-disabled'].filter(Boolean).join(' ') || undefined} onClick={() => p.onCommand({ type: 'BUY_ERP_ASSET', offerId: offer.offerId })}>Mua</Button>
        </article>
      })}</div>}
      {p.rejections.filter(row => row.command.type === 'BUY_ERP_ASSET').map((row, index) => <p className="tc-erp-advanced__error" role="alert" key={index}>Server từ chối · {row.reason}</p>)}
    </section>
    <section className="tc-erp-advanced__control" data-erp-command="SELL_ERP_ASSET" aria-labelledby="warehouse-sell-title">
      <h3 className="tc-card__title" id="warehouse-sell-title">Tài sản kho sở hữu</h3>
      <p className="tc-card__sub">Bán lại không cần ERP 2★. Máy chủ kiểm tra lại sức chứa và tồn kho.</p>
      {!owner?.assets?.length ? <EmptyState title={owner?.assets ? 'Chưa có tài sản kho' : 'Chưa có dữ liệu tài sản kho'} /> : <div className="tc-erp-advanced__asset-grid">{owner.assets.map(asset => {
        const offer = content.erpAssetOffers?.find(row => row.offerId === asset.offerId)
        const reason = asset.purchasedDay >= (state.round - 1) * 7 + 1 ? 'Chỉ bán được tài sản mua từ tuần trước.'
          : !offer ? 'Chưa có điều khoản bán lại cho tài sản này.'
            : stock === null ? 'Thiếu dữ liệu SKU để kiểm tra tồn kho.'
              : BigInt(state.company.warehouseCapacityUnits) - BigInt(asset.warehouseCapacityUnits) < stock ? 'Sức chứa còn lại không đủ cho tồn kho.' : disabled
        return <article className="tc-erp-advanced__asset" key={asset.id}>
          <h4>Kho mở rộng +{asset.warehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị</h4><p>{asset.warehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị · ngày mua {asset.purchasedDay}</p>
          <p>Giá đã trả: <Money value={asset.costVnd} /></p>
          <p>Hoàn lại: {offer ? <Money value={Number(BigInt(asset.costVnd) * BigInt(offer.resaleBps) / 10000n)} /> : 'Chưa có dữ liệu'}</p>
          <Button disabled={Boolean(reason)} aria-label={`Bán lại kho mở rộng ${asset.warehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị mua ngày ${asset.purchasedDay}`} aria-describedby={reason ? `sell-reason-${asset.id}` : undefined} onClick={() => p.onCommand({ type: 'SELL_ERP_ASSET', assetId: asset.id })}>Bán lại</Button>
          {reason && <p className="tc-card__sub" id={`sell-reason-${asset.id}`}>{reason}</p>}
        </article>
      })}</div>}
      {p.rejections.filter(row => row.command.type === 'SELL_ERP_ASSET').map((row, index) => <p className="tc-erp-advanced__error" role="alert" key={index}>Server từ chối · {row.reason}</p>)}
    </section>
  </>
}

export default function ErpAdvanced(p: ErpAdvancedProps) {
  const { owner } = p
  const autoPo = owner?.policies?.autoPo
  return <Card title="ERP nâng cao · 1–3★" subtitle="Tính năng theo công nghệ đang hoạt động · dùng chung bản nháp DMS, ERP và HRMS">
    <div className="tc-stack tc-erp-advanced" aria-busy={p.pending}>
      {p.pending && <LoadingState title="Đang kiểm tra bản nháp ERP…" />}
      {p.error && <ErrorState title="Không thể xác thực bản nháp ERP" text={p.error} onRetry={p.onRetry} />}
      {p.lockedReason && <p className="tc-card__sub" role="status">{p.lockedReason}</p>}
      <p className="tc-card__sub">{owner ? 'Giá trị từ trạng thái ERP của bạn; mục chưa có chính sách dùng mặc định nhập lệnh.' : 'Máy chủ chưa gửi trạng thái ERP. Ngân sách và tài sản chưa biết; ô số 0, mã trống và tự động hóa tắt chỉ là mặc định hiển thị, không phải dữ liệu đã lưu.'}</p>
      {ERP_ADVANCED_COMMANDS.map(row => row.type === 'BUY_ERP_ASSET' ? <WarehouseAssets key={row.type} p={p} /> : <ErpAdvancedForm key={row.type} type={row.type} p={p} />)}
      <section className="tc-erp-advanced__control" aria-label="Chính sách mua hàng tự động">
        <h3 className="tc-card__title">Chính sách mua hàng tự động</h3>
        {!p.enabled('erp.auto_po') ? <><p className="tc-card__sub" role="status">Tự đặt PO đang tạm dừng vì ERP 3★ không hoạt động. Các quy tắc đã lưu không tự mua hàng.</p><Locked feature="ERP" stars={3}><Button>Chính sách mua hàng tự động</Button></Locked></> : <>
          <p className="tc-card__sub">Chỉ xem chính sách đã lưu. Chờ đủ MOQ là quy tắc máy chủ, không phải tùy chọn có thể tắt. Lệnh bổ sung theo SKU ở trên không đổi nguồn cung hoặc hạn trả trong chính sách này.</p>
          {!autoPo ? <EmptyState title="Chưa có chính sách mua hàng tự động" /> : <dl className="tc-kv">
            <dt>Tự đặt PO</dt><dd>{autoPo.enabled ? 'Bật' : 'Tắt'}</dd>
            <dt>Nguồn cung</dt><dd>{p.content.suppliers.find(row => row.id === autoPo.supplierId)?.name ?? autoPo.supplierId}</dd>
            <dt>Hạn trả (ngày)</dt><dd>{autoPo.paymentTermDays}</dd>
            <dt>Tồn tối thiểu (gói)</dt><dd>{autoPo.minQty}</dd>
            <dt>Tồn mục tiêu (gói)</dt><dd>{autoPo.targetQty}</dd>
            <dt>Trần mua (VND)</dt><dd><Money value={autoPo.maxSpendVnd} /></dd>
          </dl>}
        </>}
      </section>
      <section className="tc-erp-advanced__control" aria-label="Bản nháp ERP">
        <div className="tc-row tc-row--between tc-row--wrap"><h3 className="tc-card__title">Bản nháp ERP</h3><Button variant="plain" disabled={!p.canUndo} onClick={p.onUndo}>Hoàn tác lệnh cuối trong nháp chung</Button></div>
        <p className="tc-card__sub">Các lệnh dưới đây giữ thứ tự trong nháp chung. Hoàn tác có thể khôi phục lệnh trên tab khác.</p>
        {!p.drafts.length ? <EmptyState title="Chưa có lệnh ERP nâng cao" text="Thêm lệnh vào nháp; server kiểm tra cùng mọi lệnh từ các tab khác." />
          : <ol className="tc-draft">{p.drafts.map((command, index) => <li className="tc-draft__item" key={index}><span className="tc-draft__text">{erpAdvancedLabel(command, p.content)}</span><span className="tc-badge">Chờ chốt</span></li>)}</ol>}
      </section>
    </div>
  </Card>
}
