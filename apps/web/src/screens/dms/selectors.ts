import { MAX_COMMAND_QTY, PriceIndexBpsSchema } from '@tc/contracts'
import type { Command, OwnerMatchState, WeeklyReport } from '@tc/contracts'
import type { PublicContent } from '../types.ts'

export function openOrderPacks(state: OwnerMatchState, clusterId: string, skuId: string): number {
  const partners = new Set(state.company.partnerOutletIds)
  const total = state.gtOrders.reduce((sum, order) => order.companyId === state.company.id
    && order.clusterId === clusterId && order.skuId === skuId && partners.has(order.outletId)
    ? sum + BigInt(order.remainingQty) : sum, 0n)
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Open order packs overflow')
  return Number(total)
}

export function perDayCap(openPacks: number): number {
  if (!Number.isSafeInteger(openPacks) || openPacks < 0) throw new RangeError('Invalid order packs')
  return Math.ceil(openPacks / 7)
}

export function priceIndexExample(referenceVnd: number, indexBps: number): number {
  if (!Number.isSafeInteger(referenceVnd) || referenceVnd < 0) throw new RangeError('Invalid reference price')
  PriceIndexBpsSchema.parse(indexBps)
  const price = BigInt(referenceVnd) * BigInt(indexBps) / 1_000_000n * 100n
  if (price > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Wholesale price overflow')
  return Number(price)
}

export function orderedAlerts(report: WeeklyReport | null) {
  // The report array is already in server priority order; there is no client-side severity score.
  return report?.alerts.slice(0, 3) ?? []
}

export function draftPriceIndex(state: OwnerMatchState, commands: Command[]): number {
  return commands.findLast(command => command.type === 'SET_PRICE_INDEX')?.indexBps ?? state.company.policies.priceIndexBps
}

export function clusterRows(state: OwnerMatchState, content: PublicContent, commands: Command[], report: WeeklyReport | null) {
  const partners = new Set(state.company.partnerOutletIds)
  const outlets = content.outlets.filter(outlet => partners.has(outlet.id))
  const skus = content.skus.filter(sku => sku.categoryId === state.company.categoryId)
  const indexBps = draftPriceIndex(state, commands)
  return content.clusters.filter(cluster => outlets.some(outlet => outlet.clusterId === cluster.id)).map(cluster => {
    const clusterOutlets = outlets.filter(outlet => outlet.clusterId === cluster.id)
    const outletIds = new Set(clusterOutlets.map(outlet => outlet.id))
    const rows = skus.map(sku => {
      const openPacks = openOrderPacks(state, cluster.id, sku.id)
      const cap = perDayCap(openPacks)
      const pending = commands.findLast((command): command is Extract<Command, { type: 'SET_GT_DELIVERY_LIMIT' }> => command.type === 'SET_GT_DELIVERY_LIMIT'
        && command.clusterId === cluster.id && command.skuId === sku.id)
      const saved = state.company.policies.deliveryLimits.find(limit => limit.clusterId === cluster.id && limit.skuId === sku.id)
      const shelfStock = state.inventoryLots.filter(lot => lot.skuId === sku.id && lot.supplierCompanyId === state.company.id
        && lot.owner.kind === 'OUTLET' && lot.location.kind === 'SHELF' && outletIds.has(lot.location.outletId))
        .reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
      if (shelfStock > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Shelf stock overflow')
      return {
        id: `${cluster.id}:${sku.id}`, clusterId: cluster.id, clusterName: cluster.name,
        skuId: sku.id, skuName: sku.name, openPacks, cap,
        configuredLimit: pending?.maxPacksPerDay ?? saved?.maxPacksPerDay ?? cap,
        limit: Math.min(pending?.maxPacksPerDay ?? saved?.maxPacksPerDay ?? cap, cap, MAX_COMMAND_QTY),
        changed: pending !== undefined, shelfStock: Number(shelfStock),
        stockoutDays: report?.clusterSku.find(row => row.clusterId === cluster.id && row.skuId === sku.id)?.stockoutDays ?? null,
        priceVnd: priceIndexExample(sku.wholesalePriceVnd, indexBps),
      }
    })
    return { ...cluster, outletCount: clusterOutlets.length, rows }
  })
}

export function clusterPins(state: OwnerMatchState, content: PublicContent, report: WeeklyReport | null) {
  const partners = new Set(state.company.partnerOutletIds)
  const points = content.clusters.flatMap(cluster => {
    const outlets = content.outlets.filter(outlet => outlet.clusterId === cluster.id && partners.has(outlet.id))
    if (!outlets.length) return []
    return [{
      id: cluster.id, label: cluster.name, count: outlets.length,
      x: outlets.reduce((sum, outlet) => sum + outlet.position.x, 0) / outlets.length,
      y: outlets.reduce((sum, outlet) => sum + outlet.position.y, 0) / outlets.length,
      stockout: report?.clusterSku.some(row => row.clusterId === cluster.id && row.stockoutDays > 0)
        || report?.alerts.some(alert => alert.clusterId === cluster.id && alert.kind === 'STOCKOUT') || false,
    }]
  })
  const xs = points.map(point => point.x), ys = points.map(point => point.y)
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys)
  return points.map(point => ({ ...point,
    x: right === left ? 160 : 40 + (point.x - left) / (right - left) * 240,
    y: bottom === top ? 90 : 40 + (point.y - top) / (bottom - top) * 90,
  }))
}

export function regionalCompetitors(state: OwnerMatchState) {
  return state.competitors.filter(signal => signal.regionId === state.company.regionId
    && signal.categoryId === state.company.categoryId && signal.activeOutletCount > 0)
    .sort((a, b) => (b.marketShareBps ?? -1) - (a.marketShareBps ?? -1))
}
