import { useId, useState } from 'react'
import type { HrmsCommand } from '@tc/contracts'
import { Button, Card, EmptyState, ErrorState, LoadingState, Locked } from '@tc/ui'
import { HRMS_ADVANCED_CONTROLS, HRMS_ROLES, HRMS_TITLES, hrmsAdvancedDefault, hrmsAdvancedFormCommand, hrmsAdvancedLabel, type HrmsAdvancedProps, type HrmsAdvancedScope } from '../../api/hrms-advanced.ts'
import './advanced.css'

function NumberField({ label, name, value, min = 0, max = 10_000 }: { label: string; name: string; value: number; min?: number; max?: number }) {
  return <label className="tc-field"><span className="tc-field__label">{label}</span><input className="tc-input" type="number" inputMode="numeric" name={name} defaultValue={value} required min={min} max={max} step={1} /></label>
}
function CodeField({ label, name, value = '', optional = false }: { label: string; name: string; value?: string; optional?: boolean }) {
  return <label className="tc-field"><span className="tc-field__label">{label}</span><input className="tc-input" type="text" name={name} defaultValue={value} required={!optional} maxLength={80} autoComplete="off" />{optional && <span className="tc-field__hint">Để trống để tắt kế hoạch.</span>}</label>
}
function ExecutiveField({ value }: { value: string | null }) {
  return <label className="tc-field"><span className="tc-field__label">Giám đốc được ủy quyền</span><select className="tc-select" name="executiveTitle" defaultValue={value ?? ''}><option value="">Không ủy quyền</option>{HRMS_TITLES.map(title => <option key={title}>{title}</option>)}</select></label>
}

export function HrmsAdvancedForm({ initial, p }: { initial: HrmsCommand; p: HrmsAdvancedProps }) {
  const id = useId()
  const spec = HRMS_ADVANCED_CONTROLS.find(row => row.type === initial.type)!
  const nullable = initial.type === 'SET_HRMS_BUDGET' || initial.type === 'SET_AUTO_HIRE' || initial.type === 'SET_AUTO_ALLOCATION' || initial.type === 'SET_HRMS_DELEGATION'
  const savedEnabled = initial.type === 'SET_HRMS_BUDGET' ? initial.weeklyVnd !== null : 'policy' in initial ? initial.policy !== null : 'scope' in initial ? initial.scope !== null : false
  const [enabled, setEnabled] = useState(savedEnabled)
  const [invalid, setInvalid] = useState(false)
  const missingScope = ('regionId' in initial && !initial.regionId) || ('fromRegionId' in initial && !initial.fromRegionId)
  const disabled = Boolean(p.disabledReason || missingScope || p.draftFull)
  const regions = p.content.regions
  const rejections = p.rejections.filter(row => row.command.type === initial.type)
  const body = (() => {
    switch (initial.type) {
      case 'HIRE': case 'LAYOFF': return <NumberField label="Số người" name="count" value={initial.count} min={1} />
      case 'SET_WAGE': return <NumberField label="Lương / người / tuần (VND)" name="weeklyVnd" value={initial.weeklyVnd} max={1_000_000_000_000} />
      case 'TRANSFER_STAFF': return <><label className="tc-field"><span className="tc-field__label">Khu chuyển đến</span><select className="tc-select" name="toRegionId" defaultValue={initial.toRegionId} required><option value="" disabled>Chọn khu khác</option>{regions.filter(row => row.id !== initial.fromRegionId).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label><NumberField label="Số người điều chuyển" name="count" value={initial.count} min={1} /></>
      case 'HIRE_EXPERT': case 'HIRE_EXECUTIVE': return <CodeField label="Mã hồ sơ được cấp" name="profileId" value={initial.profileId} />
      case 'TRAIN_STAFF': return <><CodeField label="Mã chương trình được cấp" name="programId" value={initial.programId} /><NumberField label="Số người đào tạo" name="count" value={initial.count} min={1} /></>
      case 'APPOINT_MANAGER': return <CodeField label="Mã quy tắc bổ nhiệm được cấp" name="ruleId" value={initial.ruleId} />
      case 'SET_KPI': case 'SET_RETENTION': return <CodeField label="Mã kế hoạch được cấp" name="planId" value={initial.planId ?? ''} optional />
      case 'SET_HRMS_BUDGET': return <NumberField label="Ngân sách / tuần (VND)" name="weeklyVnd" value={initial.weeklyVnd ?? 0} max={Number.MAX_SAFE_INTEGER} />
      case 'SET_AUTO_HIRE': return <><NumberField label="Nhân sự mục tiêu" name="targetHeadcount" value={initial.policy?.targetHeadcount ?? 0} /><NumberField label="Tuyển tối đa / tuần" name="maxHiresPerWeek" value={initial.policy?.maxHiresPerWeek ?? 1} min={1} /><ExecutiveField value={initial.policy?.executiveTitle ?? null} /></>
      case 'SET_AUTO_ALLOCATION': return <><fieldset className="tc-hrms-advanced__choices"><legend className="tc-field__label">Khu phân bổ · chọn 2–5 khu</legend>{regions.map(row => <div className="tc-hrms-advanced__target" key={row.id}><label><input type="checkbox" name="targetRegion" value={row.id} defaultChecked={initial.policy?.targets.some(target => target.regionId === row.id) ?? false} />{row.name}</label><NumberField label={`Mục tiêu · ${row.name}`} name={`target:${row.id}`} value={initial.policy?.targets.find(target => target.regionId === row.id)?.targetHeadcount ?? 0} /></div>)}</fieldset><NumberField label="Điều chuyển tối đa / tuần" name="maxTransfersPerWeek" value={initial.policy?.maxTransfersPerWeek ?? 1} min={1} /><ExecutiveField value={initial.policy?.executiveTitle ?? null} /></>
      case 'SET_HRMS_DELEGATION': return <><fieldset className="tc-hrms-advanced__choices"><legend className="tc-field__label">Khu được ủy quyền · chọn ít nhất một</legend>{regions.map(row => <label key={row.id}><input type="checkbox" name="regionIds" value={row.id} defaultChecked={initial.scope?.regionIds.includes(row.id) ?? false} />{row.name}</label>)}</fieldset><fieldset className="tc-hrms-advanced__choices"><legend className="tc-field__label">Vai trò được ủy quyền · chọn ít nhất một</legend>{HRMS_ROLES.map(row => <label key={row.id}><input type="checkbox" name="roles" value={row.id} defaultChecked={initial.scope?.roles.includes(row.id) ?? false} />{row.name}</label>)}</fieldset><fieldset className="tc-hrms-advanced__choices"><legend className="tc-field__label">Hành động được ủy quyền · chọn ít nhất một</legend>{(['HIRE', 'TRANSFER_STAFF'] as const).map(action => <label key={action}><input type="checkbox" name="actions" value={action} defaultChecked={initial.scope?.actions.includes(action) ?? false} />{action === 'HIRE' ? 'Tuyển dụng' : 'Điều chuyển'}</label>)}</fieldset><NumberField label="Chi tối đa / tuần (VND)" name="maxWeeklySpendVnd" value={initial.scope?.maxWeeklySpendVnd ?? 0} max={Number.MAX_SAFE_INTEGER} /></>
    }
  })()
  return <section className="tc-hrms-advanced__control" data-hrms-command={initial.type} aria-labelledby={`${id}-title`}>
    <h3 className="tc-cluster__name" id={`${id}-title`}>{spec.label}</h3>
    {!p.enabled(initial.type) ? <Locked feature={p.productName} stars={spec.stars}><Button>{spec.label}</Button></Locked> : <form className="tc-stack tc-stack--sm" aria-label={spec.label} aria-invalid={invalid || undefined} aria-describedby={invalid ? `${id}-error` : undefined} onSubmit={event => {
      event.preventDefault()
      if (disabled) return
      try { setInvalid(!p.onCommand(hrmsAdvancedFormCommand(initial, new FormData(event.currentTarget)))) } catch { setInvalid(true) }
    }}>
      <fieldset disabled={disabled} aria-describedby={disabled ? `${id}-reason` : undefined}>
        <legend className="tc-sr-only">{spec.label}</legend>
        {nullable && <label className="tc-field"><span className="tc-field__label">Trạng thái chính sách</span><select className="tc-select" name="enabled" value={String(enabled)} onChange={event => setEnabled(event.target.value === 'true')}><option value="false">Tắt / không đặt giới hạn</option><option value="true">Bật / đặt giới hạn</option></select></label>}
        <fieldset disabled={nullable && !enabled} className="tc-hrms-advanced__fields"><legend className="tc-sr-only">Thông số {spec.label}</legend>{body}</fieldset>
        <button type="submit" className="tc-btn tc-btn--primary" disabled={disabled} aria-describedby={`${id}-hint`}>Thêm vào nháp · {spec.label}</button>
      </fieldset>
      <p className="tc-card__sub" id={`${id}-hint`}>{['HIRE_EXPERT', 'HIRE_EXECUTIVE', 'TRAIN_STAFF', 'APPOINT_MANAGER', 'SET_KPI', 'SET_RETENTION'].includes(initial.type)
        ? 'Chưa có danh mục công khai. Nhập mã được cấp; server kiểm tra hồ sơ, vai trò, chi phí và điều kiện. Không tự tạo mã.'
        : nullable ? 'Tắt gửi giá trị null. 0 là giới hạn bằng 0, không phải không giới hạn. Server kiểm tra ngân sách và quyền tự động hóa.'
          : 'Chỉ thêm lệnh nháp; server kiểm tra nhân sự, lương và hiệu lực. Không tính chi phí có thẩm quyền tại đây.'}</p>
      {disabled && <p className="tc-card__sub" id={`${id}-reason`}>{p.disabledReason ?? (p.draftFull ? 'Bản nháp đã đủ 50 lệnh.' : 'Chưa có khu áp dụng.')}</p>}
      {invalid && <p className="tc-hrms-advanced__error" role="alert" id={`${id}-error`}>Chưa thêm lệnh: kiểm tra mã, số nguyên trong giới hạn, chọn 2–5 khu phân bổ hoặc ít nhất một khu, vai trò và hành động khi ủy quyền.</p>}
    </form>}
    {rejections.map((row, index) => <p className="tc-hrms-advanced__error" role="alert" key={index}><strong>Server từ chối · {hrmsAdvancedLabel(row.command as HrmsCommand)}</strong><br />{row.reason}</p>)}
  </section>
}

export default function HrmsAdvanced(p: HrmsAdvancedProps) {
  const [selection, setSelection] = useState<HrmsAdvancedScope>({ regionId: '', role: 'sales', title: 'CFO' })
  const { state, content, owner } = p
  const scope = { ...selection, regionId: content.regions.some(row => row.id === selection.regionId) ? selection.regionId : content.regions.find(row => row.id === state.company.regionId)?.id ?? content.regions[0]?.id ?? '' }
  return <Card title="HRMS nâng cao · 1–3★" subtitle="Tính năng theo công nghệ đang hoạt động · bản nháp chung DMS, ERP và HRMS">
    <div className="tc-stack tc-hrms-advanced" aria-busy={p.pending}>
      {p.pending && <LoadingState title="Đang kiểm tra bản nháp HRMS…" />}
      {p.error && <ErrorState title="Không thể xác thực bản nháp HRMS" text={p.error} onRetry={p.onRetry} />}
      {p.lockedReason && <p className="tc-card__sub" role="status">{p.lockedReason}</p>}
      {!owner ? <p className="tc-card__sub">Máy chủ chưa gửi trạng thái HRMS theo khu. Các ô là mặc định nhập lệnh, không phải giá trị đã lưu: số người 1, lương mặc định theo vai trò; chính sách tắt, mục tiêu và ngân sách 0, giới hạn hành động 1/tuần, mã hồ sơ để trống.</p>
        : <p className="tc-card__sub">Giá trị từ trạng thái HRMS của bạn; chính sách có lịch hiển thị lần đặt gần nhất, kể cả lịch tương lai. Mục chưa có dùng mặc định nhập lệnh, không phải chính sách đã lưu.</p>}
      <p className="tc-card__sub">HRMS 3★ không tự tuyển hoặc điều chuyển chỉ vì được trang bị. Cần cấu hình chính sách hợp lệ và phạm vi ủy quyền nếu dùng giám đốc.</p>
      <div className="tc-hrms-advanced__scope">
        <label className="tc-field"><span className="tc-field__label">Khu áp dụng HRMS</span><select className="tc-select" value={scope.regionId} disabled={Boolean(p.disabledReason) || !content.regions.length} onChange={event => setSelection(old => ({ ...old, regionId: event.target.value }))}>{!content.regions.length && <option value="">Chưa có khu</option>}{content.regions.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
        <label className="tc-field"><span className="tc-field__label">Vai trò áp dụng HRMS</span><select className="tc-select" value={scope.role} disabled={Boolean(p.disabledReason)} onChange={event => setSelection(old => ({ ...old, role: event.target.value as HrmsAdvancedScope['role'] }))}>{HRMS_ROLES.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}</select></label>
        <label className="tc-field"><span className="tc-field__label">Chức danh nhận ủy quyền</span><select className="tc-select" value={scope.title} disabled={Boolean(p.disabledReason)} onChange={event => setSelection(old => ({ ...old, title: event.target.value as HrmsAdvancedScope['title'] }))}>{HRMS_TITLES.map(title => <option key={title}>{title}</option>)}</select></label>
      </div>
      {!content.regions.length && <EmptyState title="Chưa có khu áp dụng" text="Tải lại danh mục trận đấu để cấu hình nhân sự theo khu." />}
      {owner && <section aria-label="Nhân sự HRMS theo khu"><h3 className="tc-cluster__name">Nhân sự đã ghi nhận · khu và vai trò đang chọn</h3>{owner.groups.some(row => row.regionId === scope.regionId && row.role === scope.role)
        ? <ul className="tc-draft">{owner.groups.filter(row => row.regionId === scope.regionId && row.role === scope.role).map((row, index) => <li className="tc-draft__item" key={index}>{row.headcount} người · {row.weeklyWageVnd.toLocaleString('vi-VN')}đ/người/tuần · nhận việc ngày {row.effectiveDay}{row.expertProfileId && ` · chuyên gia ${row.expertProfileId}`}{row.executiveProfileId && ` · giám đốc ${row.executiveProfileId}`}{row.manager && ` · quản lý từ ngày ${row.manager.effectiveDay}`}{row.training && ` · đào tạo ngày ${row.training.startDay}–${row.training.endDay}`}</li>)}</ul>
        : <EmptyState title="Chưa có nhân sự tại phạm vi này" text="Nhân sự đã ghi nhận ở khu và vai trò khác không được cộng vào đây." />}</section>}
      <div className="tc-hrms-advanced__grid">{HRMS_ADVANCED_CONTROLS.map(spec => {
        const initial = hrmsAdvancedDefault(spec.type, state, content, owner, scope)
        return <HrmsAdvancedForm key={`${JSON.stringify(scope)}:${JSON.stringify(initial)}`} initial={initial} p={p} />
      })}</div>
      <section aria-label="Bản nháp HRMS nâng cao" className="tc-stack tc-stack--sm"><h3 className="tc-cluster__name">Nháp HRMS · {p.drafts.length} lệnh</h3>
        {p.drafts.length ? <ol className="tc-draft">{p.drafts.map((command, index) => <li className="tc-draft__item" key={index}>{hrmsAdvancedLabel(command)}</li>)}</ol> : <EmptyState title="Chưa có lệnh nhân sự" text="Thêm thay đổi ở trên; chỉ lệnh được server chấp nhận mới có thể chốt." />}
        <Button disabled={!p.canUndo} onClick={p.onUndo}>Hoàn tác thay đổi cuối · nháp chung</Button>
        <p className="tc-card__sub">Hoàn tác theo lịch sử nháp chung, kể cả DMS, ERP và công nghệ. Lệnh bị từ chối vẫn được giữ để hoàn tác.</p>
      </section>
    </div>
  </Card>
}
