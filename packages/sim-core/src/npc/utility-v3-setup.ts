import type { Content, MatchState, Rng } from '@tc/contracts'
import { seatAvailable, sectorOutletAccepts } from '../sector.ts'

/** Public opportunity proxy, not a forecast of hidden household demand. */
export function publicSeatContribution(content: Pick<Content, 'regions' | 'categories' | 'clusters' | 'outlets' | 'skus'
  | 'suppliers' | 'startingOutletCount' | 'startingWarehouseCapacityUnits' | 'startingCashVnd'
  | 'logisticsPerPackVnd' | 'roles' | 'startingWorkforce'>, regionId: string, categoryId: string) {
  const region = content.regions.find(row => row.id === regionId)
  const category = content.categories.find(row => row.id === categoryId)
  if (!region || !category || !seatAvailable(content, regionId, categoryId)) return null
  const clusters = new Set(content.clusters.filter(row => row.regionId === regionId).map(row => row.id))
  const regional = content.outlets.filter(row => clusters.has(row.clusterId))
  const outlets = regional.filter(row => sectorOutletAccepts(row, category))
  const skus = content.skus.filter(row => row.categoryId === categoryId)
  if (outlets.length < content.startingOutletCount || !skus.length) return null
  // shortcut: ordinal fit × public households proxies audience; replace when public eligible-audience facts are contracted.
  const fit = category.publicProfile?.regionFit[regionId]
  const fitFraction = fit ? (['LOW', 'MID', 'HIGH'].indexOf(fit) + 1) / 3 : 1
  const audience = region.households * outlets.length / Math.max(1, regional.length) * fitFraction
  let contribution = 0
  for (const sku of skus) {
    const offers = content.suppliers.flatMap(supplier => supplier.offers.filter(row => row.skuId === sku.id))
    if (!offers.length) continue
    const cost = Math.min(...offers.map(row => row.unitCostVnd))
    const packs = Math.min(audience / sku.pack.standardUnits,
      content.startingWarehouseCapacityUnits / skus.length / sku.pack.capacityUnits,
      outlets.reduce((sum, row) => sum + row.shelfCapacityPacks, 0) / skus.length,
      cost ? content.startingCashVnd / skus.length / cost : Number.MAX_SAFE_INTEGER)
    const gross = packs * (sku.wholesalePriceVnd - cost - (content.logisticsPerPackVnd ?? 300))
    // Public shelf life discounts upside over the weekly cadence, never softens a loss.
    contribution += gross > 0 ? gross * Math.min(1, sku.expiryDays / 7) : gross
  }
  // Starter wages match createInitialState; regional rates apply only to new hires.
  const wages = content.roles.reduce((sum, role) => sum + content.startingWorkforce[role.role] * role.baseWeeklyWageVnd, 0)
  return contribution - wages - region.weeklyRentVnd
}

export function pickV3Setup(state: MatchState, companyId: string, content: Content, rng: Rng, taken?: ReadonlyMap<string, number>) {
  // The allocator supplies approved aggregate occupancy; no other company's unlocked setup is inspected.
  const candidates = content.regions.filter(row => row.open).flatMap(region => content.categories.flatMap(category => {
    const contribution = publicSeatContribution(content, region.id, category.id)
    if (contribution === null) return []
    const crowd = taken?.get(`${region.id}|${category.id}`) ?? 0
    const share = state.publicSignals.filter(row => row.regionId === region.id && row.categoryId === category.id)
      .reduce((sum, row) => sum + (row.marketShareBps ?? 0), 0) / 10000
    return [{ regionId: region.id, categoryId: category.id, crowd, score: contribution / (1 + crowd + share) }]
  }))
  if (!candidates.length) throw new Error('No eligible NPC setup')
  const lonely = candidates.filter(row => row.crowd === 1)
  const open = candidates.filter(row => row.crowd < 2)
  const pool = lonely.length ? lonely : open.length ? open : candidates
  const best = Math.max(...pool.map(row => row.score))
  const ties = pool.filter(row => row.score === best)
  const chosen = ties[ties.length > 1 ? rng.nextInt(ties.length) : 0]!
  return { regionId: chosen.regionId, categoryId: chosen.categoryId }
}
