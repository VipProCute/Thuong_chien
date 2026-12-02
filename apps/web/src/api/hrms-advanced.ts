import { CommandSchema, HrmsCommandSchema, HrmsStateSchema, type Command, type HrmsCommand, type HrmsState, type OwnerMatchState, type PutDraftResponse } from '@tc/contracts'
import type { DraftApi, PublicContent } from '../screens/types.ts'

export const HRMS_ADVANCED_CONTROLS = [
  { type: 'HIRE', feature: 'hrms.role_hire', stars: 1, label: 'Tuyển theo khu' },
  { type: 'LAYOFF', feature: 'hrms.role_hire', stars: 1, label: 'Giảm theo khu' },
  { type: 'SET_WAGE', feature: 'hrms.wage', stars: 1, label: 'Lương theo khu' },
  { type: 'TRANSFER_STAFF', feature: 'hrms.transfer', stars: 1, label: 'Điều chuyển nhân sự' },
  { type: 'HIRE_EXPERT', feature: 'hrms.expert', stars: 2, label: 'Tuyển chuyên gia' },
  { type: 'TRAIN_STAFF', feature: 'hrms.training', stars: 2, label: 'Đào tạo nhân sự' },
  { type: 'APPOINT_MANAGER', feature: 'hrms.manager', stars: 2, label: 'Bổ nhiệm quản lý' },
  { type: 'SET_KPI', feature: 'hrms.kpi', stars: 2, label: 'Kế hoạch KPI' },
  { type: 'SET_RETENTION', feature: 'hrms.retention', stars: 2, label: 'Giữ chân nhân sự' },
  { type: 'HIRE_EXECUTIVE', feature: 'hrms.executive', stars: 3, label: 'Tuyển giám đốc' },
  { type: 'SET_HRMS_BUDGET', feature: 'hrms.budget', stars: 3, label: 'Ngân sách nhân sự' },
  { type: 'SET_AUTO_HIRE', feature: 'hrms.auto_hire', stars: 3, label: 'Tự động tuyển dụng' },
  { type: 'SET_AUTO_ALLOCATION', feature: 'hrms.auto_allocate', stars: 3, label: 'Tự động phân bổ' },
  { type: 'SET_HRMS_DELEGATION', feature: 'hrms.delegate', stars: 3, label: 'Ủy quyền giám đốc' },
] as const
export type HrmsAdvancedType = HrmsCommand['type']
export type HrmsAdvancedScope = { regionId: string; role: HrmsState['groups'][number]['role']; title: 'CFO' | 'COO' | 'CCO' | 'CTO' }
export type HrmsAdvancedSync = {
  preview: OwnerMatchState | null
  pending: boolean
  error: string | null
  rejected: PutDraftResponse['rejected']
  lockedReason?: string
  onRetry(): void
}
export const HRMS_ROLES = [{ id: 'sales', name: 'Bán hàng' }, { id: 'warehouse', name: 'Kho' }, { id: 'admin', name: 'Hành chính' }] as const
export const HRMS_TITLES = ['CFO', 'COO', 'CCO', 'CTO'] as const

export function isHrmsAdvancedCommand(command: unknown): command is HrmsCommand {
  const parsed = HrmsCommandSchema.safeParse(command)
  if (!parsed.success) return false
  const row = parsed.data
  return (row.type !== 'HIRE' && row.type !== 'LAYOFF' && row.type !== 'SET_WAGE') || row.regionId !== undefined
}
export function hrmsAdvancedLabel(command: HrmsCommand): string {
  const label = HRMS_ADVANCED_CONTROLS.find(row => row.type === command.type)!.label
  return `${label} · ${JSON.stringify(command)}`
}

function readHrms(state: OwnerMatchState) {
  if (state.hrms === undefined) return { owner: null, error: null }
  const parsed = HrmsStateSchema.safeParse(state.hrms)
  return parsed.success && parsed.data.companyId === state.company.id
    ? { owner: parsed.data, error: null }
    : { owner: null, error: 'Dữ liệu HRMS không hợp lệ hoặc không thuộc công ty của bạn.' }
}
export function hrmsAdvancedProps({ state, content, draft, sync }: {
  state: OwnerMatchState; content: PublicContent; draft: DraftApi & { canUndo?: boolean }; sync: HrmsAdvancedSync
}) {
  const validPreview = !sync.preview || (sync.preview.matchId === state.matchId && sync.preview.company.id === state.company.id
    && sync.preview.round === state.round && sync.preview.phase === state.phase && sync.preview.version >= state.version)
  const current = validPreview && !sync.pending && !sync.error ? sync.preview ?? state : state
  const { owner, error: ownerError } = readHrms(current)
  const lockedReason = sync.lockedReason || (state.phase !== 'PREPARE' || state.room?.seats.some(seat => seat.you && seat.ready)
    ? 'Đã Sẵn sàng hoặc đã hết pha chuẩn bị; không thể sửa HRMS.' : undefined)
  const error = sync.error || (!validPreview ? 'Bản xem trước HRMS đã cũ. Tải lại để thử lại.' : ownerError)
  const disabledReason = lockedReason || (sync.pending ? 'Đang kiểm tra bản nháp HRMS…' : error ? 'Bản nháp HRMS chưa được xác thực.' : undefined)
  const product = state.tech?.company.products.find(row => row.familyId === 'hrms' && row.equipped)
  const productName = content.tech?.products.find(row => row.id === product?.productId)?.publicName ?? 'HRMS'
  const enabled = (type: HrmsAdvancedType) => state.tech?.features.some(flag => flag.feature === HRMS_ADVANCED_CONTROLS.find(row => row.type === type)!.feature && flag.enabled) ?? false
  return {
    state: current, content, owner, enabled, productName, disabledReason, lockedReason, error, pending: sync.pending,
    drafts: draft.commands.filter(isHrmsAdvancedCommand), draftFull: draft.commands.length >= 50,
    rejections: sync.rejected.filter(row => isHrmsAdvancedCommand(row.command)), onRetry: sync.onRetry,
    onCommand(command: unknown) {
      const parsed = CommandSchema.safeParse(command)
      if (disabledReason || !parsed.success || !isHrmsAdvancedCommand(parsed.data) || !enabled(parsed.data.type) || draft.commands.length >= 50) return false
      draft.add(parsed.data)
      return true
    },
    canUndo: !lockedReason && !sync.pending && Boolean(draft.canUndo),
    onUndo() { if (!lockedReason && !sync.pending && draft.canUndo) draft.undo() },
  }
}
export type HrmsAdvancedProps = ReturnType<typeof hrmsAdvancedProps>

function latest<T extends { effectiveDay: number }>(rows: readonly T[]): T | undefined {
  return rows.reduce<T | undefined>((last, row) => !last || row.effectiveDay > last.effectiveDay ? row : last, undefined)
}
export function hrmsAdvancedDefault(type: HrmsAdvancedType, state: OwnerMatchState, content: PublicContent, owner: HrmsState | null, scope: HrmsAdvancedScope): HrmsCommand {
  const { regionId, role, title } = scope
  switch (type) {
    case 'HIRE': case 'LAYOFF': return { type, regionId, role, count: 1 }
    case 'SET_WAGE': return { type, regionId, role, weeklyVnd: owner?.wagePolicies.find(row => row.regionId === regionId && row.role === role)?.weeklyVnd
      ?? content.roles.find(row => row.role === role)?.baseWeeklyWageVnd ?? 0 }
    case 'TRANSFER_STAFF': return { type, role, fromRegionId: regionId, toRegionId: content.regions.find(row => row.open && row.id !== regionId)?.id ?? '', count: 1 }
    case 'HIRE_EXPERT': case 'HIRE_EXECUTIVE': return { type, regionId, profileId: '' }
    case 'TRAIN_STAFF': return { type, regionId, programId: '', count: 1 }
    case 'APPOINT_MANAGER': return { type, regionId, ruleId: '' }
    case 'SET_KPI': case 'SET_RETENTION': return { type, regionId, role, planId: latest(owner?.advanced?.policies.filter(row => row.kind === (type === 'SET_KPI' ? 'KPI' : 'RETENTION') && row.regionId === regionId && row.role === role) ?? [])?.ruleId ?? null }
    case 'SET_HRMS_BUDGET': return { type, weeklyVnd: latest(owner?.leadership?.budgets ?? [])?.weeklyVnd ?? null }
    case 'SET_AUTO_HIRE': return { type, regionId, role, policy: latest(owner?.leadership?.autoHire.filter(row => row.regionId === regionId && row.role === role) ?? [])?.policy ?? null }
    case 'SET_AUTO_ALLOCATION': return { type, role, policy: latest(owner?.leadership?.allocations.filter(row => row.role === role) ?? [])?.policy ?? null }
    case 'SET_HRMS_DELEGATION': return { type, title, scope: latest(owner?.leadership?.delegations.filter(row => row.title === title) ?? [])?.scope ?? null }
  }
}

export function hrmsAdvancedFormCommand(initial: HrmsCommand, form: FormData): HrmsCommand {
  const text = (key: string) => String(form.get(key) ?? '').trim()
  const number = (key: string) => text(key) === '' ? NaN : Number(text(key))
  const enabled = text('enabled') === 'true'
  const executiveTitle = text('executiveTitle') || null
  let command: unknown
  switch (initial.type) {
    case 'HIRE': case 'LAYOFF': command = { ...initial, count: number('count') }; break
    case 'SET_WAGE': command = { ...initial, weeklyVnd: number('weeklyVnd') }; break
    case 'TRANSFER_STAFF': command = { ...initial, toRegionId: text('toRegionId'), count: number('count') }; break
    case 'HIRE_EXPERT': case 'HIRE_EXECUTIVE': command = { ...initial, profileId: text('profileId') }; break
    case 'TRAIN_STAFF': command = { ...initial, programId: text('programId'), count: number('count') }; break
    case 'APPOINT_MANAGER': command = { ...initial, ruleId: text('ruleId') }; break
    case 'SET_KPI': case 'SET_RETENTION': command = { ...initial, planId: text('planId') || null }; break
    case 'SET_HRMS_BUDGET': command = { ...initial, weeklyVnd: enabled ? number('weeklyVnd') : null }; break
    case 'SET_AUTO_HIRE': command = { ...initial, policy: enabled ? { targetHeadcount: number('targetHeadcount'), maxHiresPerWeek: number('maxHiresPerWeek'), executiveTitle } : null }; break
    case 'SET_AUTO_ALLOCATION': command = { ...initial, policy: enabled ? {
      targets: form.getAll('targetRegion').map(String).sort().map(regionId => ({ regionId, targetHeadcount: number(`target:${regionId}`) })),
      maxTransfersPerWeek: number('maxTransfersPerWeek'), executiveTitle,
    } : null }; break
    case 'SET_HRMS_DELEGATION': command = { ...initial, scope: enabled ? {
      regionIds: form.getAll('regionIds').map(String).sort(), roles: form.getAll('roles').map(String).sort(),
      actions: form.getAll('actions').map(String).sort(), maxWeeklySpendVnd: number('maxWeeklySpendVnd'),
    } : null }; break
  }
  return HrmsCommandSchema.parse(command)
}
