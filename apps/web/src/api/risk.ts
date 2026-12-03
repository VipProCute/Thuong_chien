import { CommandSchema, RiskCommandSchema, RiskOwnerProjectionSchema, type OwnerMatchState, type PutDraftResponse, type RiskCommand } from '@tc/contracts'
import type { RiskScreenProps, RiskTargetOptions } from '../screens/risk/types.ts'
import type { PublicContent } from '../screens/types.ts'
import type { useDraft } from './draft.ts'

export type RiskDraftSync = {
  state: OwnerMatchState | null
  pending: boolean
  error: string | null
  rejected: PutDraftResponse['rejected']
}
export function isRiskCommand(command: unknown): command is RiskCommand {
  return RiskCommandSchema.safeParse(command).success
}
export function riskCommandLabel(command: RiskCommand, state: OwnerMatchState, content: PublicContent): string {
  return command.type === 'SET_INVENTORY_INSURANCE' ? `${command.enabled ? 'Bật' : 'Hủy'} bảo hiểm tồn kho`
    : `${content.risk?.cards.find(card => card.id === command.cardId)?.name ?? 'Thẻ đối kháng'} → ${state.competitors.find(row => row.companyId === command.targetCompanyId)?.name ?? 'Công ty'}`
}
export function riskProps({ state, content, draft, sync, lockedReason, onRetry, onBack, onOpenChannels, onOpenTech }: {
  state: OwnerMatchState; content: PublicContent
  draft: Pick<ReturnType<typeof useDraft>, 'commands' | 'add' | 'remove' | 'undo' | 'canUndo'>
  sync: RiskDraftSync; lockedReason?: string; onRetry(): void; onBack(): void; onOpenChannels(): void; onOpenTech?: () => void
}) {
  const parsed = RiskOwnerProjectionSchema.safeParse(state.risk)
  const owner = parsed.success && parsed.data.companyId === state.company.id ? parsed.data : null
  const preview = sync.state
  const validPreview = !preview || (preview.matchId === state.matchId && preview.company.id === state.company.id
    && preview.round === state.round && preview.phase === state.phase && !!preview.risk)
  const error = sync.error || (!validPreview ? 'Bản xem trước rủi ro đã cũ. Tải lại để thử lại.' : state.risk && !owner ? 'Dữ liệu rủi ro không hợp lệ.' : null)
  const lock = lockedReason || (state.phase !== 'PREPARE' || state.room?.seats.some(seat => seat.you && seat.ready) ? 'Đã Sẵn sàng hoặc đã hết pha chuẩn bị.' : undefined)
  const undoReason = lock || (sync.pending ? 'Đang kiểm tra bản nháp…' : undefined)
  const disabledReason = undoReason || (error ? 'Bản nháp chưa được xác thực.' : draft.commands.length >= 50 ? 'Lệnh nháp đã đầy (50 lệnh).' : undefined)
  const current = validPreview && !sync.pending && !error ? preview ?? state : state
  const targetOptions = Object.fromEntries((content.risk?.cards ?? []).map(card => {
    const targets = (owner?.targets ?? []).filter(row => !row.insolvent && row.shieldThroughRound < state.round
      && (card.needs === 'any' || row.exposures.includes(card.needs)))
    return [card.id, { targets, hiddenCount: (owner?.targets.length ?? 0) - targets.length } satisfies RiskTargetOptions]
  }))
  const rows = draft.commands.flatMap((command, index) => isRiskCommand(command) ? [{ index, command, label: riskCommandLabel(command, state, content) }] : [])
  const canRemove = (index: number) => !undoReason && Number.isInteger(index) && isRiskCommand(draft.commands[index])
  const props: RiskScreenProps = {
    owner, content: content.risk!, week: state.round, openingCashVnd: state.company.cash, draftCashVnd: current.company.cash,
    targetOptions, companies: Object.fromEntries(state.competitors.map(row => [row.companyId, { name: row.name }])),
    regionNames: Object.fromEntries(content.regions.map(row => [row.id, row.name])),
    locationNames: Object.fromEntries(content.clusters.map(row => [row.id, row.name])),
    peaceAllowed: false, peaceLockedReason: 'Thiết lập cố định của trận; chưa có lệnh thay đổi Hòa bình.',
    lockedReason: disabledReason, pending: sync.pending,
    draftCard: rows.find(row => row.command.type === 'PLAY_DISRUPTION_CARD')?.command as RiskScreenProps['draftCard'],
    draftInsuranceEnabled: rows.some(row => row.command.type === 'SET_INVENTORY_INSURANCE') ? current.risk?.insurance.enabled : undefined,
    onCommand(command: unknown) {
      const result = CommandSchema.safeParse(command)
      if (disabledReason || !owner || !content.risk || !result.success || !isRiskCommand(result.data)) return
      const next = result.data
      if (next.type === 'PLAY_DISRUPTION_CARD' && !targetOptions[next.cardId]?.targets.some(row => row.companyId === next.targetCompanyId)) return
      draft.add(next)
    },
    onUndoCard() {
      const row = rows.findLast(row => row.command.type === 'PLAY_DISRUPTION_CARD')
      if (row && canRemove(row.index)) draft.remove(row.index)
    },
    onPeaceChange() {}, onRetry, onRetryTargets: onRetry, onViewDraft() { document.getElementById('risk-draft')?.focus() },
    onBack, onOpenChannels, onOpenTech,
  }
  return { props, rows, error, undoReason, rejections: sync.rejected.filter(row => isRiskCommand(row.command)),
    canUndo: !undoReason && draft.canUndo,
    onUndo() { if (!undoReason && draft.canUndo) draft.undo() },
    onRemove(index: number) { if (canRemove(index)) draft.remove(index) },
  }
}
