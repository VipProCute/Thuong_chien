import { OwnerChannelStateSchema, PublicChannelContentSchema } from '@tc/contracts'
import type { ChannelsProps } from './types.ts'

export const channelFixtureStates = [
  'ready', 'erp', 'loading', 'error', 'owner-empty', 'sites-loading', 'sites-error', 'sites-empty',
  'locked-tms', 'downgraded-erp', 'invalid-mix', 'marketplace-locked', 'marketplace-manual',
  'd2c-open', 'd2c-building', 'd2c-ready', 'no-orders', 'order-in-transit', 'order-delivered',
  'order-refused', 'order-returned', 'order-cancelled', 'empty-content', 'empty-products', 'locked',
] as const

const noop = () => {}
const fulfilment = {
  packingPerOrderVnd: null, sellerShippingPerOrderVnd: null, returnHandlingPerOrderVnd: null,
  returnRateBps: null, returnDelayDays: null, newCustomerMarketingPerOrderVnd: null, deliveryDays: null,
}

// Mockup presentation seeds, not the production Beta catalogue or calibrated economics.
const siteSeeds = [
  ['KDC-02', 'Khu Dân Cư', 'residential', 5_600_000, 58_000_000, 820],
  ['KCN-03', 'Khu Công Nghiệp', 'industrial', 6_400_000, 64_000_000, 1050],
  ['CTT-01', 'Chợ Trung Tâm', 'central_market', 7_800_000, 72_000_000, 1400],
  ['DTM-05', 'Đô Thị Mới', 'new_urban', 8_200_000, 68_000_000, 1250],
  ['VD-02', 'Ven Đô', 'suburban', 4_900_000, 55_000_000, 700],
  // Reuse the region's illustrative site terms; signed sites are never available choices.
  ['KDC-01', 'Khu Dân Cư', 'residential', 5_600_000, 58_000_000, 820],
  ['KCN-01', 'Khu Công Nghiệp', 'industrial', 6_400_000, 64_000_000, 1050],
] as const

function publicContent() {
  return PublicChannelContentSchema.parse({
    openingRules: {
      gt: { startAvailable: true, receivableDays: 7 },
      ownedStore: { requiredActiveStars: { DMS: 2, ERP: 2, TMS: 2 }, existingCommitmentsSurviveDowngrade: true },
    },
    retailSites: siteSeeds.map(([id, regionName, regionId, rent, openingCost, capacity]) => ({
      id, name: `${id} · ${regionName}`, regionId, clusterId: `preview-${regionId}`,
      // DTO requires coordinates and shelf capacity; zero origin and daily capacity are preview placeholders.
      position: { x: 0, y: 0 }, shelfCapacityPacks: capacity, dailyServiceCapacityPacks: capacity,
      permittedHandling: ['ambient'], openingCostVnd: openingCost,
      weeklyRentVnd: rent, weeklyFixedCashCostVnd: rent, buildDays: 7,
    })),
    onlineChannels: [
      { kind: 'MARKETPLACE', requiredActiveStars: { ERP: 0 }, setupVnd: 0, buildDays: 0,
        weeklyFixedVnd: null, platformFeeBps: 1800, settlementDays: 7, createsWebExposure: false,
        fulfilment: { ...fulfilment } },
      { kind: 'D2C', requiredActiveStars: { DMS: 1, CRM: 1 }, setupVnd: 20_000_000, buildDays: 7,
        weeklyFixedVnd: 2_000_000, paymentFeeBps: 200, prepaidSettlementDays: 2,
        cod: { refusalBps: null, settlementDaysAfterDelivery: null }, createsWebExposure: true,
        fulfilment: { ...fulfilment } },
    ],
    onlineSkuEligibility: [
      { skuId: 'preview-noodle-cup', categoryId: 'C07', handling: 'ambient', packClass: 'STANDARD', onlineAllowed: false },
      { skuId: 'preview-noodle-single', categoryId: 'C07', handling: 'ambient', packClass: 'STANDARD', onlineAllowed: false },
      { skuId: 'preview-noodle-six', categoryId: 'C07', handling: 'ambient', packClass: 'STANDARD', onlineAllowed: false },
      { skuId: 'preview-noodle-case', categoryId: 'C07', handling: 'ambient', packClass: 'LARGE', onlineAllowed: true },
    ],
  })
}

export function channelsFixture(state = 'ready'): ChannelsProps {
  const content = publicContent()
  const owner = OwnerChannelStateSchema.parse({
    companyId: 'preview-company',
    retailSites: ['KDC-01', 'KCN-01'].map((siteId, index) => {
      const site = content.retailSites.find(row => row.id === siteId)!
      return { siteId, companyId: 'preview-company', status: index === 0 ? 'OPEN' : 'BUILDING',
        signedWeek: index === 0 ? 7 : 9, activationWeek: index === 0 ? 8 : 10, closedWeek: null,
        openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }
    }),
    onlineChannels: [{ companyId: 'preview-company', kind: 'MARKETPLACE', status: 'OPEN', openedWeek: 1, activationWeek: 1, closedWeek: null }],
    ownedShelfLots: [],
    channelMix: [
      { skuId: 'preview-noodle-cup', gtBps: 5000, ownedStoreBps: 5000, marketplaceBps: 0, d2cBps: 0 },
      { skuId: 'preview-noodle-single', gtBps: 5000, ownedStoreBps: 5000, marketplaceBps: 0, d2cBps: 0 },
      { skuId: 'preview-noodle-six', gtBps: 5000, ownedStoreBps: 5000, marketplaceBps: 0, d2cBps: 0 },
      { skuId: 'preview-noodle-case', gtBps: 4000, ownedStoreBps: 4000, marketplaceBps: 2000, d2cBps: 0 },
    ],
    onlinePrices: [{ skuId: 'preview-noodle-case', kind: 'MARKETPLACE', priceVnd: 119_000 }],
    // An unshipped, uncharged sample uses the mockup case price; no invented historical baskets.
    onlineOrders: [{ id: 'preview-order', companyId: 'preview-company', kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'PLACED',
      lines: [{ skuId: 'preview-noodle-case', qty: 1, unitPriceVnd: 119_000 }], allocations: [],
      placedDay: 56, dispatchedDay: null, deliveredDay: null, refusedDay: null, returnedDay: null,
      grossVnd: 119_000, recognizedRevenueVnd: 0,
      fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 }, settlement: null }],
  })
  const props: ChannelsProps = {
    owner, content, week: 9, cashVnd: 188_000_000, activeStars: { DMS: 2, ERP: 2, TMS: 2, CRM: 0 },
    gtOutlets: 12, pickUsedPacks: 1840, pickCapacityPacks: 2400,
    products: [
      { skuId: 'preview-noodle-cup', name: 'Mì ly 65g', shelfPriceVnd: 7000, onlineEnabled: false,
        disabledReason: 'Dùng ngay: độ phủ online 0; chỉ quy cách lớn nhất bán online.' },
      { skuId: 'preview-noodle-single', name: 'Mì gói 75g', shelfPriceVnd: 4200, onlineEnabled: false,
        disabledReason: 'Chỉ quy cách lớn nhất trong ngành được bán online.', note: 'Đơn nhỏ dễ lỗ' },
      { skuId: 'preview-noodle-six', name: 'Lốc 6 mì gói', shelfPriceVnd: 25_200, onlineEnabled: false,
        disabledReason: 'Chỉ quy cách lớn nhất trong ngành được bán online.' },
      { skuId: 'preview-noodle-case', name: 'Thùng mì 30 gói', shelfPriceVnd: 126_000, onlineEnabled: true, note: 'Thấp hơn kệ 5,6%' },
    ],
    siteViews: content.retailSites.map(site => ({
      siteId: site.id, regionName: siteSeeds.find(row => row[0] === site.id)![1],
      ...(site.id === 'KDC-01' || site.id === 'KCN-01' ? { unavailableReason: 'Công ty đã ký mặt bằng này.' } : {}),
      ...(site.id === 'DTM-05' ? { unavailableReason: 'Công ty khác đã ký mặt bằng này; bạn không thể chọn.' } : {}),
      ...(site.id === 'VD-02' ? { unavailableReason: 'Mở khu Ven Đô trong DMS trước, rồi chọn mặt bằng ở đây.' } : {}),
      ...(site.id === 'KDC-02' ? { overlapText: 'Trùng 22% khách với KDC-01' } : {}),
      ...(site.id === 'KCN-03' ? { bidders: 2, overlapText: 'Trùng 35% khách với Kho KCN-1 (GT)', breakEvenOrders: 410 } : {}),
      ...(site.id === 'CTT-01' ? { overlapText: 'Trùng 12% khách' } : {}),
      staffText: '3 người (kho 2, bán 1)',
    })),
    selectedSiteId: 'KCN-03', rentVnd: 6_400_000, selectedSkuId: 'preview-noodle-case', priceKind: 'MARKETPLACE', view: 'dms',
    overflowPolicy: 'REDISTRIBUTE_ONCE', drafts: [{ id: 'mix-initial', label: 'Online · phần hàng', from: '15%', to: '20%' }],
    finance: [
      { kind: 'GT', revenueVnd: 112_400_000, feesVnd: 0, collectedVnd: 61_000_000, outstandingVnd: 51_400_000 },
      { kind: 'OWNED_STORE', revenueVnd: 38_600_000, feesVnd: 0, collectedVnd: 38_600_000, outstandingVnd: 0 },
      { kind: 'MARKETPLACE', revenueVnd: 41_200_000, feesVnd: 9_100_000, collectedVnd: 22_000_000, outstandingVnd: 10_100_000 },
      { kind: 'D2C', revenueVnd: 0, feesVnd: 0, collectedVnd: 0, outstandingVnd: 0 },
    ],
    // Mockup inventory is in case equivalents, not packs; no conversion factor is supplied.
    inventory: { commonPacks: null, inTransitPacks: null, returnsPacks: null, reservedVnd: 64_000_000 },
    reach: [{ regionName: 'Khu Dân Cư', reachBps: 1200 }, { regionName: 'Khu Công Nghiệp', reachBps: 600 }],
    example: { grossVnd: 120_000, costVnd: 72_000, marketplaceFeesVnd: 21_600, marketplaceShippingVnd: 12_000,
      d2cFeesVnd: 2400, d2cShippingVnd: 16_000, marketingVnd: 12_000 },
    onCommand: noop, onViewChange: noop, onSelectSite: noop, onRentChange: noop, onSelectSku: noop,
    onPriceKindChange: noop, onProductOnlineChange: noop, onOverflowChange: noop, onUndoDraft: noop,
    onRetry: noop, onRetrySites: noop, onOpenRegions: noop, onOpenTechShop: noop,
  }
  switch (state) {
    case 'erp': props.view = 'erp'; break
    case 'loading': props.loading = true; break
    case 'error': props.error = 'Kết nối bị gián đoạn. Lệnh nháp của bạn vẫn được giữ.'; break
    case 'owner-empty': props.owner = null; break
    case 'sites-loading': props.sitesLoading = true; props.selectedSiteId = null; break
    case 'sites-error': props.sitesError = 'Kết nối bị gián đoạn. Lệnh nháp và phần chia hàng của bạn vẫn được giữ.'; props.selectedSiteId = null; break
    case 'sites-empty':
      props.siteViews = props.siteViews.map(site => ({ ...site, unavailableReason: site.unavailableReason ?? 'Khu chưa mở; mở thêm khu trong DMS hoặc quay lại tuần sau.' }))
      props.selectedSiteId = null
      break
    case 'locked-tms': props.activeStars.TMS = 1; break
    case 'downgraded-erp': props.activeStars.ERP = 1; break
    case 'invalid-mix': owner.channelMix.find(row => row.skuId === props.selectedSkuId)!.ownedStoreBps = 4500; break
    case 'marketplace-locked':
    case 'marketplace-manual':
      props.activeStars.ERP = 0
      owner.onlineChannels = []
      owner.onlineOrders = []
      owner.channelMix = owner.channelMix.map(row => ({ ...row, gtBps: row.gtBps + row.marketplaceBps, marketplaceBps: 0 }))
      if (state === 'marketplace-locked') props.marketplaceOpenReason = 'Thiếu nhân sự kho đóng gói'
      break
    case 'd2c-ready': props.activeStars.CRM = 1; break
    case 'd2c-open':
    case 'd2c-building':
      props.activeStars.CRM = 1
      owner.onlineChannels.push({ companyId: owner.companyId, kind: 'D2C', status: state === 'd2c-open' ? 'OPEN' : 'BUILDING',
        openedWeek: state === 'd2c-open' ? 8 : 9, activationWeek: state === 'd2c-open' ? 9 : 10, closedWeek: null })
      break
    case 'no-orders': owner.onlineOrders = []; props.view = 'erp'; break
    case 'order-in-transit':
    case 'order-delivered':
    case 'order-refused':
    case 'order-returned':
    case 'order-cancelled': {
      props.view = 'erp'
      const status = state === 'order-in-transit' ? 'IN_TRANSIT' : state === 'order-delivered' ? 'DELIVERED'
        : state === 'order-refused' ? 'REFUSED' : state === 'order-returned' ? 'RETURNED' : 'CANCELLED'
      const shipped = status !== 'CANCELLED'
      const delivered = status === 'DELIVERED' || status === 'RETURNED'
      owner.onlineOrders = [{ ...owner.onlineOrders[0]!, status,
        lines: [{ skuId: 'preview-noodle-case', qty: 1, unitPriceVnd: 120_000 }], grossVnd: 120_000,
        allocations: shipped ? [{ lotId: 'preview-shipped-lot', skuId: 'preview-noodle-case', qty: 1 }] : [],
        placedDay: 49, dispatchedDay: shipped ? 50 : null, deliveredDay: delivered ? 51 : null,
        refusedDay: status === 'REFUSED' ? 51 : null, returnedDay: status === 'RETURNED' ? 52 : null,
        recognizedRevenueVnd: status === 'DELIVERED' ? 120_000 : 0,
        // Preview aggregate: 12,000 is combined packing + shipping, never production fulfilment content.
        fees: { platformVnd: shipped ? 21_600 : 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: shipped ? 12_000 : 0,
          returnHandlingVnd: 0, marketingVnd: 0 },
        settlement: delivered ? { dueDay: 58, amountVnd: 86_400, outstandingVnd: status === 'RETURNED' ? 0 : 86_400 } : null,
      }]
      break
    }
    case 'empty-content':
      props.content = PublicChannelContentSchema.parse({ ...content, retailSites: [], onlineSkuEligibility: [] })
      props.owner = OwnerChannelStateSchema.parse({ ...owner, retailSites: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] })
      props.products = []; props.siteViews = []; props.selectedSiteId = null; props.selectedSkuId = null; props.drafts = []
      props.finance = null; props.reach = null; props.example = null
      break
    case 'empty-products':
      props.products = []; props.selectedSkuId = null
      props.content = PublicChannelContentSchema.parse({ ...content, onlineSkuEligibility: [] })
      props.owner = OwnerChannelStateSchema.parse({ ...owner, channelMix: [], onlinePrices: [], onlineOrders: [] })
      props.drafts = []
      break
    case 'locked': props.lockedReason = 'Pha chuẩn bị đã kết thúc, không thể đổi lệnh.'; break
  }
  // Only invalid-mix intentionally contains a rejected draft, not a valid server projection.
  if (props.owner && state !== 'invalid-mix') props.owner = OwnerChannelStateSchema.parse(props.owner)
  return props
}
