import { CommandSchema, ErpStateSchema, type Command, type OwnerMatchState, type PutDraftResponse, type TechOwnerProjection } from '@tc/contracts'
import type { DraftApi, PublicContent } from '../screens/types.ts'

export const ERP_ADVANCED_COMMANDS = [
  { type: 'BORROW_LOAN', feature: 'erp.loan', stars: 1, label: 'Vay vốn' },
  { type: 'REPAY_LOAN', feature: 'erp.loan', stars: 1, label: 'Trả khoản vay' },
  { type: 'SET_CREDIT_LIMITS', feature: 'erp.credit', stars: 1, label: 'Hạn mức tín dụng' },
  { type: 'PLACE_CREDIT_PO', feature: 'erp.credit', stars: 1, label: 'PO trả chậm' },
  { type: 'SET_REPLENISHMENT', feature: 'erp.auto_po', stars: 3, label: 'Bổ sung hàng theo SKU' },
  { type: 'SET_ERP_BUDGET', feature: 'erp.budget', stars: 2, label: 'Ngân sách phòng ban' },
  { type: 'BUY_ERP_ASSET', feature: 'erp.asset_buy', stars: 2, label: 'Mua tài sản kho' },
  { type: 'SIGN_ERP_CONTRACT', feature: 'erp.long_contract', stars: 2, label: 'Hợp đồng cung ứng dài hạn' },
  { type: 'SET_ERP_SOURCE_MIX', feature: 'erp.source_mix', stars: 2, label: 'Phối nguồn cung' },
  { type: 'SET_ERP_INVESTMENT_PLAN', feature: 'erp.investment_plan', stars: 3, label: 'Kế hoạch đầu tư' },
  { type: 'REFINANCE_ERP_LOAN', feature: 'erp.refinance', stars: 3, label: 'Tái cấp vốn khoản vay' },
  { type: 'SET_ERP_CASH_FLOOR', feature: 'erp.cash_floor', stars: 3, label: 'Sàn tiền mặt' },
  { type: 'SET_ERP_AUTO_BUDGET', feature: 'erp.auto_budget', stars: 3, label: 'Tự chia ngân sách' },
] as const
export type ErpAdvancedType = typeof ERP_ADVANCED_COMMANDS[number]['type'] | 'SELL_ERP_ASSET'
export type ErpAdvancedCommand = Extract<Command, { type: ErpAdvancedType }>
type Feature = TechOwnerProjection['features'][number]['feature']
export type ErpAdvancedSync = {
  preview: OwnerMatchState | null; pending: boolean; error: string | null
  rejected: PutDraftResponse['rejected']; lockedReason?: string
  onRetry(): void
}

export function isErpAdvancedCommand(command: unknown): command is ErpAdvancedCommand {
  const parsed = CommandSchema.safeParse(command)
  return parsed.success && (parsed.data.type === 'SELL_ERP_ASSET' || ERP_ADVANCED_COMMANDS.some(row => row.type === parsed.data.type))
}
export function erpAdvancedLabel(command: ErpAdvancedCommand, content: PublicContent): string {
  const label = command.type === 'SELL_ERP_ASSET' ? 'Bán lại tài sản kho' : ERP_ADVANCED_COMMANDS.find(row => row.type === command.type)!.label
  const money = (value: number) => `${value.toLocaleString('vi-VN')}đ`
  const sku = 'skuId' in command ? content.skus.find(row => row.id === command.skuId)?.name ?? command.skuId : ''
  switch (command.type) {
    case 'BORROW_LOAN': return `${label} · ${command.offerId} · ${money(command.principalVnd)}`
    case 'REPAY_LOAN': return `${label} · ${command.loanId} · gốc ${money(command.principalVnd)} · lãi ${money(command.interestVnd)}`
    case 'SET_CREDIT_LIMITS': return `${label} · phải thu ${money(command.receivableLimitVnd)} · phải trả ${money(command.payableLimitVnd)}`
    case 'PLACE_CREDIT_PO': return `${label} · ${sku} · ${content.suppliers.find(row => row.id === command.supplierId)?.name ?? command.supplierId} · ${command.qty} gói · ${command.paymentTermDays} ngày`
    case 'SET_REPLENISHMENT': return `${label} · ${sku} · tối thiểu ${command.minQty} · mục tiêu ${command.targetQty} · trần ${money(command.maxSpendVnd)}`
    case 'SET_ERP_BUDGET': return `${label} · ${command.limits.map(row => `${row.departmentId}: ${money(row.limitVnd)}`).join(', ') || 'Xóa hạn mức'}`
    case 'BUY_ERP_ASSET': return `${label} · ${command.offerId}`
    case 'SELL_ERP_ASSET': return `${label} · ${command.assetId}`
    case 'SIGN_ERP_CONTRACT': return `${label} · ${sku} · ${content.suppliers.find(row => row.id === command.supplierId)?.name ?? command.supplierId} · ${command.deliveries.map(row => `ngày ${row.placedDay}: ${row.qty} gói · hạn trả ${row.paymentTermDays} ngày`).join(', ')}`
    case 'SET_ERP_SOURCE_MIX': return `${label} · ${sku} · ${command.qty} gói · ${command.sources.map(row => `${content.suppliers.find(supplier => supplier.id === row.supplierId)?.name ?? row.supplierId}: ${row.shareBps} bps · hạn trả ${row.paymentTermDays} ngày`).join(', ')}`
    case 'SET_ERP_INVESTMENT_PLAN': return `${label} · ${command.enabled ? 'Bật' : 'Tắt'} · trần ${money(command.maxSpendVnd)} · ${command.schedule.map(row => `${row.offerId}: ngày ${row.day}`).join(', ') || 'Không có lịch'}`
    case 'REFINANCE_ERP_LOAN': return `${label} · ${command.loanId} → ${command.offerId} · góp tiền mặt tối đa ${money(command.maxCashContributionVnd)}`
    case 'SET_ERP_CASH_FLOOR': return `${label} · ${command.enabled ? 'Bật' : 'Tắt'} · ${money(command.minimumVnd)}`
    case 'SET_ERP_AUTO_BUDGET': return `${label} · ${command.enabled ? 'Bật' : 'Tắt'} · ${command.shares.map(row => `${row.departmentId}: ${row.shareBps} bps`).join(', ')}`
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
    state: current, originalState: state, previewValidated: current === sync.preview && sync.preview !== null, content, owner, enabled, lockedReason, disabledReason, error, pending: sync.pending,
    commandCount: draft.commands.length, drafts: draft.commands.filter(isErpAdvancedCommand),
    rejections: sync.rejected.filter(row => isErpAdvancedCommand(row.command)), canUndo, onRetry: sync.onRetry,
    onCommand(command: unknown) {
      const parsed = CommandSchema.safeParse(command)
      if (disabledReason || draft.commands.length >= 50 || !parsed.success || !isErpAdvancedCommand(parsed.data)) return false
      const spec = ERP_ADVANCED_COMMANDS.find(row => row.type === parsed.data.type)
      if (parsed.data.type !== 'SELL_ERP_ASSET' && (!spec || !enabled(spec.feature))) return false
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
  const enabled = () => {
    if (!['true', 'false'].includes(text('enabled'))) throw new TypeError('Invalid ERP switch')
    return text('enabled') === 'true'
  }
  const rows = (names: string[], numeric: string[]) => {
    const columns = names.map(name => form.getAll(name))
    if (columns.some(column => column.length !== columns[0]!.length)) throw new TypeError('Invalid ERP rows')
    return columns[0]!.map((_, index) => Object.fromEntries(names.map((name, column) => {
      const value = String(columns[column]![index] ?? '').trim()
      return [name, numeric.includes(name) ? value === '' ? NaN : Number(value) : value]
    })))
  }
  switch (type) {
    case 'BORROW_LOAN': return CommandSchema.parse({ type, offerId: text('offerId'), principalVnd: number('principalVnd') }) as ErpAdvancedCommand
    case 'REPAY_LOAN': return CommandSchema.parse({ type, loanId: text('loanId'), principalVnd: number('principalVnd'), interestVnd: number('interestVnd') }) as ErpAdvancedCommand
    case 'SET_CREDIT_LIMITS': return CommandSchema.parse({ type, receivableLimitVnd: number('receivableLimitVnd'), payableLimitVnd: number('payableLimitVnd') }) as ErpAdvancedCommand
    case 'PLACE_CREDIT_PO': return CommandSchema.parse({ type, supplierId: text('supplierId'), skuId: text('skuId'), qty: number('qty'), paymentTermDays: number('paymentTermDays') }) as ErpAdvancedCommand
    case 'SET_REPLENISHMENT': return CommandSchema.parse({ type, skuId: text('skuId'), minQty: number('minQty'), targetQty: number('targetQty'), maxSpendVnd: number('maxSpendVnd') }) as ErpAdvancedCommand
    case 'SET_ERP_BUDGET': return CommandSchema.parse({ type, limits: rows(['departmentId', 'limitVnd'], ['limitVnd']) }) as ErpAdvancedCommand
    case 'BUY_ERP_ASSET': return CommandSchema.parse({ type, offerId: text('offerId') }) as ErpAdvancedCommand
    case 'SELL_ERP_ASSET': return CommandSchema.parse({ type, assetId: text('assetId') }) as ErpAdvancedCommand
    case 'SIGN_ERP_CONTRACT': return CommandSchema.parse({ type, supplierId: text('supplierId'), skuId: text('skuId'), deliveries: rows(['placedDay', 'qty', 'paymentTermDays'], ['placedDay', 'qty', 'paymentTermDays']) }) as ErpAdvancedCommand
    case 'SET_ERP_SOURCE_MIX': return CommandSchema.parse({ type, skuId: text('skuId'), qty: number('qty'), sources: rows(['supplierId', 'shareBps', 'paymentTermDays'], ['shareBps', 'paymentTermDays']) }) as ErpAdvancedCommand
    case 'SET_ERP_INVESTMENT_PLAN': return CommandSchema.parse({ type, enabled: enabled(), maxSpendVnd: number('maxSpendVnd'), schedule: rows(['offerId', 'day'], ['day']) }) as ErpAdvancedCommand
    case 'REFINANCE_ERP_LOAN': return CommandSchema.parse({ type, loanId: text('loanId'), offerId: text('offerId'), maxCashContributionVnd: number('maxCashContributionVnd') }) as ErpAdvancedCommand
    case 'SET_ERP_CASH_FLOOR': return CommandSchema.parse({ type, enabled: enabled(), minimumVnd: number('minimumVnd') }) as ErpAdvancedCommand
    case 'SET_ERP_AUTO_BUDGET': return CommandSchema.parse({ type, enabled: enabled(), shares: rows(['departmentId', 'shareBps'], ['shareBps']) }) as ErpAdvancedCommand
  }
}
