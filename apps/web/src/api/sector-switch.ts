import { CommandSchema, SectorOwnerViewSchema, type OwnerMatchState, type PutDraftResponse, type SectorOwnerView, type SwitchSectorCommand, type WeeklyReport } from '@tc/contracts'
import type { DraftApi, PublicContent } from '../screens/types.ts'
import { sectorTargets } from '../screens/sector-switch/selectors.ts'

export type SectorSwitchSync = {
  preview: OwnerMatchState | null
  pending: boolean
  error: string | null
  rejected: PutDraftResponse['rejected']
  lockedReason?: string
  onRetry(): void
}
export function isSectorSwitch(command: { type: string }): command is SwitchSectorCommand {
  return command.type === 'SWITCH_SECTOR'
}

export function sectorSwitchProps({ state, content, draft, sync, report = null, onStay }: {
  state: OwnerMatchState; content: PublicContent; draft: DraftApi & { canUndo?: boolean }
  sync: SectorSwitchSync; report?: WeeklyReport | null; onStay(): void
}) {
  const validPreview = !sync.preview || (sync.preview.matchId === state.matchId && sync.preview.company.id === state.company.id
    && sync.preview.round === state.round && sync.preview.phase === state.phase && sync.preview.version >= state.version
    && (!state.sector || Boolean(sync.preview.sector)))
  const current = state.sector && validPreview && !sync.pending && !sync.error ? sync.preview ?? state : state
  let owner: SectorOwnerView | null = null
  let error = state.sector ? sync.error || (!validPreview ? 'Bản xem trước chuyển ngành đã cũ. Tải lại để thử lại.' : null) : null
  if (current.sector) {
    const parsed = SectorOwnerViewSchema.safeParse(current.sector)
    if (!parsed.success || parsed.data.companyId !== current.company.id || parsed.data.matchId !== current.matchId
      || parsed.data.sector.currentCategoryId !== current.company.categoryId || !validPreview) {
      error ||= 'Dữ liệu chuyển ngành không hợp lệ hoặc không thuộc công ty của bạn.'
    } else owner = parsed.data
  }
  const lockedReason = sync.lockedReason || (state.phase !== 'PREPARE' || state.room?.seats.some(seat => seat.you && seat.ready)
    ? 'Tuần đã chốt, chỉ xem. Chọn ngành đích chỉ làm được ở pha Chuẩn bị.' : undefined)
  const pending = Boolean(state.sector) && (sync.pending || draft.status === 'saving')
  if (state.sector && (draft.status === 'conflict' || draft.status === 'error')) error ||= 'Bản nháp chưa được xác thực. Tải lại để thử lại; các lệnh vẫn được giữ.'
  const drafts = draft.commands.flatMap((command, index) => isSectorSwitch(command) ? [{ command, index }] : [])
  const targets = owner ? sectorTargets(content, current.company.regionId, owner) : []
  const disabledReason = lockedReason || (pending ? 'Đang kiểm tra bản nháp chuyển ngành…' : error ? 'Bản nháp chưa được xác thực.'
    : !owner ? 'Chuyển ngành chưa được bật trong trận này.' : draft.commands.length >= 50 ? 'Bản nháp đã đủ 50 lệnh.'
      : drafts.length ? 'Đã có lệnh chuyển ngành trong bản nháp. Hoàn tác để chọn lại.' : undefined)
  const canUndo = !lockedReason && !pending && draft.commands.length > 0 && draft.canUndo !== false
  const validReport = report?.matchId === state.matchId && report.companyId === state.company.id
    && report.round === (state.phase === 'REPORT' || state.phase === 'FINISHED' ? state.round : state.round - 1) ? report : null
  return {
    state: current, content, owner, targets, report: validReport, error, pending, disabledReason, lockedReason, drafts,
    rejections: sync.rejected.filter(row => isSectorSwitch(row.command)), canUndo, onRetry: sync.onRetry, onStay,
    onCommand(input: unknown) {
      const parsed = CommandSchema.safeParse(input)
      if (disabledReason || !parsed.success || !isSectorSwitch(parsed.data)) return false
      const command = parsed.data
      const target = targets.find(row => row.category.id === command.targetCategoryId)
      if (!target?.quote || target.reason) return false
      draft.add(command)
      return true
    },
    onUndo() { if (canUndo) draft.undo() },
  }
}
export type SectorSwitchProps = ReturnType<typeof sectorSwitchProps>
