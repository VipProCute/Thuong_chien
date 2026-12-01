import type { ChannelCommand, ChannelKind, OnlineChannelKind, OwnerChannelState, PublicChannelContent, RetailSiteContent } from '@tc/contracts'

export type ChannelFinanceRow = {
  kind: ChannelKind
  revenueVnd: number
  feesVnd: number
  collectedVnd: number
  outstandingVnd: number
}
export type SiteView = {
  siteId: RetailSiteContent['id']
  regionName: string
  unavailableReason?: string
  availabilityText?: string
  bidders?: number
  overlapText?: string
  staffText?: string
  staffReason?: string
  handlingReason?: string
  breakEvenOrders?: number
}
export type ProductView = {
  skuId: OwnerChannelState['channelMix'][number]['skuId']
  name: string
  shelfPriceVnd: number
  onlineEnabled: boolean
  disabledReason?: string
  note?: string
}
export type ChannelsProps = {
  owner: OwnerChannelState | null
  content: PublicChannelContent
  week: number
  cashVnd: number
  activeStars: Record<'DMS' | 'ERP' | 'TMS' | 'CRM', number>
  gtOutlets: number
  pickUsedPacks: number | null
  pickCapacityPacks: number | null
  products: ProductView[]
  siteViews: SiteView[]
  sitesLoading?: boolean
  sitesError?: string
  loading?: boolean
  error?: string
  lockedReason?: string
  pending?: boolean
  draftError?: string
  undoReason?: string
  rejections?: { label: string; reason: string }[]
  canUndo?: boolean
  onUndo?: () => void
  overflowReason?: string
  productToggleReason?: string
  pricesEditable?: boolean
  shelfProducts?: { id: string; name: string }[]
  marketplaceOpenReason?: string
  selectedSiteId: RetailSiteContent['id'] | null
  rentVnd: number
  selectedSkuId: ProductView['skuId'] | null
  priceKind: OnlineChannelKind
  view: 'dms' | 'erp'
  overflowPolicy: 'REDISTRIBUTE_ONCE' | 'KEEP_IN_WAREHOUSE'
  drafts: { id: string; label: string; from: string; to: string }[]
  finance: ChannelFinanceRow[] | null
  inventory: { commonPacks: number | null; inTransitPacks: number | null; returnsPacks: number | null; reservedVnd: number | null }
  reach: { regionName: string; reachBps: number }[] | null
  example: { grossVnd: number; costVnd: number; marketplaceFeesVnd: number; marketplaceShippingVnd: number; d2cFeesVnd: number; d2cShippingVnd: number; marketingVnd: number } | null
  onCommand: (command: ChannelCommand) => void
  onViewChange: (view: 'dms' | 'erp') => void
  onSelectSite: (siteId: RetailSiteContent['id'] | null) => void
  onRentChange: (rentVnd: number) => void
  onSelectSku: (skuId: ProductView['skuId']) => void
  onPriceKindChange: (kind: OnlineChannelKind) => void
  onProductOnlineChange: (skuId: ProductView['skuId'], enabled: boolean) => void
  onOverflowChange: (policy: ChannelsProps['overflowPolicy']) => void
  onUndoDraft: (id: string) => void
  onRetry: () => void
  onRetrySites: () => void
  onOpenRegions: () => void
  onOpenTechShop: () => void
}
