import { CommandSchema, ErpStateSchema, type Command, type OwnerMatchState, type PutDraftResponse, type TechOwnerProjection } from '@tc/contracts'
import type { DraftApi, PublicContent } from '../screens/types.ts'

export const ERP_ADVANCED_COMMANDS = [
  { type: 'BORROW_LOAN', feature: 'erp.loan', stars: 1, label: 'Vay vốn' },
  { type: 'REPAY_LOAN', feature: 'erp.loan', stars: 1, label: 'Trả khoản vay' },
  { type: 'SET_CREDIT_LIMITS', feature: 'erp.credit', stars: 1, label: 'Hạn mức tín dụng' },
  { type: 'PLACE_CREDIT_PO', feature: 'erp.credit', stars: 1, label: 'PO trả chậm' },
  { type: 'SET_REPLENISHMENT', feature: 'erp.auto_po', stars: 3, label: 'Bổ sung hàng theo SKU' },
] as const
export type ErpAdvancedType = typeof ERP_ADVANCED_COMMANDS[number]['type']
export type ErpAdvancedCommand = Extract<Command, { type: ErpAdvancedType }>
type Feature = TechOwnerProjection['features'][number]['feature']
export type ErpAdvancedSync = {
  preview: OwnerMatchState | null; pending: boolean; error: string | null
  rejected: PutDraftResponse['rejected']; lockedReason?: string
  onRetry(): void
}

export function isErpAdvancedCommand(command: unknown): command is ErpAdvancedCommand {
  const parsed = CommandSchema.safeParse(command)
  return parsed.success && ERP_ADVANCED_COMMANDS.some(row => row.type === parsed.data.type)
}
export function erpAdvancedLabel(command: ErpAdvancedCommand, content: PublicContent): string {
  const label = ERP_ADVANCED_COMMANDS.find(row => row.type === command.type)!.label
  const money = (value: number) => `${value.toLocaleString('vi-VN')}đ`
  const sku = 'skuId' in command ? content.skus.find(row => row.id === command.skuId)?.name ?? command.skuId : ''
  switch (command.type) {
    case 'BORROW_LOAN': return `${label} · ${command.offerId} · ${money(command.principalVnd)}`
    case 'REPAY_LOAN': return `${label} · ${command.loanId} · gốc ${money(command.principalVnd)} · lãi ${money(command.interestVnd)}`
    case 'SET_CREDIT_LIMITS': return `${label} · phải thu ${money(command.receivableLimitVnd)} · phải trả ${money(command.payableLimitVnd)}`
    case 'PLACE_CREDIT_PO': return `${label} · ${sku} · ${content.suppliers.find(row => row.id === command.supplierId)?.name ?? command.supplierId} · ${command.qty} gói · ${command.paymentTermDays} ngày`
    case 'SET_REPLENISHMENT': return `${label} · ${sku} · tối thiểu ${command.minQty} · mục tiêu ${command.targetQty} · trần ${money(command.maxSpendVnd)}`
  }
}

// The owner DTO carries only the viewer's own `erp` slice (contracts 0.11.2); absent = server has none yet.
function readErp(state: OwnerMatchState) {
  if (state.erp === undefined) return { owner: null, error: null }
  const parsed = ErpStateSchema.safeParse(state.erp)
  return parsed.success && parsed.data.companyId === state.company.id
    ? { owner: parsed.data, error: null }
    : { owner: null, error: 'Trạng thái ERP không hợp lệ hoặc không thuộc công ty của bạn.' }
}

export function erpAdvancedProps({ state, content, draft, sync }: {
  state: OwnerMatchState; content: PublicContent; draft: DraftApi & { canUndo?: boolean }; sync: ErpAdvancedSync
}) {
  const validPreview = !sync.preview || (sync.preview.matchId === state.matchId && sync.preview.company.id === state.company.id
    && sync.preview.round === state.round && sync.preview.phase === state.phase && sync.preview.version >= state.version)
  const current = validPreview && !sync.pending && !sync.error ? sync.preview ?? state : state
  const { owner, error: ownerError } = readErp(current)
  const lockedReason = sync.lockedReason || (state.phase !== 'PREPARE' || state.room?.seats.some(seat => seat.you && seat.ready)
    ? 'Đã Sẵn sàng hoặc đã hết pha chuẩn bị; không thể sửa ERP.' : undefined)
  const error = sync.error || (!validPreview ? 'Bản xem trước ERP đã cũ. Tải lại để thử lại.' : ownerError)
  const disabledReason = lockedReason || (sync.pending ? 'Đang kiểm tra bản nháp ERP…' : error ? 'Bản nháp ERP chưa được xác thực.' : undefined)
  const enabled = (feature: Feature) => current.tech?.features.some(flag => flag.feature === feature && flag.enabled) ?? false
  const canUndo = !lockedReason && !sync.pending && (draft.canUndo ?? draft.commands.length > 0)
  return {
    state: current, content, owner, enabled, lockedReason, disabledReason, error, pending: sync.pending,
    commandCount: draft.commands.length, drafts: draft.commands.filter(isErpAdvancedCommand),
    rejections: sync.rejected.filter(row => isErpAdvancedCommand(row.command)), canUndo, onRetry: sync.onRetry,
    onCommand(command: unknown) {
      const parsed = CommandSchema.safeParse(command)
      if (disabledReason || draft.commands.length >= 50 || !parsed.success || !isErpAdvancedCommand(parsed.data)) return false
      const spec = ERP_ADVANCED_COMMANDS.find(row => row.type === parsed.data.type)!
      if (!enabled(spec.feature)) return false
      draft.add(parsed.data)
      return true
    },
    onUndo() { if (canUndo) draft.undo() },
  }
}
export type ErpAdvancedProps = ReturnType<typeof erpAdvancedProps>

export function erpAdvancedFormCommand(type: ErpAdvancedType, form: FormData): ErpAdvancedCommand {
  const text = (name: string) => String(form.get(name) ?? '').trim()
  const number = (name: string) => text(name) === '' ? NaN : Number(text(name))
  switch (type) {
    case 'BORROW_LOAN': return CommandSchema.parse({ type, offerId: text('offerId'), principalVnd: number('principalVnd') }) as ErpAdvancedCommand
    case 'REPAY_LOAN': return CommandSchema.parse({ type, loanId: text('loanId'), principalVnd: number('principalVnd'), interestVnd: number('interestVnd') }) as ErpAdvancedCommand
    case 'SET_CREDIT_LIMITS': return CommandSchema.parse({ type, receivableLimitVnd: number('receivableLimitVnd'), payableLimitVnd: number('payableLimitVnd') }) as ErpAdvancedCommand
    case 'PLACE_CREDIT_PO': return CommandSchema.parse({ type, supplierId: text('supplierId'), skuId: text('skuId'), qty: number('qty'), paymentTermDays: number('paymentTermDays') }) as ErpAdvancedCommand
    case 'SET_REPLENISHMENT': return CommandSchema.parse({ type, skuId: text('skuId'), minQty: number('minQty'), targetQty: number('targetQty'), maxSpendVnd: number('maxSpendVnd') }) as ErpAdvancedCommand
  }
}
