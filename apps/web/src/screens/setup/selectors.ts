import type { PublicContent } from '../types.ts'

const regionPoints: Record<string, string> = {
  residential: '40,70 370,40 400,225 380,425 60,445 20,255',
  industrial: '495,30 950,36 960,225 690,215 495,200',
  central_market: '510,250 650,235 705,340 620,425 505,412',
  new_urban: '715,245 955,255 945,440 745,445 720,350',
  suburban: '60,475 380,455 620,462 930,472 930,596 60,596',
}

export function levelLabel(level: 'LOW' | 'MID' | 'HIGH' | undefined, compact = false): string {
  return level === 'LOW' ? 'Thấp' : level === 'MID' ? (compact ? 'TB' : 'Trung bình') : level === 'HIGH' ? 'Cao' : '—'
}

export function sharePercent(shareBps: number): string {
  return `${(shareBps / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}%`
}

export function wholesaleMargin(content: PublicContent, categoryId: string): number | undefined {
  const skus = content.skus.filter(sku => sku.categoryId === categoryId)
  const margins = skus.flatMap(sku => {
    const costs = content.suppliers.flatMap(supplier => supplier.offers.filter(offer => offer.skuId === sku.id).map(offer => offer.unitCostVnd))
    return costs.length ? [(sku.wholesalePriceVnd - Math.min(...costs)) / sku.wholesalePriceVnd * 100] : []
  }).sort((a, b) => a - b)
  if (!margins.length || margins.length !== skus.length) return undefined
  const middle = Math.floor(margins.length / 2)
  return margins.length % 2 ? margins[middle] : (margins[middle - 1] + margins[middle]) / 2
}

export function getOpenRegions(content: PublicContent) {
  return content.regions.filter(region => region.open)
}

export function getRegionPoints(regionId: string): string {
  return regionPoints[regionId] ?? ''
}

export function getClusterPins(content: PublicContent) {
  const clusters = new Map(content.clusters.map(cluster => [cluster.id, cluster]))
  const pins = new Map<string, { id: string; label: string; count: number; xPct: number; yPct: number }>()
  for (const outlet of content.outlets) {
    const cluster = clusters.get(outlet.clusterId)
    if (!cluster) continue
    const pin = pins.get(cluster.id) ?? { id: cluster.id, label: cluster.name, count: 0, xPct: 0, yPct: 0 }
    pin.count += 1
    pin.xPct += outlet.position.x / content.map.width * 100
    pin.yPct += outlet.position.y / content.map.height * 100
    pins.set(cluster.id, pin)
  }
  return [...pins.values()].map(pin => ({
    ...pin,
    xPct: pin.xPct / pin.count,
    yPct: pin.yPct / pin.count,
    x: pin.xPct / pin.count * 10,
    y: pin.yPct / pin.count * 7,
  }))
}

export function getWarehouseMarker(regionId: string) {
  // shortcut: schematic locations only; use public warehouse coordinates when available.
  return ({ industrial: { x: 535, y: 128 }, residential: { x: 105, y: 215 } } as Record<string, { x: number; y: number }>)[regionId]
}

export function isReadyShortcut(event: { key: string; defaultPrevented: boolean; repeat: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; target: EventTarget | null }): boolean {
  if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false
  return !(typeof Element !== 'undefined' && event.target instanceof Element && event.target.closest('input, textarea, select, button, a, [role="button"], [contenteditable]:not([contenteditable="false"])'))
}

export function canStartMatch(regionId: string | null, categoryId: string | null): boolean {
  return Boolean(regionId && categoryId)
}
