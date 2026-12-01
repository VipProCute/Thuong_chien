import type { OwnerMatchState } from '@tc/contracts'
import type { PublicContent } from '../types.ts'
import type { ChannelsProps } from './types.ts'

export function channelStars(state: OwnerMatchState, content: PublicContent): ChannelsProps['activeStars'] {
  const stars = { DMS: 0, ERP: 0, TMS: 0, CRM: 0 }
  for (const family of content.tech?.families ?? []) {
    const key = family.id.toUpperCase() as keyof typeof stars
    if (!(key in stars)) continue
    if (family.kind === 'ACTIVE') {
      // Active entitlements come from the owner feature list, not purchased stars.
      family.stars.forEach((tier, index) => {
        if (tier.features.every(feature => state.tech?.features.some(flag => flag.feature === feature && flag.enabled))) stars[key] = index + 1
      })
    } else {
      const product = state.tech?.company.products.find(row => row.familyId === family.id && row.equipped
        && (row.suspendedFromWeek === null || row.suspendedFromWeek > state.round))
      stars[key] = product?.stars ?? 0
    }
  }
  return stars
}

export function channelProducts(state: OwnerMatchState, content: PublicContent) {
  return content.skus.filter(sku => sku.categoryId === state.company.categoryId).map(sku => ({
    skuId: sku.id, name: sku.name, shelfPriceVnd: sku.shelfPriceVnd,
    onlineEnabled: state.channels?.channelMix.some(mix => mix.skuId === sku.id && mix.marketplaceBps + mix.d2cBps > 0) ?? false,
  }))
}

export function channelSiteViews(state: OwnerMatchState, content: PublicContent) {
  const handling = content.categories.find(category => category.id === state.company.categoryId)?.storage
  return (content.channels?.retailSites ?? []).map(site => ({
    siteId: site.id, regionName: content.regions.find(region => region.id === site.regionId)?.name ?? site.regionId,
    availabilityText: 'Máy chủ kiểm tra hợp đồng khi lưu nháp',
    staffText: 'Máy chủ kiểm tra nhân sự khi lưu nháp',
    handlingReason: handling && !site.permittedHandling.includes(handling) ? 'Mặt bằng không hỗ trợ bảo quản ngành hàng' : undefined,
    overlapText: 'Độ trùng khách: đang đo',
  }))
}

export function channelInventory(state: OwnerMatchState): ChannelsProps['inventory'] {
  return {
    commonPacks: state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.owner.kind === 'COMPANY' && lot.owner.companyId === state.company.id).reduce((sum, lot) => sum + lot.qty, 0),
    inTransitPacks: state.channels?.onlineOrders.filter(order => order.status === 'IN_TRANSIT').flatMap(order => order.lines).reduce((sum, line) => sum + line.qty, 0) ?? 0,
    returnsPacks: null, reservedVnd: null,
  }
}
