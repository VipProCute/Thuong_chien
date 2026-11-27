import type { Alert, ClusterSkuReport, Content, MarketNews, MatchState } from '@tc/contracts'

export type AlertActivity = {
  clusterId: string; skuId: string; requestedPacks: number; deliveryLimitedPacks: number
  capacityLimitedPacks: number; stockoutOutletCount: number
}
type AlertInput = {
  state: MatchState; content: Content; companyId: string; day: number
  clusterSku: ClusterSkuReport[]; activity: AlertActivity[]; wageShortfall: number
  marketEvents?: MarketNews[]
}
type Context = {
  clusterId: string; skuId: string; clusterName: string; skuName: string
  stockoutDays: number; shortOutlets: number; outletCount: number; warehouseStock: number
  weeklySellIn: number; leadTime: number | undefined; requested: number; deliveryLimited: number
  capacityLimited: number; receivable: number; expiring: number; wageShortfall: number
}
type Candidate = { alert: Alert; quantity: number }
const severity: Alert['kind'][] = ['CASH_SHORTFALL', 'STOCKOUT', 'MARKET_EVENT', 'LOW_STOCK', 'RECEIVABLE_DUE', 'DELIVERY_LIMIT', 'CAPACITY', 'EXPIRY']
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const sum = (values: number[]) => values.reduce((total, value) => {
  const next = total + value
  if (!Number.isSafeInteger(next) || next < 0) throw new RangeError('Alert arithmetic overflow')
  return next
}, 0)
const candidate = (c: Context, kind: Alert['kind'], quantity: number, message: string): Candidate => ({
  alert: { clusterId: c.clusterId, skuId: c.skuId, kind, message }, quantity,
})

function stockout(c: Context): Candidate | undefined {
  // GDD §2.2, §9: name the outlets and product that ran out during the week.
  if (c.stockoutDays >= 2) return candidate(c, 'STOCKOUT', c.shortOutlets,
    `${c.shortOutlets} tạp hóa ở ${c.clusterName} thiếu ${c.skuName} trong ${c.stockoutDays} ngày`)
}
function lowStock(c: Context): Candidate | undefined {
  // GDD §2.1, §2.2: replenish before warehouse cover falls below lead time plus one day.
  if (c.leadTime === undefined || !c.weeklySellIn || !c.outletCount) return
  const needed = (BigInt(c.weeklySellIn) * BigInt(c.leadTime + 1) + 6n) / 7n
  if (BigInt(c.warehouseStock) < needed) {
    const shortage = Number(needed - BigInt(c.warehouseStock))
    if (!Number.isSafeInteger(shortage)) throw new RangeError('Alert arithmetic overflow')
    return candidate(c, 'LOW_STOCK', shortage,
      `${c.outletCount} tạp hóa ở ${c.clusterName} sắp hết ${c.skuName}; kho còn ${c.warehouseStock} gói, cần thêm ${shortage} gói`)
  }
}
function receivableDue(c: Context): Candidate | undefined {
  // GDD §2.2: receivables coming due are not cash already collected.
  if (c.receivable) return candidate(c, 'RECEIVABLE_DUE', c.receivable,
    `Công nợ ${c.clusterName}: ${c.receivable} VND đến hạn trong 2 ngày`)
}
function deliveryLimit(c: Context): Candidate | undefined {
  // GDD §3.1: the player's delivery policy can hold back requested GT packs.
  if (c.requested && BigInt(c.deliveryLimited) * 5n >= BigInt(c.requested)) return candidate(c, 'DELIVERY_LIMIT', c.deliveryLimited,
    `${c.clusterName}: giới hạn giao giữ lại ${c.deliveryLimited}/${c.requested} gói ${c.skuName}`)
}
function capacity(c: Context): Candidate | undefined {
  // GDD §2.2: report only staff capacity that actually constrained a delivery.
  if (c.capacityLimited) return candidate(c, 'CAPACITY', c.capacityLimited,
    `${c.clusterName}: thiếu công suất nhân viên, chậm ${c.capacityLimited} gói ${c.skuName}`)
}
function expiry(c: Context): Candidate | undefined {
  // GDD §2.2: warn before remaining stock expires.
  if (c.expiring) return candidate(c, 'EXPIRY', c.expiring,
    `${c.clusterName}: ${c.expiring} gói ${c.skuName} hết hạn trong 3 ngày`)
}
function cashShortfall(c: Context): Candidate | undefined {
  // GDD §2.2: retain the runner's unpaid-wages warning.
  if (c.wageShortfall) return candidate(c, 'CASH_SHORTFALL', c.wageShortfall, `Thiếu ${c.wageShortfall} VND tiền lương`)
}

export function buildAlerts(input: AlertInput): Alert[] {
  const { state, content, companyId, day, clusterSku, activity } = input
  const company = state.companies.find(c => c.id === companyId)
  if (!company) throw new Error('Missing alert company')
  const clusters = content.clusters.filter(c => c.regionId === company.regionId).sort((a, b) => compare(a.id, b.id))
  const skus = content.skus.filter(s => s.categoryId === company.categoryId).sort((a, b) => compare(a.id, b.id))
  const defaultCluster = clusters[0]?.id, defaultSku = skus[0]?.id
  if (!defaultCluster || !defaultSku) return []
  const pairs = new Map<string, { clusterId: string; skuId: string }>()
  const add = (clusterId: string, skuId: string) => pairs.set(`${clusterId}|${skuId}`, { clusterId, skuId })
  add(defaultCluster, defaultSku)
  for (const row of [...clusterSku, ...activity]) add(row.clusterId, row.skuId)
  for (const outlet of content.outlets.filter(o => company.partnerOutletIds.includes(o.id))) {
    for (const sku of skus) add(outlet.clusterId, sku.id)
  }
  const lots = state.inventoryLots.filter(l => l.qty > 0 && ((l.location.kind === 'WAREHOUSE' && l.location.companyId === companyId)
    || (l.location.kind === 'SHELF' && l.supplierCompanyId === companyId)))
  const lotCluster = (lot: typeof lots[number]) => lot.location.kind === 'SHELF'
    ? content.outlets.find(o => o.id === (lot.location.kind === 'SHELF' ? lot.location.outletId : ''))!.clusterId : defaultCluster
  for (const lot of lots) add(lotCluster(lot), lot.skuId)
  const due = state.receivables.filter(r => r.companyId === companyId && r.outstandingVnd > 0 && r.dueDay >= day && r.dueDay <= day + 2)
  for (const ar of due) add(content.outlets.find(o => o.id === ar.outletId)!.clusterId, defaultSku)
  const candidates: Candidate[] = (input.marketEvents ?? []).filter(item => item.kind === 'EVENT'
    && company.regionId !== null && item.regionIds.includes(company.regionId)
    && company.categoryId !== null && item.categoryIds.includes(company.categoryId))
    .map(item => ({ alert: { clusterId: defaultCluster, skuId: defaultSku, kind: 'MARKET_EVENT', message: item.text }, quantity: 0 }))
  for (const { clusterId, skuId } of pairs.values()) {
    const row = clusterSku.find(r => r.clusterId === clusterId && r.skuId === skuId)
    const observed = activity.find(r => r.clusterId === clusterId && r.skuId === skuId)
    const leads = content.suppliers.flatMap(s => s.offers.filter(o => o.skuId === skuId).map(o => o.leadTimeDays))
    const c: Context = {
      clusterId, skuId,
      clusterName: content.clusters.find(c => c.id === clusterId)!.name.slice(0, 70),
      skuName: content.skus.find(s => s.id === skuId)!.name.slice(0, 70),
      stockoutDays: row?.stockoutDays ?? 0, shortOutlets: observed?.stockoutOutletCount ?? 0,
      outletCount: content.outlets.filter(o => o.clusterId === clusterId && company.partnerOutletIds.includes(o.id)).length,
      warehouseStock: sum(lots.filter(l => l.location.kind === 'WAREHOUSE' && l.skuId === skuId).map(l => l.qty)),
      weeklySellIn: sum(clusterSku.filter(r => r.skuId === skuId).map(r => r.delivered)),
      leadTime: leads.length ? Math.min(...leads) : undefined,
      requested: observed?.requestedPacks ?? 0, deliveryLimited: observed?.deliveryLimitedPacks ?? 0,
      capacityLimited: observed?.capacityLimitedPacks ?? 0,
      // shortcut: invoices have no SKU; use the first category SKU until contracts retain invoice lines.
      receivable: skuId === defaultSku ? sum(due.filter(r => content.outlets.find(o => o.id === r.outletId)!.clusterId === clusterId).map(r => r.outstandingVnd)) : 0,
      expiring: sum(lots.filter(l => l.skuId === skuId && lotCluster(l) === clusterId && l.expiryDay >= day && l.expiryDay <= day + 3).map(l => l.qty)),
      wageShortfall: clusterId === defaultCluster && skuId === defaultSku ? input.wageShortfall : 0,
    }
    for (const rule of [stockout, lowStock, receivableDue, deliveryLimit, capacity, expiry, cashShortfall]) {
      const result = rule(c)
      if (result) candidates.push(result)
    }
  }
  // GDD §2.1: fixed severity, quantity, cluster and SKU ordering keeps the top three replay-stable.
  return candidates.sort((a, b) => severity.indexOf(a.alert.kind) - severity.indexOf(b.alert.kind)
    || b.quantity - a.quantity || compare(a.alert.clusterId, b.alert.clusterId) || compare(a.alert.skuId, b.alert.skuId))
    .slice(0, 3).map(c => c.alert)
}
