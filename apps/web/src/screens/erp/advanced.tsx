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

export function ErpAdvancedForm({ type, p }: { type: ErpAdvancedType; p: ErpAdvancedProps }) {
  const id = useId()
  const [selection, setSelection] = useState({ skuId: '', supplierId: '', offerId: '', loanId: '' })
  const [invalid, setInvalid] = useState(false)
  const spec = ERP_ADVANCED_COMMANDS.find(row => row.type === type)!
  const { state, content } = p
  const skus = content.skus.filter(row => row.categoryId === state.company.categoryId)
  const skuId = skus.some(row => row.id === selection.skuId) ? selection.skuId : skus[0]?.id ?? ''
  const suppliers = content.suppliers.filter(row => row.offers.some(offer => offer.skuId === skuId)
    && content.finance?.supplierCreditTerms.some(term => term.supplierId === row.id))
  const supplierId = suppliers.some(row => row.id === selection.supplierId) ? selection.supplierId : suppliers[0]?.id ?? ''
  const creditTerm = content.finance?.supplierCreditTerms.find(row => row.supplierId === supplierId)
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
          : type === 'SET_REPLENISHMENT' && !skuId ? 'Chưa có SKU trong ngành này.' : undefined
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
          <button type="submit" className="tc-btn tc-btn--primary" disabled={disabled}>Thêm vào nháp · {spec.label}</button>
        </fieldset>
        <p className="tc-card__sub" id={`${id}-hint`}>{hint}</p>
        {reason && <p className="tc-card__sub" id={`${id}-reason`}>{reason}</p>}
        {invalid && <p className="tc-erp-advanced__error" role="alert">Chưa thêm lệnh: kiểm tra số nguyên, số tiền, hạn trả và tồn tối thiểu ≤ mục tiêu. Khoản trả gốc và lãi không được đồng thời bằng 0.</p>}
      </form>
    </>}
    {p.rejections.filter(row => row.command.type === type).map((row, index) => <p className="tc-erp-advanced__error" role="alert" key={index}><strong>Server từ chối · {erpAdvancedLabel(row.command as Parameters<typeof erpAdvancedLabel>[0], content)}</strong><br />{row.reason}</p>)}
  </section>
}

function UnavailableControl({ p, feature, stars, label, fields, children }: {
  p: ErpAdvancedProps; feature: Parameters<ErpAdvancedProps['enabled']>[0]; stars: number; label: string
  fields: [string, string | number | boolean][]; children?: ReactNode
}) {
  const id = useId()
  return <section className="tc-erp-advanced__control" aria-labelledby={`${id}-title`}>
    <h3 className="tc-card__title" id={`${id}-title`}>{label}</h3>
    {!p.enabled(feature) ? <Locked feature="ERP" stars={stars}><Button>{label}</Button></Locked> : <>
      {children}
      <fieldset disabled aria-describedby={`${id}-reason`}><legend className="tc-sr-only">{label}</legend><div className="tc-erp-advanced__fields">
        {fields.map(([name, value], index) => <label className="tc-field" key={index}><span className="tc-field__label">{name}</span>
          {typeof value === 'boolean' ? <select className="tc-select" aria-label={`${label} · ${name}`} value={String(value)} disabled><option value="false">Tắt</option><option value="true">Bật</option></select>
            : <input className="tc-input" aria-label={`${label} · ${name}`} type={typeof value === 'number' ? 'number' : 'text'} value={value} disabled readOnly />}
        </label>)}
      </div><Button disabled>{label} · Chưa khả dụng</Button></fieldset>
      <p className="tc-card__sub" id={`${id}-reason`}>Chưa có lệnh trong hợp đồng để thay đổi mục này. Chỉ xem; không lưu nháp giả.</p>
    </>}
  </section>
}

export default function ErpAdvanced(p: ErpAdvancedProps) {
  const { owner } = p
  const policies = owner?.policies
  const autoPo = policies?.autoPo
  return <Card title="ERP nâng cao · 1–3★" subtitle="Tính năng theo công nghệ đang hoạt động · dùng chung bản nháp DMS, ERP và HRMS">
    <div className="tc-stack tc-erp-advanced" aria-busy={p.pending}>
      {p.pending && <LoadingState title="Đang kiểm tra bản nháp ERP…" />}
      {p.error && <ErrorState title="Không thể xác thực bản nháp ERP" text={p.error} onRetry={p.onRetry} />}
      {p.lockedReason && <p className="tc-card__sub" role="status">{p.lockedReason}</p>}
      <p className="tc-card__sub">{owner ? 'Giá trị từ trạng thái ERP của bạn; mục chưa có chính sách dùng mặc định nhập lệnh.' : 'Máy chủ chưa gửi trạng thái ERP. Ngân sách và tài sản chưa biết; ô số 0, mã trống và tự động hóa tắt chỉ là mặc định hiển thị, không phải dữ liệu đã lưu.'}</p>
      {ERP_ADVANCED_COMMANDS.map(row => <ErpAdvancedForm key={row.type} type={row.type} p={p} />)}
      <UnavailableControl p={p} feature="erp.budget" stars={2} label="Ngân sách phòng ban" fields={owner?.budget?.departments.length
        ? owner.budget.departments.flatMap(row => [[`${row.departmentId} · hạn mức (VND)`, row.limitVnd], [`${row.departmentId} · đã giữ chỗ (VND)`, row.reservedVnd]] as [string, number][])
        : [['Mã phòng ban', ''], ['Hạn mức (VND)', 0], ['Đã giữ chỗ (VND)', 0]]} />
      <UnavailableControl p={p} feature="erp.auto_po" stars={3} label="Chính sách mua hàng tự động" fields={[
        ['Tự đặt PO', autoPo?.enabled ?? false], ['Nguồn cung', p.content.suppliers.find(row => row.id === autoPo?.supplierId)?.name ?? autoPo?.supplierId ?? ''],
        ['Hạn trả (ngày)', autoPo?.paymentTermDays ?? 0], ['Tồn tối thiểu (gói)', autoPo?.minQty ?? 0], ['Tồn mục tiêu (gói)', autoPo?.targetQty ?? 0], ['Trần mua (VND)', autoPo?.maxSpendVnd ?? 0],
      ]}><p className="tc-card__sub">Chờ đủ MOQ là quy tắc máy chủ, không phải tùy chọn có thể tắt. Lệnh bổ sung theo SKU ở trên không đổi nguồn cung hoặc hạn trả trong chính sách này.</p></UnavailableControl>
      <UnavailableControl p={p} feature="erp.asset_buy" stars={2} label="Mua tài sản kho" fields={[
        ['Mã đề nghị tài sản', ''], ['Chi phí (VND)', 0], ['Sức chứa (đơn vị)', 0],
      ]}>
        <p className="tc-card__sub">Chưa có danh mục đề nghị tài sản công khai; không tự đặt giá hoặc sức chứa.</p>
        {!owner?.assets?.length ? <EmptyState title={owner?.assets ? 'Chưa có tài sản kho' : 'Chưa có dữ liệu tài sản kho'} />
          : <ul className="tc-stack">{owner.assets.map(asset => <li key={asset.id}>{asset.id} · <Money value={asset.costVnd} /> · {asset.warehouseCapacityUnits.toLocaleString('vi-VN')} đơn vị · ngày mua {asset.purchasedDay}</li>)}</ul>}
      </UnavailableControl>
      <UnavailableControl p={p} feature="erp.investment_plan" stars={3} label="Kế hoạch đầu tư" fields={[
        ['Tự đầu tư', policies?.investmentPlan?.enabled ?? false], ['Trần đầu tư (VND)', policies?.investmentPlan?.maxSpendVnd ?? 0],
        ...(policies?.investmentPlan?.schedule.flatMap(row => [[`Tài sản ${row.assetId} · đề nghị`, row.offerId], [`Tài sản ${row.assetId} · ngày`, row.day]] as [string, string | number][]) ?? []),
      ]} />
      <UnavailableControl p={p} feature="erp.cash_floor" stars={3} label="Sàn tiền mặt" fields={[
        ['Giữ sàn tiền mặt', policies?.cashFloor?.enabled ?? false], ['Tiền mặt tối thiểu (VND)', policies?.cashFloor?.minimumVnd ?? 0],
      ]} />
      <UnavailableControl p={p} feature="erp.auto_budget" stars={3} label="Tự chia ngân sách" fields={[
        ['Tự chia ngân sách', policies?.autoBudget?.enabled ?? false],
        ...(policies?.autoBudget?.shares.length ? policies.autoBudget.shares.map(row => [`${row.departmentId} · tỷ lệ (bps)`, row.shareBps] as [string, number]) : [['Mã phòng ban', ''], ['Tỷ lệ (bps)', 0]] as [string, string | number][]),
      ]} />
      <section className="tc-erp-advanced__control" aria-label="Bản nháp ERP">
        <div className="tc-row tc-row--between tc-row--wrap"><h3 className="tc-card__title">Bản nháp ERP</h3><Button variant="plain" disabled={!p.canUndo} onClick={p.onUndo}>Hoàn tác lệnh cuối trong nháp chung</Button></div>
        <p className="tc-card__sub">Các lệnh dưới đây giữ thứ tự trong nháp chung. Hoàn tác có thể khôi phục lệnh trên tab khác.</p>
        {!p.drafts.length ? <EmptyState title="Chưa có lệnh ERP nâng cao" text="Thêm lệnh vào nháp; server kiểm tra cùng mọi lệnh từ các tab khác." />
          : <ol className="tc-draft">{p.drafts.map((command, index) => <li className="tc-draft__item" key={index}><span className="tc-draft__text">{erpAdvancedLabel(command, p.content)}</span><span className="tc-badge">Chờ chốt</span></li>)}</ol>}
      </section>
    </div>
  </Card>
}
