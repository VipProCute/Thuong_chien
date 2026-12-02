import { CommandSchema, DmsCommandSchemas, DmsStateSchema, type Command, type DmsState, type OwnerMatchState, type PutDraftResponse } from '@tc/contracts'
import type { DraftApi, PublicContent } from '../screens/types.ts'

export const DMS_ADVANCED_CONTROLS = [
  { type: 'SET_SALES_ASSIGNMENT', feature: 'dms.sales_assignment', stars: 1, label: 'Phân công nhân viên kinh doanh' },
  { type: 'SET_DISCOUNT', feature: 'dms.discount', stars: 1, label: 'Chiết khấu điểm bán' },
  { type: 'SET_REGION_PRICE', feature: 'dms.region_price', stars: 2, label: 'Giá theo khu' },
  { type: 'SET_TARGET_SEGMENT', feature: 'dms.segment', stars: 2, label: 'Phân khúc mục tiêu' },
  { type: 'SET_DMS_CREDIT_POLICY', feature: 'dms.credit_policy', stars: 2, label: 'Hạn mức công nợ điểm bán' },
  { type: 'RUN_PROMOTION', feature: 'dms.promotion', stars: 2, label: 'Chạy khuyến mãi' },
  { type: 'RUN_MARKETING', feature: 'dms.marketing', stars: 2, label: 'Chạy tiếp thị' },
  { type: 'SET_SEGMENT_PRICE', feature: 'dms.segment_price', stars: 3, label: 'Giá theo phân khúc' },
  { type: 'SET_DMS_AUTO_PRICE', feature: 'dms.auto_price', stars: 3, label: 'Tự động định giá' },
  { type: 'SET_COMPETITOR_RULE', feature: 'dms.competitor_rule', stars: 3, label: 'Bám giá đối thủ' },
  { type: 'SET_DMS_AUTO_EXPAND', feature: 'dms.auto_expand', stars: 3, label: 'Tự động mở rộng' },
  { type: 'SIGN_DMS_EXCLUSIVE', feature: 'dms.exclusive', stars: 3, label: 'Ký độc quyền điểm bán' },
] as const
export type DmsAdvancedType = typeof DMS_ADVANCED_CONTROLS[number]['type']
export type DmsAdvancedCommand = Extract<Command, { type: DmsAdvancedType }>
export type DmsAdvancedSync = {
  preview: OwnerMatchState | null
  pending: boolean
  error: string | null
  rejected: PutDraftResponse['rejected']
  lockedReason?: string
  onRetry(): void
}
export type DmsAdvancedScope = { regionId: string; skuId: string; outletId: string; segment: 'BUDGET' | 'BALANCED' | 'PREMIUM' }

export function isDmsAdvancedCommand(command: unknown): command is DmsAdvancedCommand {
  return DmsCommandSchemas.some(schema => schema.safeParse(command).success)
}
export function dmsAdvancedLabel(command: DmsAdvancedCommand): string {
  const label = DMS_ADVANCED_CONTROLS.find(row => row.type === command.type)!.label
  const values = Object.entries(command).filter(([key]) => key !== 'type').map(([key, value]) =>
    `${key}: ${Array.isArray(value) ? JSON.stringify(value) : value === null ? 'không chọn' : String(value)}`)
  return `${label} · ${values.join(' · ')}`
}

function readDms(state: OwnerMatchState) {
  if (state.dms === undefined) return { owner: null, error: null }
  const parsed = DmsStateSchema.safeParse(state.dms)
  if (!parsed.success || parsed.data.companyId !== state.company.id) return { owner: null, error: 'Dữ liệu DMS không hợp lệ hoặc không thuộc công ty của bạn.' }
  return { owner: parsed.data, error: null }
}

export function dmsAdvancedProps({ state, content, draft, sync }: {
  state: OwnerMatchState; content: PublicContent; draft: DraftApi & { canUndo?: boolean }; sync: DmsAdvancedSync
}) {
  const validPreview = !sync.preview || (sync.preview.matchId === state.matchId && sync.preview.round === state.round
    && sync.preview.company.id === state.company.id && sync.preview.phase === state.phase && sync.preview.version >= state.version)
  const current = validPreview && !sync.pending && !sync.error ? sync.preview ?? state : state
  const { owner, error: ownerError } = readDms(current)
  const lockedReason = sync.lockedReason || (state.phase !== 'PREPARE' || state.room?.seats.some(seat => seat.you && seat.ready)
    ? 'Đã Sẵn sàng hoặc đã hết pha chuẩn bị; không thể sửa DMS.' : undefined)
  const error = sync.error || (!validPreview ? 'Bản xem trước DMS đã cũ. Tải lại để thử lại.' : ownerError)
  const disabledReason = lockedReason || (sync.pending ? 'Đang kiểm tra bản nháp DMS…' : error ? 'Bản nháp DMS chưa được xác thực.' : undefined)
  const enabled = (type: DmsAdvancedType) => state.tech?.features.some(flag => flag.feature === DMS_ADVANCED_CONTROLS.find(row => row.type === type)!.feature && flag.enabled) ?? false
  const canUndo = !lockedReason && !sync.pending && draft.commands.length > 0 && draft.canUndo !== false
  return {
    state: current, content, owner, enabled, disabledReason, lockedReason, error, pending: sync.pending,
    drafts: draft.commands.filter(isDmsAdvancedCommand), draftFull: draft.commands.length >= 50,
    rejections: sync.rejected.filter(row => isDmsAdvancedCommand(row.command)),
    onRetry: sync.onRetry,
    onCommand(command: unknown) {
      const parsed = CommandSchema.safeParse(command)
      if (!disabledReason && parsed.success && isDmsAdvancedCommand(parsed.data) && enabled(parsed.data.type) && draft.commands.length < 50) {
        draft.add(parsed.data)
        return true
      }
      return false
    },
    canUndo,
    onUndo() { if (canUndo) draft.undo() },
  }
}
export type DmsAdvancedProps = ReturnType<typeof dmsAdvancedProps>

export function dmsAdvancedDefault(type: DmsAdvancedType, state: OwnerMatchState, content: PublicContent, owner: DmsState | null, scope: DmsAdvancedScope): DmsAdvancedCommand {
  const { regionId, skuId, outletId, segment } = scope
  const price = (owner?.regionPrices ?? []).find(row => row.regionId === regionId && row.skuId === skuId)
  const basePrice = state.company.policies.prices.find(row => row.skuId === skuId)?.priceVnd
    ?? content.skus.find(row => row.id === skuId)?.wholesalePriceVnd ?? 0
  const bounds = { regionId, skuId, enabled: false, priceBps: 10_000, minPriceVnd: 0, maxPriceVnd: 0 }
  switch (type) {
    case 'SET_SALES_ASSIGNMENT': return { type, assignments: [...(owner?.salesAssignments ?? []),
      ...content.regions.filter(row => row.open && !owner?.salesAssignments.some(item => item.regionId === row.id)).map(row => ({ regionId: row.id, headcount: 0 }))].sort((a, b) => a.regionId.localeCompare(b.regionId)) }
    case 'SET_DISCOUNT': return { type, outletId, skuId, discountBps: owner?.discounts.find(row => row.outletId === outletId && row.skuId === skuId)?.discountBps ?? 0 }
    case 'SET_REGION_PRICE': return { type, regionId, skuId, priceVnd: price?.priceVnd ?? basePrice }
    case 'SET_TARGET_SEGMENT': return { type, segment: owner?.targetSegment ?? null }
    case 'SET_SEGMENT_PRICE': return { type, regionId, skuId, segment, priceVnd: owner?.segmentPrices?.find(row => row.regionId === regionId && row.skuId === skuId && row.segment === segment)?.priceVnd ?? price?.priceVnd ?? basePrice }
    case 'SET_DMS_AUTO_PRICE': return { type, ...(owner?.autoPrices?.find(row => row.regionId === regionId && row.skuId === skuId) ?? bounds) }
    case 'SET_COMPETITOR_RULE': return { type, ...(owner?.competitorRules?.find(row => row.regionId === regionId && row.skuId === skuId) ?? { ...bounds, rivalCompanyId: state.competitors[0]?.companyId ?? '' }) }
    case 'SET_DMS_AUTO_EXPAND': return { type, ...(owner?.autoExpand ?? { enabled: false, regionIds: regionId ? [regionId] : [], budgetVnd: 0 }) }
    case 'SET_DMS_CREDIT_POLICY': return { type, outletId, creditLimitVnd: owner?.creditPolicies?.find(row => row.outletId === outletId)?.creditLimitVnd ?? 0 }
    case 'SIGN_DMS_EXCLUSIVE': return { type, exclusiveId: '', budgetVnd: 0 }
    case 'RUN_PROMOTION': case 'RUN_MARKETING': return { type, campaignId: '', budgetVnd: 0 }
  }
}

export function dmsAdvancedFormCommand(initial: DmsAdvancedCommand, form: FormData): DmsAdvancedCommand {
  const result: Record<string, unknown> = { ...initial }
  for (const [key, value] of Object.entries(initial)) {
    if (key === 'assignments' && initial.type === 'SET_SALES_ASSIGNMENT') {
      result.assignments = initial.assignments.map(row => ({ ...row, headcount: form.get(`assignment:${row.regionId}`) === '' ? NaN : Number(form.get(`assignment:${row.regionId}`) ?? NaN) }))
    } else if (key === 'regionIds') result.regionIds = form.getAll('regionIds')
    else if (key !== 'type' && form.has(key)) {
      const raw = String(form.get(key))
      result[key] = typeof value === 'number' ? raw.trim() === '' ? NaN : Number(raw)
        : typeof value === 'boolean' ? raw === 'true' : key === 'segment' && raw === '' ? null : raw.trim()
    }
  }
  return CommandSchema.parse(result) as DmsAdvancedCommand
}
