import { useId, useState } from 'react'
import { MAX_COMMAND_MONEY_VND } from '@tc/contracts'
import { Button, Card, EmptyState, ErrorState, Icon, LoadingState, Locked, Money } from '@tc/ui'
import { DMS_ADVANCED_CONTROLS, dmsAdvancedDefault, dmsAdvancedFormCommand, dmsAdvancedLabel, isDmsAdvancedCommand,
  type DmsAdvancedCommand, type DmsAdvancedProps, type DmsAdvancedScope } from '../../api/dms-advanced.ts'
import './advanced.css'

const segments = [{ id: 'BUDGET', name: 'Bình dân' }, { id: 'BALANCED', name: 'Trung bình' }, { id: 'PREMIUM', name: 'Cao cấp' }]
const segmentName = (segment: string | null) => segments.find(row => row.id === segment)?.name ?? 'Tất cả'
const fields: Record<string, string> = {
  discountBps: 'Chiết khấu (bps)', priceVnd: 'Giá (VND)', segment: 'Phân khúc', enabled: 'Tự động hóa',
  priceBps: 'Hệ số giá (bps)', minPriceVnd: 'Giá tối thiểu (VND)', maxPriceVnd: 'Giá tối đa (VND)',
  rivalCompanyId: 'Đối thủ công khai', budgetVnd: 'Ngân sách tối đa (VND)', exclusiveId: 'Mã đề nghị độc quyền',
  campaignId: 'Mã chiến dịch', creditLimitVnd: 'Hạn mức (VND)',
}
function Select({ label, value, options, onChange, disabled }: {
  label: string; value: string; options: { id: string; name: string }[]; onChange(value: string): void; disabled?: boolean
}) {
  return <label className="tc-field"><span className="tc-field__label">{label}</span><select className="tc-select" aria-label={label} value={value} disabled={disabled || !options.length} onChange={event => onChange(event.target.value)}>
    {!options.length && <option value="">Chưa có dữ liệu</option>}{options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
  </select></label>
}

export function DmsAdvancedForm({ initial, p }: { initial: DmsAdvancedCommand; p: DmsAdvancedProps }) {
  const id = useId()
  const [invalid, setInvalid] = useState(false)
  const spec = DMS_ADVANCED_CONTROLS.find(row => row.type === initial.type)!
  const enabled = p.enabled(initial.type)
  const { content, state } = p
  const missingScope = ('regionId' in initial && !initial.regionId) || ('skuId' in initial && !initial.skuId)
    || ('outletId' in initial && !initial.outletId) || (initial.type === 'SET_SALES_ASSIGNMENT' && !initial.assignments.length)
  const disabled = Boolean(p.disabledReason || missingScope || p.draftFull)
  const rejections = p.rejections.filter(row => row.command.type === initial.type)
  return <section className="tc-dms-advanced__control" data-dms-command={initial.type} aria-labelledby={`${id}-title`}>
    <h3 className="tc-cluster__name" id={`${id}-title`}>{spec.label}</h3>
    {!enabled ? <><Locked feature="DMS" stars={spec.stars}><Button>{spec.label}</Button></Locked>
      {((initial.type === 'SET_SEGMENT_PRICE' && p.owner?.segmentPrices?.length)
        || (initial.type === 'SET_DMS_AUTO_PRICE' && p.owner?.autoPrices?.length)
        || (initial.type === 'SET_COMPETITOR_RULE' && p.owner?.competitorRules?.length)
        || (initial.type === 'SET_DMS_AUTO_EXPAND' && p.owner?.autoExpand)) && <p className="tc-card__sub">Thiết lập đã lưu được giữ lại nhưng không hoạt động khi thiếu DMS 3★. Chính sách tự động cần được bật lại sau khi nâng sao.</p>}
    </> : <form className="tc-stack tc-stack--sm" onSubmit={event => {
      event.preventDefault()
      if (disabled) return
      try {
        const command = dmsAdvancedFormCommand(initial, new FormData(event.currentTarget))
        setInvalid(!p.onCommand(command))
      } catch { setInvalid(true) }
    }}>
      <fieldset disabled={disabled} aria-describedby={disabled ? `${id}-reason` : undefined}>
        <legend className="tc-sr-only">{spec.label}</legend>
        <div className="tc-dms-advanced__fields">
          {Object.entries(initial).map(([key, value]) => {
            const label = `${spec.label} · ${fields[key] ?? key}`
            if (key === 'type' || ['regionId', 'skuId', 'outletId'].includes(key) || (key === 'segment' && initial.type === 'SET_SEGMENT_PRICE')) return null
            if (key === 'assignments' && initial.type === 'SET_SALES_ASSIGNMENT') return initial.assignments.map(row => <label className="tc-field" key={row.regionId}>
              <span className="tc-field__label">{content.regions.find(region => region.id === row.regionId)?.name ?? row.regionId} · nhân viên</span>
              <input className="tc-input" type="number" inputMode="numeric" required min={0} max={10_000} step={1} name={`assignment:${row.regionId}`} defaultValue={row.headcount} aria-label={`${spec.label} · ${row.regionId}`} />
            </label>)
            if (key === 'regionIds' && initial.type === 'SET_DMS_AUTO_EXPAND') return <fieldset key={key} className="tc-dms-advanced__regions"><legend className="tc-field__label">Khu tự động mở rộng · chọn ít nhất một</legend>
              {content.regions.filter(row => row.open || initial.regionIds.includes(row.id)).map(row => <label key={row.id}><input type="checkbox" name="regionIds" value={row.id} defaultChecked={initial.regionIds.includes(row.id)} />{row.name}</label>)}
            </fieldset>
            const options = key === 'segment' ? [{ id: '', name: 'Tất cả' }, ...segments]
              : key === 'enabled' ? [{ id: 'false', name: 'Tắt' }, { id: 'true', name: 'Bật' }]
                : key === 'rivalCompanyId' ? state.competitors.map(row => ({ id: row.companyId, name: row.name })) : null
            return <label className="tc-field" key={key}><span className="tc-field__label">{fields[key]}</span>
              {options ? <select className="tc-select" name={key} aria-label={label} defaultValue={String(value ?? '')} required={key === 'rivalCompanyId'}>
                {!options.length && <option value="">Chưa có đối thủ công khai</option>}{options.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select> : typeof value === 'number'
                ? <input className="tc-input" type="number" inputMode="numeric" required name={key} min={0} max={key === 'discountBps' ? 10_000 : key === 'creditLimitVnd' ? Number.MAX_SAFE_INTEGER : key === 'priceBps' ? Number.MAX_SAFE_INTEGER : MAX_COMMAND_MONEY_VND} step={1} defaultValue={value} aria-label={label} />
                : <input className="tc-input" type="text" required name={key} maxLength={128} defaultValue={String(value ?? '')} aria-label={label} autoComplete="off" />}
            </label>
          })}
        </div>
        <button type="submit" className="tc-btn tc-btn--primary" disabled={disabled} aria-describedby={`${id}-hint`}>Thêm vào nháp · {spec.label}</button>
      </fieldset>
      <p className="tc-card__sub" id={`${id}-hint`}>{initial.type === 'SET_SALES_ASSIGNMENT' ? 'Gửi toàn bộ bảng phân công; server kiểm tra tổng nhân sự.'
        : 'campaignId' in initial || 'exclusiveId' in initial ? 'Chưa có danh mục đề nghị công khai. Nhập mã được cấp; server kiểm tra điều kiện và chi phí, không tự tạo chiến dịch.'
          : 'enabled' in initial ? '100 bps = 1%. Chọn giới hạn giá trước khi bật; server quyết định giá và ngân sách thực tế.'
            : 'Giá trị trong biểu mẫu chỉ trở thành lệnh nháp khi thêm; server kiểm tra khi chốt.'}</p>
      {missingScope && <p className="tc-card__sub">Chưa có khu, SKU, điểm bán hoặc nhân sự để cấu hình lệnh này.</p>}
      {disabled && <p className="tc-card__sub" id={`${id}-reason`}>{p.disabledReason ?? (p.draftFull ? 'Bản nháp đã đủ 50 lệnh.' : 'Chưa có phạm vi để cấu hình.')}</p>}
      {invalid && <p className="tc-dms-advanced__error" role="alert">Chưa thêm lệnh: kiểm tra số nguyên không âm, mã đề nghị và giới hạn giá tối thiểu ≤ tối đa; chọn ít nhất một khu cho tự động mở rộng.</p>}
    </form>}
    {rejections.map((row, index) => <p className="tc-dms-advanced__error" role="alert" key={index}><strong>Server từ chối · {isDmsAdvancedCommand(row.command) ? dmsAdvancedLabel(row.command) : spec.label}</strong><br />{row.reason}</p>)}
  </section>
}

export function Campaigns({ p }: { p: DmsAdvancedProps }) {
  const { content, state, owner } = p
  const target = owner?.targetSegment ?? null
  const skus = content.skus.filter(row => row.categoryId === state.company.categoryId)
  const offers = (content.operations?.dms?.campaignTerms ?? []).filter(row => row.regionId === state.company.regionId
    && skus.some(sku => sku.id === row.skuId) && (!target || row.segment === target))
  const day = (state.round - 1) * 7 + 1
  return <section className="tc-stack tc-stack--sm" aria-label="Chiến dịch DMS">
    <h3 className="tc-cluster__name">Chiến dịch khuyến mãi và tiếp thị</h3>
    {!offers.length && <EmptyState title="Chưa có đề nghị chiến dịch" text="Không có chiến dịch phù hợp với khu, SKU và phân khúc hiện tại." />}
    <div className="tc-dms-advanced__grid">{offers.map(offer => {
      const type = offer.kind === 'PROMOTION' ? 'RUN_PROMOTION' : 'RUN_MARKETING'
      const pending = p.drafts.some(command => (command.type === 'RUN_PROMOTION' || command.type === 'RUN_MARKETING') && command.campaignId === offer.id)
      const reason = !p.enabled(type) ? 'Cần DMS 2★ để chạy chiến dịch.'
        : p.disabledReason ?? (p.draftFull ? 'Bản nháp đã đủ 50 lệnh.'
          : pending ? 'Chiến dịch đã có trong bản nháp.'
            : owner?.campaigns?.some(row => row.id === offer.id) ? 'Chiến dịch đã mua.'
              : offer.segment !== target ? 'Chọn phân khúc mục tiêu phù hợp trước khi chạy.'
                : offer.costVnd > state.company.cash ? 'Không đủ tiền mặt sau các lệnh nháp.' : '')
      return <article className="tc-dms-advanced__control" key={offer.id}>
        <h4 className="tc-cluster__name">{offer.kind === 'PROMOTION' ? 'Khuyến mãi' : 'Tiếp thị'} · {skus.find(row => row.id === offer.skuId)?.name}</h4>
        <p className="tc-card__sub">Phân khúc: {segmentName(offer.segment)} · {offer.durationDays} ngày · {offer.dailyProspects.toLocaleString('vi-VN')} khách hàng tiềm năng/ngày</p>
        <p>Chi phí: <Money value={offer.costVnd} /></p>
        <Button disabled={Boolean(reason)} aria-describedby={reason ? `campaign-reason-${offer.id}` : undefined} onClick={() => p.onCommand({ type, campaignId: offer.id, budgetVnd: offer.costVnd })}>Chạy · {offer.kind === 'PROMOTION' ? 'khuyến mãi' : 'tiếp thị'} · {skus.find(row => row.id === offer.skuId)?.name} · {segmentName(offer.segment)}</Button>
        {reason && <p className="tc-card__sub" id={`campaign-reason-${offer.id}`}>{reason}</p>}
      </article>
    })}</div>
    {p.rejections.filter(row => row.command.type === 'RUN_PROMOTION' || row.command.type === 'RUN_MARKETING').map((row, index) => <p className="tc-dms-advanced__error" role="alert" key={index}><strong>Server từ chối chiến dịch</strong><br />{row.reason}</p>)}
    <h3 className="tc-cluster__name">Chiến dịch đã cam kết</h3>
    {owner?.campaigns?.length ? <ul className="tc-draft">{owner.campaigns.map(row => <li className="tc-draft__item" key={row.id}><span>
      {row.kind === 'PROMOTION' ? 'Khuyến mãi' : 'Tiếp thị'} · {content.skus.find(sku => sku.id === row.skuId)?.name ?? 'SKU không còn trong danh mục'} · {segmentName(row.segment)} · <Money value={row.costVnd} /><br />
      {p.drafts.some(command => (command.type === 'RUN_PROMOTION' || command.type === 'RUN_MARKETING') && command.campaignId === row.id) ? 'Đang chờ chốt nháp' : day >= row.endDay ? 'Đã hết hạn' : !p.enabled(row.kind === 'PROMOTION' ? 'RUN_PROMOTION' : 'RUN_MARKETING') ? 'Tạm dừng khi hạ sao' : day < row.committedDay ? 'Chờ bắt đầu' : 'Đang chạy'} · Bắt đầu ngày {row.committedDay} · Kết thúc trước ngày {row.endDay}
    </span></li>)}</ul> : <p className="tc-card__sub">Chưa có chiến dịch đã cam kết.</p>}
  </section>
}

export default function DmsAdvanced(p: DmsAdvancedProps) {
  const [selection, setSelection] = useState({ regionId: '', skuId: '', outletId: '', segment: 'BALANCED' as DmsAdvancedScope['segment'] })
  const { content, state, owner } = p
  const regions = content.regions.filter(row => row.open)
  const skus = content.skus.filter(row => row.categoryId === state.company.categoryId)
  const outlets = content.outlets.filter(row => state.company.partnerOutletIds.includes(row.id)).map(row => ({ id: row.id, name: `${content.clusters.find(cluster => cluster.id === row.clusterId)?.name ?? 'Điểm bán'} · ${row.id}` }))
  const scope: DmsAdvancedScope = {
    regionId: regions.some(row => row.id === selection.regionId) ? selection.regionId : regions.find(row => row.id === state.company.regionId)?.id ?? regions[0]?.id ?? '',
    skuId: skus.some(row => row.id === selection.skuId) ? selection.skuId : skus[0]?.id ?? '',
    outletId: outlets.some(row => row.id === selection.outletId) ? selection.outletId : outlets[0]?.id ?? '', segment: selection.segment,
  }
  return <Card title="DMS nâng cao · 1–3★" subtitle="Tính năng theo công nghệ đang hoạt động · dùng chung bản nháp DMS, ERP và HRMS">
    <div className="tc-stack tc-dms-advanced" aria-busy={p.pending}>
      {p.pending && <LoadingState title="Đang kiểm tra bản nháp DMS…" />}
      {p.error && <ErrorState title="Không thể xác thực bản nháp DMS" text={p.error} onRetry={p.onRetry} />}
      {p.lockedReason && <p className="tc-card__sub" role="status"><Icon name="lock" /> {p.lockedReason}</p>}
      {!owner && <p className="tc-card__sub">Máy chủ chưa gửi trạng thái DMS. Các ô bên dưới là mặc định nhập lệnh, không phải chính sách đã lưu: số lượng, chiết khấu và ngân sách 0; tự động hóa tắt; giá lấy từ giá SKU hoặc giá tham chiếu công khai.</p>}
      {owner && <p className="tc-card__sub">Giá trị từ trạng thái DMS của bạn; mục chưa có chính sách dùng mặc định nhập lệnh, tự động hóa tắt.</p>}
      {owner && !p.enabled('SET_SEGMENT_PRICE') && <p className="tc-card__sub">Khi thiếu DMS 3★, giá phân khúc và định giá tự động không áp dụng. Giá dùng giá theo khu nếu DMS 2★ đang hoạt động và có giá khu; nếu không dùng giá SKU khi DMS đang hoạt động, rồi giá chung. Chiết khấu hợp lệ chỉ áp dụng khi DMS đang hoạt động; đơn đã ký giữ giá đã ký.</p>}
      <div className="tc-dms-advanced__scope">
        <Select label="Khu áp dụng DMS" value={scope.regionId} options={regions} disabled={Boolean(p.disabledReason)} onChange={regionId => setSelection(old => ({ ...old, regionId }))} />
        <Select label="SKU áp dụng DMS" value={scope.skuId} options={skus} disabled={Boolean(p.disabledReason)} onChange={skuId => setSelection(old => ({ ...old, skuId }))} />
        <Select label="Điểm bán áp dụng DMS" value={scope.outletId} options={outlets} disabled={Boolean(p.disabledReason)} onChange={outletId => setSelection(old => ({ ...old, outletId }))} />
        <Select label="Phân khúc cho giá riêng" value={scope.segment} options={segments} disabled={Boolean(p.disabledReason)} onChange={segment => setSelection(old => ({ ...old, segment: segment as DmsAdvancedScope['segment'] }))} />
      </div>
      {!skus.length && <EmptyState title="Chưa có SKU trong ngành" text="Các lệnh không cần SKU vẫn có thể cấu hình khi được mở khóa." />}
      <Campaigns p={p} />
      <div className="tc-dms-advanced__grid">{DMS_ADVANCED_CONTROLS.filter(spec => spec.type !== 'RUN_PROMOTION' && spec.type !== 'RUN_MARKETING').map(spec => {
        const initial = dmsAdvancedDefault(spec.type, state, content, owner, scope)
        return <DmsAdvancedForm key={JSON.stringify(initial)} initial={initial} p={p} />
      })}</div>
      {Boolean(owner?.exclusives?.length) && <section aria-label="Cam kết DMS đã ký"><h3 className="tc-cluster__name">Cam kết độc quyền đã ký · giữ nguyên khi mất sao</h3><ul className="tc-draft">{(owner?.exclusives ?? []).map(row => <li className="tc-draft__item" key={row.id}><span>{row.id} · <Money value={row.costVnd} /> · ngày {row.committedDay}–{row.endDay}</span></li>)}</ul></section>}
      <section aria-label="Bản nháp DMS nâng cao" className="tc-stack tc-stack--sm">
        <h3 className="tc-cluster__name">Nháp DMS nâng cao · {p.drafts.length} lệnh</h3>
        {p.drafts.length ? <ol className="tc-draft">{p.drafts.map((command, index) => <li className="tc-draft__item" key={index}><span>{dmsAdvancedLabel(command)}</span></li>)}</ol>
          : <EmptyState title="Chưa có lệnh DMS nâng cao" text="Thêm một thay đổi ở trên. Chính sách chỉ được áp dụng sau khi server chấp nhận bản nháp." />}
        <Button disabled={!p.canUndo} onClick={p.onUndo}><Icon name="undo" />Hoàn tác thay đổi cuối · nháp chung</Button>
        <p className="tc-card__sub">Hoàn tác theo lịch sử nháp chung, kể cả ERP, HRMS và công nghệ. Lệnh bị từ chối vẫn được giữ để hoàn tác.</p>
      </section>
    </div>
  </Card>
}
