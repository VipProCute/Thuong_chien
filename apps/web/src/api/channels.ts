import { ChannelCommandSchemas, CommandSchema, type ChannelCommand, type OwnerMatchState, type PutDraftResponse } from '@tc/contracts'
import type { PublicContent } from '../screens/types.ts'
import type { ChannelsProps } from '../screens/channels/types.ts'
import { channelInventory, channelProducts, channelSiteViews, channelStars } from '../screens/channels/selectors.ts'
import type { useDraft } from './draft.ts'

export function isChannelCommand(command: unknown): command is ChannelCommand {
  return ChannelCommandSchemas.some(schema => schema.safeParse(command).success)
}
export function channelCommandLabel(command: ChannelCommand, content: PublicContent): string {
  const site = 'siteId' in command ? content.channels?.retailSites.find(site => site.id === command.siteId)?.name ?? command.siteId : ''
  const product = 'skuId' in command ? content.skus.find(sku => sku.id === command.skuId)?.name ?? command.skuId : ''
  switch (command.type) {
    case 'OPEN_RETAIL_SITE': return `Mở ${site} · thuê cam kết ${command.maxWeeklyRentVnd.toLocaleString('vi-VN')}đ/tuần`
    case 'CLOSE_RETAIL_SITE': return `Đóng ${site}`
    case 'OPEN_ONLINE_CHANNEL': return `Mở ${command.kind === 'D2C' ? 'web riêng' : 'Chợ Mạng Sen'}`
    case 'CLOSE_ONLINE_CHANNEL': return `Đóng ${command.kind === 'D2C' ? 'web riêng' : 'Chợ Mạng Sen'}`
    case 'SET_ONLINE_PRICE': return `Giá ${product} · ${command.kind === 'D2C' ? 'web riêng' : 'Chợ Mạng Sen'}: ${command.priceVnd.toLocaleString('vi-VN')}đ`
    case 'SET_CHANNEL_MIX': return `Chia ${product}: GT ${command.gtBps / 100}% · chuỗi ${command.ownedStoreBps / 100}% · sàn ${command.marketplaceBps / 100}% · web ${command.d2cBps / 100}%`
  }
}

type Controls = Pick<ChannelsProps, 'selectedSiteId' | 'rentVnd' | 'selectedSkuId' | 'priceKind' | 'view' | 'onViewChange' | 'onSelectSite' | 'onRentChange' | 'onSelectSku' | 'onPriceKindChange' | 'onOpenRegions' | 'onOpenTechShop'>
type Input = {
  state: OwnerMatchState; preview: OwnerMatchState | null; content: PublicContent
  draft: Pick<ReturnType<typeof useDraft>, 'commands' | 'add' | 'remove' | 'undo' | 'canUndo'>
  pending: boolean; error: string | null; rejected: PutDraftResponse['rejected']; lockedReason?: string
  onRetry: () => void; controls: Controls
}
export function channelsProps({ state, preview, content, draft, pending, error, rejected, lockedReason, onRetry, controls }: Input): ChannelsProps {
  const current = preview ?? state
  const owner = current.channels?.companyId === state.company.id ? current.channels : null
  const disabledReason = lockedReason || (pending ? 'Đang kiểm tra bản nháp…' : undefined)
  const rows = draft.commands.flatMap((command, index) => isChannelCommand(command) ? [{ id: String(index), label: channelCommandLabel(command, content), from: 'Lệnh nháp', to: 'Chờ chốt' }] : [])
  return {
    ...controls, owner, content: content.channels!, week: state.round, cashVnd: current.company.cash,
    activeStars: channelStars(current, content), gtOutlets: current.company.partnerOutletIds.length,
    pickUsedPacks: null, pickCapacityPacks: null, products: channelProducts(current, content), siteViews: channelSiteViews(current, content),
    lockedReason: disabledReason || (error ? 'Bản nháp chưa được xác thực' : undefined),
    pending, draftError: error ?? undefined, undoReason: disabledReason,
    rejections: rejected.filter(row => isChannelCommand(row.command)).map(row => ({ label: channelCommandLabel(row.command as ChannelCommand, content), reason: row.reason })),
    drafts: rows, canUndo: draft.canUndo, finance: null, inventory: channelInventory(current), reach: null, example: null,
    overflowPolicy: 'REDISTRIBUTE_ONCE', overflowReason: 'Chính sách máy chủ; chưa có lệnh thay đổi hàng dư.',
    productToggleReason: 'Chọn tỷ lệ trong Chia hàng để bật hoặc tắt phân bổ online.', pricesEditable: true,
    shelfProducts: content.skus,
    onCommand: command => {
      const parsed = CommandSchema.safeParse(command)
      if (!disabledReason && !error && parsed.success && isChannelCommand(parsed.data)) draft.add(parsed.data)
    },
    onUndoDraft: id => {
      const index = Number(id)
      if (!disabledReason && Number.isInteger(index) && String(index) === id && isChannelCommand(draft.commands[index])) draft.remove(index)
    },
    onUndo: () => { if (!disabledReason && draft.canUndo) draft.undo() },
    onRetry, onRetrySites: onRetry,
    onProductOnlineChange: () => {}, onOverflowChange: () => {},
  }
}
