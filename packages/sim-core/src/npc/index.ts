// Rule-based NPC policies satisfying GDD §1.2 fairness and §4.5 competitive profiles.
import {
  type Command,
  CommandSchema,
  type Content,
  type MatchState,
  MAX_COMMAND_QTY,
  type Rng,
} from '@tc/contracts'
import { availableCash } from './../validate.ts'

/**
 * Choose starting region and category for an NPC company during SETUP.
 * COST_LEADER prefers industrial + noodles to satisfy GDD §12.3 test scenario.
 */
export function pickNpcSetup(
  state: MatchState,
  companyId: string,
  content: Content,
  rng: Rng,
): { regionId: string; categoryId: string } {
  const company = state.companies.find(c => c.id === companyId)
  const profile = company?.profile ?? 'COST_LEADER'

  const openRegions = content.regions.filter(r => r.open)
  const availableRegions = openRegions.length > 0 ? openRegions : content.regions
  const categories = content.categories

  const isIndustrial = (r: { id: string; name: string }) =>
    r.id === 'industrial' || r.name.toLowerCase().includes('công nghiệp')
  const isNoodles = (c: { id: string; name: string }) =>
    c.id === 'C07' || c.name.toLowerCase().includes('mì') || c.name.toLowerCase().includes('noodle')

  const industrialRegion = availableRegions.find(isIndustrial)
  const noodlesCat = categories.find(isNoodles)

  if (profile === 'COST_LEADER') {
    // shortcut: prefers factory area + instant noodles for volume play, upgrade when map scoring expands (S3)
    const regionId = industrialRegion?.id ?? availableRegions[0].id
    const categoryId = noodlesCat?.id ?? categories[0].id
    return { regionId, categoryId }
  }

  if (profile === 'COVERAGE_BUILDER') {
    // Prefers residential or highest outlet density, fast-moving consumer category
    const residential = availableRegions.find(r => r.id === 'residential' || r.name.toLowerCase().includes('dân cư'))
    const maxOutletRegion = [...availableRegions].sort((a, b) => b.outletCount - a.outletCount)[0]
    const regionId = residential?.id ?? maxOutletRegion?.id ?? availableRegions[0].id

    const waterCat = categories.find(c => c.id === 'C01' || c.name.toLowerCase().includes('nước'))
    const nonNoodles = categories.find(c => !isNoodles(c))
    const categoryId = waterCat?.id ?? nonNoodles?.id ?? categories[0].id
    return { regionId, categoryId }
  }

  // DIGITAL_OPTIMIZER: draws uniformly from open regions and categories using rng
  const regionIndex = rng.nextInt(availableRegions.length)
  const catIndex = rng.nextInt(categories.length)
  return {
    regionId: availableRegions[regionIndex].id,
    categoryId: categories[catIndex].id,
  }
}

/**
 * Weekly decisions for an NPC company.
 * Reads ONLY own company/orders/stock and state.publicSignals — GDD fairness.
 */
export function decideNpcCommands(
  state: MatchState,
  companyId: string,
  content: Content,
  rng: Rng,
): Command[] {
  const company = state.companies.find(c => c.id === companyId)
  if (!company || company.profile === 'PLAYER' || !company.regionId || !company.categoryId) return []

  const profile = company.profile
  const primarySku = content.skus.find(s => s.categoryId === company.categoryId)
  if (!primarySku) return []

  const partneredOutlets = content.outlets.filter(o => company.partnerOutletIds.includes(o.id))
  const regionClusters = content.clusters.filter(c => c.regionId === company.regionId
    && partneredOutlets.some(o => o.clusterId === c.id))
  const primaryCluster = regionClusters.length > 1
    ? regionClusters[rng.nextInt(regionClusters.length)]
    : regionClusters[0]

  const supplier = content.suppliers.find(s => s.offers.some(o => o.skuId === primarySku.id))
  const offer = supplier?.offers.find(o => o.skuId === primarySku.id)
  const unitCostVnd = offer?.unitCostVnd ?? primarySku.wholesalePriceVnd
  const moq = offer?.moq ?? 1

  const compObservedPrices = state.publicSignals
    .filter(s => s.companyId !== companyId)
    .flatMap(s => s.observedPrices.filter(p => p.skuId === primarySku.id).map(p => p.priceVnd))
  const minObserved = compObservedPrices.length > 0 ? Math.min(...compObservedPrices) : primarySku.wholesalePriceVnd
  const avgObserved = compObservedPrices.length > 0
    ? Number(compObservedPrices.reduce((sum, price) => sum + BigInt(price), 0n) / BigInt(compObservedPrices.length))
    : primarySku.wholesalePriceVnd

  let indexBps = 10000
  if (profile === 'COST_LEADER') {
    indexBps = primarySku.wholesalePriceVnd === 0 ? 9500 : Math.max(9500, Math.min(9700,
      Math.floor(Math.max(0, minObserved - 100) / primarySku.wholesalePriceVnd * 10000)))
  } else if (profile === 'DIGITAL_OPTIMIZER' && primarySku.wholesalePriceVnd > 0) {
    indexBps = Math.max(9800, Math.min(10300, Math.floor(avgObserved / primarySku.wholesalePriceVnd * 10000)))
  }
  const commands: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps }]

  if (primaryCluster) {
    const requestedPacks = state.gtOrders
      .filter(o => o.companyId === companyId && o.clusterId === primaryCluster.id && o.skuId === primarySku.id
        && partneredOutlets.some(outlet => outlet.id === o.outletId && outlet.clusterId === primaryCluster.id))
      .reduce((sum, o) => sum + BigInt(o.remainingQty), 0n)
    const desiredLimit = profile === 'COST_LEADER' ? 100 : profile === 'COVERAGE_BUILDER' ? 50 : 35
    commands.push({
      type: 'SET_GT_DELIVERY_LIMIT',
      clusterId: primaryCluster.id,
      skuId: primarySku.id,
      maxPacksPerDay: Number(requestedPacks < BigInt(desiredLimit) ? requestedPacks : BigInt(desiredLimit)),
    })
  }

  const warehouseStock = state.inventoryLots
    .filter(l => l.owner.kind === 'COMPANY' && l.owner.companyId === companyId && l.skuId === primarySku.id)
    .reduce((sum, l) => sum + l.qty, 0)
  const openPoStock = state.purchaseOrders
    .filter(po => po.companyId === companyId && po.skuId === primarySku.id)
    .reduce((sum, po) => sum + po.qty, 0)
  const stockThreshold = profile === 'COST_LEADER' ? 100 : profile === 'COVERAGE_BUILDER' ? 50 : 25
  let cashRemaining = availableCash(state, company)

  if (warehouseStock + openPoStock < stockThreshold && supplier && offer) {
    const desiredQty = profile === 'COST_LEADER' ? Math.max(moq * 3, 150)
      : profile === 'COVERAGE_BUILDER' ? Math.max(moq, 60) : Math.max(moq, 30)
    const maxAffordable = unitCostVnd === 0 ? MAX_COMMAND_QTY : Number(cashRemaining > 0n ? cashRemaining / BigInt(unitCostVnd) : 0n)
    const poQty = Math.min(desiredQty, maxAffordable, MAX_COMMAND_QTY)
    if (poQty >= moq && poQty > 0) {
      commands.push({ type: 'PLACE_PO', supplierId: supplier.id, skuId: primarySku.id, qty: poQty })
      cashRemaining -= BigInt(poQty) * BigInt(unitCostVnd)
    }
  }

  if (profile === 'COVERAGE_BUILDER') {
    const salesCount = company.workforce.filter(w => w.role === 'sales').reduce((sum, w) => sum + w.headcount, 0)
    if (salesCount < 4 && cashRemaining >= 10_000_000n) {
      commands.push({ type: 'HIRE', role: 'sales', count: 1 })
    }
  }

  return commands.map(cmd => CommandSchema.parse(cmd))
}
