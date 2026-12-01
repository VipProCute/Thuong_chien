// Rule-based NPC policies satisfying GDD §1.2 fairness and §4.5 competitive profiles.
import {
  type Command,
  type Company,
  CommandSchema,
  type Content,
  type MatchConfig,
  type MatchState,
  MAX_COMMAND_QTY,
  type Rng,
} from '@tc/contracts'
import { availableCash } from './../validate.ts'
import { newsBelief } from './news.ts'
import { legacyNpcParams } from './utility-v1.ts'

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

// Target days of cover per profile (T47); cost leader holds the deepest stock, digital the leanest.
export const COVER_DAYS = { COST_LEADER: 13, COVERAGE_BUILDER: 10, DIGITAL_OPTIMIZER: 7 } as const
// Floor on weekly packs per public outlet so week 1 and stock-outs do not size POs to zero.
const MIN_PACKS_PER_OUTLET_WEEK = 10

/**
 * Weekly decisions for an NPC company.
 * Reads ONLY own company/orders/stock and state.publicSignals — GDD fairness.
 */
export function decideNpcCommands(
  state: MatchState,
  companyId: string,
  content: Content,
  rng: Rng,
  config?: MatchConfig,
  profileOverride?: Exclude<Company['profile'], 'PLAYER'>,
): Command[] {
  const company = state.companies.find(c => c.id === companyId)
  const profile = profileOverride ?? company?.profile
  if (!company || !profile || profile === 'PLAYER' || !company.regionId || !company.categoryId) return []

  const news = newsBelief(state, company, content, legacyNpcParams(profile), config)
  const primarySku = content.skus.find(s => s.categoryId === company.categoryId)
  if (!primarySku) return []

  const partneredOutlets = content.outlets.filter(o => company.partnerOutletIds.includes(o.id))
  const regionClusters = content.clusters.filter(c => c.regionId === company.regionId
    && partneredOutlets.some(o => o.clusterId === c.id))
  const primaryCluster = regionClusters.length > 1
    ? regionClusters[rng.nextInt(regionClusters.length)]
    : regionClusters[0]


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

  const own = (lot: { owner: { kind: string; companyId?: string } }) => lot.owner.kind === 'COMPANY' && lot.owner.companyId === companyId
  const ownLots = state.inventoryLots.filter(own)
  const ownPos = state.purchaseOrders.filter(po => po.companyId === companyId)
  const skuById = (id: string) => content.skus.find(s => s.id === id)
  const capacityOf = (skuId: string) => skuById(skuId)?.pack.capacityUnits ?? 1
  let spaceLeft = company.warehouseCapacityUnits
    - ownLots.reduce((sum, l) => sum + l.qty * capacityOf(l.skuId), 0)
    - ownPos.reduce((sum, po) => sum + po.qty * capacityOf(po.skuId), 0)
  let cashRemaining = availableCash(state, company)
  const outletCount = content.regions.find(r => r.id === company.regionId)?.outletCount ?? 0
  const coverDays = profile === 'COST_LEADER' ? COVER_DAYS.COST_LEADER : profile === 'COVERAGE_BUILDER' ? COVER_DAYS.COVERAGE_BUILDER : COVER_DAYS.DIGITAL_OPTIMIZER

  // Days-of-cover purchasing (same idea as the harness player); reads only own stock, orders and sales.
  for (const sku of content.skus.filter(s => s.categoryId === company.categoryId)) {
    const stock = ownLots.filter(l => l.skuId === sku.id).reduce((sum, l) => sum + l.qty, 0)
    const pending = ownPos.filter(po => po.skuId === sku.id).reduce((sum, po) => sum + po.qty, 0)
    const lastWeek = state.recentSales.filter(s => s.supplierCompanyId === companyId && s.skuId === sku.id).reduce((sum, s) => sum + s.qty, 0)
      + state.gtOrders.filter(o => o.companyId === companyId && o.skuId === sku.id).reduce((sum, o) => sum + o.remainingQty, 0)
    const weekly = Math.max(state.round > 1 ? lastWeek : stock, outletCount * MIN_PACKS_PER_OUTLET_WEEK) * news.demandMultiplier
    const needed = Math.ceil(weekly * (coverDays + news.extraCoverDays) / 7) - stock - pending
    const supplier = content.suppliers.find(s => s.offers.some(o => o.skuId === sku.id))
    const offer = supplier?.offers.find(o => o.skuId === sku.id)
    if (needed <= 0 || !supplier || !offer) continue
    const affordable = offer.unitCostVnd === 0 ? MAX_COMMAND_QTY : Number(cashRemaining > 0n ? cashRemaining / BigInt(offer.unitCostVnd) : 0n)
    const qty = Math.min(Math.ceil(needed / offer.moq) * offer.moq, affordable, Math.floor(Math.max(0, spaceLeft) / capacityOf(sku.id)), MAX_COMMAND_QTY)
    if (qty < offer.moq || qty <= 0) continue
    commands.push({ type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty })
    cashRemaining -= BigInt(qty) * BigInt(offer.unitCostVnd)
    spaceLeft -= qty * capacityOf(sku.id)
  }

  if (profile === 'COVERAGE_BUILDER') {
    const salesCount = company.workforce.filter(w => w.role === 'sales').reduce((sum, w) => sum + w.headcount, 0)
    if (salesCount < 4 && cashRemaining >= 10_000_000n) {
      commands.push({ type: 'HIRE', role: 'sales', count: 1 })
    }
  }

  return commands.map(cmd => CommandSchema.parse(cmd))
}
