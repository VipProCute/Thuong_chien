// Rule-based NPC policies satisfying GDD §1.2 fairness and §4.5 competitive profiles.
import {
  type Command,
  CommandSchema,
  type Content,
  type MatchState,
  type Rng,
} from '@tc/contracts'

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
 * Reads ONLY own company and state.publicSignals (never rivals' private drafts/policies) — GDD fairness.
 */
export function decideNpcCommands(
  state: MatchState,
  companyId: string,
  content: Content,
  rng: Rng,
): Command[] {
  const company = state.companies.find(c => c.id === companyId)
  if (!company || company.profile === 'PLAYER') return []

  const profile = company.profile
  const regionId = company.regionId ?? content.regions.find(r => r.open)?.id ?? content.regions[0].id
  const categoryId = company.categoryId ?? content.categories[0].id

  const categorySkus = content.skus.filter(s => s.categoryId === categoryId)
  const primarySku = categorySkus[0] ?? content.skus[0]
  if (!primarySku) return []

  const regionClusters = content.clusters.filter(c => c.regionId === regionId)
  const primaryCluster = regionClusters.length > 1
    ? regionClusters[rng.nextInt(regionClusters.length)]
    : (regionClusters[0] ?? content.clusters[0])

  // Supplier offer for primary SKU
  const supplier = content.suppliers.find(s => s.offers.some(o => o.skuId === primarySku.id))
  const offer = supplier?.offers.find(o => o.skuId === primarySku.id)
  const unitCostVnd = offer?.unitCostVnd ?? primarySku.wholesalePriceVnd
  const moq = offer?.moq ?? 1

  // Competitive signals from publicSignals only (never rivals' private policies)
  const competitorSignals = state.publicSignals.filter(s => s.companyId !== companyId)
  const compObservedPrices = competitorSignals
    .flatMap(s => s.observedPrices.filter(p => p.skuId === primarySku.id).map(p => p.priceVnd))

  const minObserved = compObservedPrices.length > 0 ? Math.min(...compObservedPrices) : primarySku.wholesalePriceVnd
  const avgObserved = compObservedPrices.length > 0
    ? Math.floor(compObservedPrices.reduce((a, b) => a + b, 0) / compObservedPrices.length)
    : primarySku.wholesalePriceVnd

  // Own stock from warehouse lots and open POs
  const warehouseStock = state.inventoryLots
    .filter(l => l.owner.kind === 'COMPANY' && l.owner.companyId === companyId && l.skuId === primarySku.id)
    .reduce((sum, l) => sum + l.qty, 0)

  const openPoStock = state.purchaseOrders
    .filter(po => po.companyId === companyId && po.skuId === primarySku.id)
    .reduce((sum, po) => sum + po.qty, 0)

  const totalStock = warehouseStock + openPoStock

  let cashRemaining = Math.max(0, Math.floor(company.cash))
  let poSpend = 0
  const commands: Command[] = []

  // Profile-specific rules
  if (profile === 'COST_LEADER') {
    // 1. Low price: discount 10% or undercut public prices, keeping above cost floor
    let priceVnd = Math.floor(primarySku.wholesalePriceVnd * 0.90)
    if (compObservedPrices.length > 0) {
      priceVnd = Math.min(priceVnd, minObserved - 100)
    }
    const costFloor = Math.min(unitCostVnd, Math.floor(primarySku.wholesalePriceVnd * 0.85))
    priceVnd = Math.max(costFloor, Math.max(1, priceVnd))
    commands.push({ type: 'SET_PRICE', skuId: primarySku.id, priceVnd })

    // 2. High delivery limit to move big lots
    if (primaryCluster) {
      commands.push({
        type: 'SET_GT_DELIVERY_LIMIT',
        clusterId: primaryCluster.id,
        skuId: primarySku.id,
        maxPacksPerDay: 100,
      })
    }

    // 3. Large lot replenishment policy
    commands.push({
      type: 'SET_REPLENISHMENT',
      skuId: primarySku.id,
      minQty: 80,
      targetQty: 250,
      maxSpendVnd: Math.min(cashRemaining, 250 * unitCostVnd),
    })

    // 4. Big lot PO: order large batch when inventory runs low
    if (totalStock < 100 && supplier && offer) {
      const desiredQty = Math.max(moq * 3, 150)
      const maxAffordable = Math.floor(cashRemaining / unitCostVnd)
      const poQty = Math.min(desiredQty, maxAffordable)
      if (poQty >= moq && poQty > 0) {
        commands.push({
          type: 'PLACE_PO',
          supplierId: supplier.id,
          skuId: primarySku.id,
          qty: poQty,
        })
        poSpend = poQty * unitCostVnd
        cashRemaining -= poSpend
      }
    }

    // 5. Standard wage
    const salesRole = content.roles.find(r => r.role === 'sales')
    commands.push({
      type: 'SET_WAGE',
      role: 'sales',
      weeklyVnd: salesRole?.baseWeeklyWageVnd ?? 1_500_000,
    })
  } else if (profile === 'COVERAGE_BUILDER') {
    // 1. Premium price (+10%) to fund expansion
    let priceVnd = Math.floor(primarySku.wholesalePriceVnd * 1.10)
    if (compObservedPrices.length > 0) {
      priceVnd = Math.max(priceVnd, avgObserved + 200)
    }
    priceVnd = Math.max(1, priceVnd)
    commands.push({ type: 'SET_PRICE', skuId: primarySku.id, priceVnd })

    // 2. Moderate delivery limit
    if (primaryCluster) {
      commands.push({
        type: 'SET_GT_DELIVERY_LIMIT',
        clusterId: primaryCluster.id,
        skuId: primarySku.id,
        maxPacksPerDay: 50,
      })
    }

    // 3. Replenishment policy
    commands.push({
      type: 'SET_REPLENISHMENT',
      skuId: primarySku.id,
      minQty: 40,
      targetQty: 100,
      maxSpendVnd: Math.min(cashRemaining, 100 * unitCostVnd),
    })

    // 4. Reserve PO spend first
    if (totalStock < 50 && supplier && offer) {
      const desiredQty = Math.max(moq, 60)
      const maxAffordable = Math.floor(cashRemaining / unitCostVnd)
      const poQty = Math.min(desiredQty, maxAffordable)
      if (poQty >= moq && poQty > 0) {
        commands.push({
          type: 'PLACE_PO',
          supplierId: supplier.id,
          skuId: primarySku.id,
          qty: poQty,
        })
        poSpend = poQty * unitCostVnd
        cashRemaining -= poSpend
      }
    }

    // 5. Expand outlets in region if cash permits
    if (regionId && cashRemaining >= 20_000_000) {
      const budgetVnd = Math.min(10_000_000, Math.floor(cashRemaining / 5))
      commands.push({ type: 'EXPAND_OUTLETS', regionId, budgetVnd })
      cashRemaining -= budgetVnd
    }

    // 6. Hire sales staff to cover additional outlets
    const salesCount = company.workforce.find(w => w.role === 'sales')?.headcount ?? 0
    if (salesCount < 4 && cashRemaining >= 10_000_000) {
      commands.push({ type: 'HIRE', role: 'sales', count: 1 })
    }
  } else {
    // DIGITAL_OPTIMIZER: tight stock cover, balanced price
    // 1. Balanced price (catalog wholesale or market average)
    let priceVnd = compObservedPrices.length > 0 ? avgObserved : primarySku.wholesalePriceVnd
    priceVnd = Math.max(1, priceVnd)
    commands.push({ type: 'SET_PRICE', skuId: primarySku.id, priceVnd })

    // 2. Tight delivery limit
    if (primaryCluster) {
      commands.push({
        type: 'SET_GT_DELIVERY_LIMIT',
        clusterId: primaryCluster.id,
        skuId: primarySku.id,
        maxPacksPerDay: 35,
      })
    }

    // 3. Tight replenishment
    commands.push({
      type: 'SET_REPLENISHMENT',
      skuId: primarySku.id,
      minQty: 15,
      targetQty: 45,
      maxSpendVnd: Math.min(cashRemaining, 45 * unitCostVnd),
    })

    // 4. Lean PO (just-in-time)
    if (totalStock < 25 && supplier && offer) {
      const desiredQty = Math.max(moq, 30)
      const maxAffordable = Math.floor(cashRemaining / unitCostVnd)
      const poQty = Math.min(desiredQty, maxAffordable)
      if (poQty >= moq && poQty > 0) {
        commands.push({
          type: 'PLACE_PO',
          supplierId: supplier.id,
          skuId: primarySku.id,
          qty: poQty,
        })
        poSpend = poQty * unitCostVnd
        cashRemaining -= poSpend
      }
    }

    // 5. Efficient warehouse wage
    commands.push({
      type: 'SET_WAGE',
      role: 'warehouse',
      weeklyVnd: 1_200_000,
    })
  }

  // Safety: at most 6 commands, every command passes CommandSchema
  return commands.slice(0, 6).map(cmd => CommandSchema.parse(cmd))
}
