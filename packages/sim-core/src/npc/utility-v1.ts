import { CommandSchema, MAX_COMMAND_QTY, mulDivFloor, type Command, type Company, type Content, type MatchConfig, type MatchState, type Rng } from '@tc/contracts'
import { availableCash } from '../validate.ts'
import { newsBelief } from './news.ts'
import { seatAvailable } from '../sector.ts'

// T261 Modal round 2: 300 iterations × 25 seeds, energy 0.0001; pre-T114/T115 logit-v2, current-engine strength to re-measure.
export const NPC_PARAMS = {
  COST_LEADER: { priorElasticity: -1.5, shareWeight: 1300, marginWeight: 400, lowPriceWeight: 500_000, cashPenaltyWeight: 3, carryingWeight: 0, tau: 800_000, safetyWeeks: 5, paybackWeeks: 5,
    setupOutletWeight: 300, setupMarginWeight: 400, setupCreditWeight: 0.02, setupRentWeight: 0.4, setupNoise: 3_000_000, newsTrust: 0.35, warningCoverDays: 1 },
  COVERAGE_BUILDER: { priorElasticity: -2, shareWeight: 200, marginWeight: 200, lowPriceWeight: 500_000, cashPenaltyWeight: 3, carryingWeight: 0, tau: 1_100_000, safetyWeeks: 4, paybackWeeks: 8,
    setupOutletWeight: 300, setupMarginWeight: 200, setupCreditWeight: 0.01, setupRentWeight: 0.7, setupNoise: 1_000_000, newsTrust: 0.2, warningCoverDays: 2 },
  DIGITAL_OPTIMIZER: { priorElasticity: -1, shareWeight: 0, marginWeight: 300, lowPriceWeight: 1_000_000, cashPenaltyWeight: 5, carryingWeight: 0.05, tau: 250_000, safetyWeeks: 3, paybackWeeks: 5,
    setupOutletWeight: 300, setupMarginWeight: 1100, setupCreditWeight: 0.01, setupRentWeight: 0.7, setupNoise: 2_000_000, newsTrust: 0.15, warningCoverDays: 0 },
} as const
export type NpcProfile = Exclude<Company['profile'], 'PLAYER'>
export type NpcParameters = { [K in keyof typeof NPC_PARAMS.COST_LEADER]: number }
export type UtilityPolicy = { prices: readonly number[]; covers: readonly number[] }

// Frozen aliases for old rules-v1/utility-v1 saves, including saves made after T206.
export function legacyNpcParams(profile: NpcProfile): NpcParameters {
  switch (profile) {
    case 'LEAN_OPERATOR': return NPC_PARAMS.COST_LEADER
    case 'SERVICE_CHAMPION': case 'BALANCED': return NPC_PARAMS.COVERAGE_BUILDER
    case 'BRAND_BUILDER': return NPC_PARAMS.DIGITAL_OPTIMIZER
    default: return NPC_PARAMS[profile]
  }
}

type History = { priceIndexBps: number; packsSold: number; stockoutDays: number }[]
export function estimateDemand(history: History, priorElasticity: number, fallbackWeekly: number): { elasticity: number; q0: number } {
  const rows = history.filter(row => row.stockoutDays < 3 && row.packsSold > 0)
  if (!rows.length) return { elasticity: priorElasticity, q0: fallbackWeekly }
  const xs = rows.map(row => Math.log(row.priceIndexBps / 10000))
  const ys = rows.map(row => Math.log(row.packsSold))
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
  const x = mean(xs), y = mean(ys)
  const variance = xs.reduce((sum, value) => sum + (value - x) ** 2, 0)
  const fitted = new Set(rows.map(row => row.priceIndexBps)).size >= 3 && variance > 0
    ? xs.reduce((sum, value, i) => sum + (value - x) * (ys[i]! - y), 0) / variance : priorElasticity
  const elasticity = Math.max(-8, Math.min(-0.1, fitted))
  return { elasticity, q0: Math.min(MAX_COMMAND_QTY, Math.exp(y - elasticity * x)) }
}

export function pickUtilitySetup(state: MatchState, companyId: string, content: Content, rng: Rng, taken?: ReadonlyMap<string, number>,
  paramsFor: (profile: NpcProfile) => NpcParameters = legacyNpcParams) {
  const profile = state.companies.find(company => company.id === companyId)?.profile ?? 'COST_LEADER'
  const params = paramsFor(profile === 'PLAYER' ? 'COST_LEADER' : profile)
  const storageGate = content.sectorSetup || content.outlets.some(outlet => outlet.storageCapabilities !== undefined)
  // Filter after scoring to retain the RNG draws and scores of every still-offered seat.
  const candidates = content.regions.filter(region => region.open).flatMap(region => content.categories.map(category => {
    const clusters = new Set(content.clusters.filter(cluster => cluster.regionId === region.id).map(cluster => cluster.id))
    const outlets = content.outlets.filter(outlet => clusters.has(outlet.clusterId) && outlet.storage === category.storage)
    const skus = content.skus.filter(sku => sku.categoryId === category.id)
    const margins = skus.flatMap(sku => content.suppliers.flatMap(supplier => supplier.offers.filter(offer => offer.skuId === sku.id)
      .map(offer => sku.wholesalePriceVnd - offer.unitCostVnd - (content.logisticsPerPackVnd ?? 300))))
    const margin = margins.length ? Math.max(...margins) : 0
    const observedShare = state.publicSignals.filter(signal => signal.regionId === region.id && signal.categoryId === category.id)
      .reduce((sum, signal) => sum + (signal.marketShareBps ?? 0), 0) / 10000
    const crowd = taken?.get(`${region.id}|${category.id}`) ?? 0
    const credit = outlets.reduce((sum, outlet) => sum + outlet.creditLimitVnd, 0)
    const score = outlets.length * (Math.max(0, margin) + params.shareWeight) * params.setupOutletWeight / (1 + observedShare + crowd)
      + params.setupMarginWeight * margin + params.setupCreditWeight * credit - params.setupRentWeight * region.weeklyRentVnd
      + (params.setupNoise > 0 ? (rng.nextU32() / 0x1_0000_0000 - 0.5) * params.setupNoise : 0)
    return { regionId: region.id, categoryId: category.id, score }
  })).filter(candidate => !storageGate
    || seatAvailable(content, candidate.regionId, candidate.categoryId))
  if (!candidates.length) throw new Error('No open NPC setup')
  // User rule 2026-11-30: a company alone in its seat gets a rival first; then seats below two companies; the crowd term ranks within the pool.
  const count = (candidate: { regionId: string; categoryId: string }) => taken?.get(`${candidate.regionId}|${candidate.categoryId}`) ?? 0
  const lonely = candidates.filter(candidate => count(candidate) === 1)
  const open = candidates.filter(candidate => count(candidate) < 2)
  const pool = lonely.length ? lonely : open.length ? open : candidates
  const best = Math.max(...pool.map(candidate => candidate.score))
  const ties = pool.filter(candidate => candidate.score === best)
  const chosen = ties[ties.length > 1 ? rng.nextInt(ties.length) : 0]!
  return { regionId: chosen.regionId, categoryId: chosen.categoryId }
}

export function decideUtilityCommands(state: MatchState, companyId: string, content: Content, rng: Rng, config?: MatchConfig,
  profileOverride?: NpcProfile, paramsFor: (profile: NpcProfile) => NpcParameters = legacyNpcParams,
  policyFor?: (profile: NpcProfile) => UtilityPolicy): Command[] {
  const company = state.companies.find(company => company.id === companyId)
  const profile = profileOverride ?? company?.profile
  if (!company || !profile || profile === 'PLAYER' || !company.regionId || !company.categoryId) return []
  const params = paramsFor(profile)
  const policy = policyFor?.(profile) ?? { prices: [9500, 9750, 10000, 10250, 10500, 10750, 11000], covers: [7, 10, 14, 21] }
  const news = newsBelief(state, company, content, params, config)
  const skus = content.skus.filter(sku => sku.categoryId === company.categoryId)
  if (!skus.length) return []
  const outlets = content.outlets.filter(outlet => company.partnerOutletIds.includes(outlet.id))
  const clusters = content.clusters.filter(cluster => cluster.regionId === company.regionId && outlets.some(outlet => outlet.clusterId === cluster.id))
  const orders = state.gtOrders.filter(order => order.companyId === companyId && outlets.some(outlet => outlet.id === order.outletId && outlet.clusterId === order.clusterId))
  const lots = state.inventoryLots.filter(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === companyId)
  const pos = state.purchaseOrders.filter(po => po.companyId === companyId)
  const sales = state.recentSales.filter(sale => sale.supplierCompanyId === companyId)
  const capacityOf = (skuId: string) => content.skus.find(sku => sku.id === skuId)!.pack.capacityUnits
  const space = BigInt(company.warehouseCapacityUnits)
    - lots.reduce((sum, lot) => sum + BigInt(lot.qty) * BigInt(capacityOf(lot.skuId)), 0n)
    - pos.reduce((sum, po) => sum + BigInt(po.qty) * BigInt(capacityOf(po.skuId)), 0n)
  const rent = content.regions.find(region => region.id === company.regionId)?.weeklyRentVnd ?? 0
  const fixed = company.workforce.reduce((sum, group) => sum + BigInt(group.headcount) * BigInt(group.weeklyWageVnd), BigInt(rent))
  const cash = availableCash(state, company) - BigInt(rent)
    - pos.filter(po => po.etaDay > state.round * 7).reduce((sum, po) => sum + BigInt(po.qty) * BigInt(po.unitCostVnd), 0n)
  const staff = (role: 'sales' | 'warehouse') => company.workforce.filter(group => group.role === role).reduce((sum, group) => sum + group.headcount, 0)
  const warehouseCapacity = staff('warehouse') * content.roles.find(role => role.role === 'warehouse')!.dailyCapacity
  const salesCapacity = staff('sales') * content.roles.find(role => role.role === 'sales')!.dailyCapacity
  const items = skus.map(sku => {
    const stock = lots.filter(lot => lot.skuId === sku.id).reduce((sum, lot) => sum + lot.qty, 0)
    const pending = pos.filter(po => po.skuId === sku.id).reduce((sum, po) => sum + po.qty, 0)
    const sold = sales.filter(sale => sale.skuId === sku.id).reduce((sum, sale) => sum + sale.qty, 0)
    const open = orders.filter(order => order.skuId === sku.id).reduce((sum, order) => sum + order.remainingQty, 0)
    const baseline = Math.max(sold + open, state.round === 1 ? stock : 0, outlets.length * 10)
    const supplier = content.suppliers.find(supplier => supplier.offers.some(offer => offer.skuId === sku.id))
    const offer = supplier?.offers.find(offer => offer.skuId === sku.id)
    return { sku, stock, pending, baseline, supplier, offer }
  })
  const totalBaseline = items.reduce((sum, item) => sum + item.baseline, 0)
  const history = state.companyHistory && Object.hasOwn(state.companyHistory, companyId) ? state.companyHistory[companyId]! : []
  // The Beta policy uses the free previous-week view, not an unearned DWH history window.
  const visibleHistory = policyFor ? history.filter(row => row.round === state.round - 1) : history
  const belief = estimateDemand(visibleHistory, params.priorElasticity, totalBaseline)
  const candidates = policy.prices.flatMap(indexBps => policy.covers.map(baseCover => {
    const cover = baseCover + news.extraCoverDays
    const weekly = Math.min(MAX_COMMAND_QTY, belief.q0 * (indexBps / 10000) ** belief.elasticity * news.demandMultiplier)
    let remaining = cash, room = space, utility = 0
    const purchases: Command[] = []
    let soldPacks = 0, weightedMargin = 0
    for (const item of items) {
      const { sku, stock, pending, supplier, offer } = item
      const q = totalBaseline ? weekly * item.baseline / totalBaseline : 0
      const cost = offer?.unitCostVnd ?? 0
      const needed = Math.max(0, Math.ceil(q * cover / 7) - stock - pending)
      let qty = 0
      if (needed && supplier && offer) {
        const affordable = cost ? (remaining > 0n ? remaining / BigInt(cost) : 0n) : BigInt(MAX_COMMAND_QTY)
        const fits = room > 0n ? room / BigInt(sku.pack.capacityUnits) : 0n
        qty = Number([BigInt(Math.ceil(needed / offer.moq) * offer.moq), affordable, fits, BigInt(MAX_COMMAND_QTY), cost ? BigInt(Number.MAX_SAFE_INTEGER) / BigInt(cost) : BigInt(MAX_COMMAND_QTY)]
          .reduce((min, value) => value < min ? value : min))
        if (qty >= offer.moq && qty > 0) {
          purchases.push({ type: 'PLACE_PO', supplierId: supplier.id, skuId: sku.id, qty })
          remaining -= BigInt(qty) * BigInt(cost)
          room -= BigInt(qty) * BigInt(sku.pack.capacityUnits)
        } else qty = 0
      }
      const supplied = Math.min(q, stock + pending + qty)
      const margin = Math.floor(mulDivFloor(sku.wholesalePriceVnd, indexBps, 10000) / 100) * 100 - cost - (content.logisticsPerPackVnd ?? 300)
      soldPacks += supplied
      weightedMargin += supplied * margin
      utility -= (stock + pending + qty) * cost * params.carryingWeight * Math.min(1, cover / sku.expiryDays)
    }
    const servedFraction = Math.min(1, warehouseCapacity * 7 / Math.max(1, soldPacks), salesCapacity / Math.max(1, outlets.length))
    utility += weightedMargin * servedFraction + params.shareWeight * soldPacks * servedFraction
      + params.marginWeight * weightedMargin / Math.max(1, soldPacks) + params.lowPriceWeight * (11000 - indexBps) / 1500
      - params.cashPenaltyWeight * Number(BigInt(params.safetyWeeks) * fixed > remaining ? BigInt(params.safetyWeeks) * fixed - remaining : 0n)
    return { indexBps, purchases, utility, remaining, weekly, margin: weightedMargin / Math.max(1, soldPacks) }
  }))
  const best = Math.max(...candidates.map(candidate => candidate.utility))
  const weights = candidates.map(candidate => Math.exp((candidate.utility - best) / params.tau))
  let draw = rng.nextU32() / 0x1_0000_0000 * weights.reduce((sum, weight) => sum + weight, 0)
  let chosen = candidates.at(-1)!
  for (const [index, weight] of weights.entries()) { draw -= weight; if (draw < 0) { chosen = candidates[index]!; break } }
  const commands: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: chosen.indexBps }]
  for (const cluster of clusters) for (const sku of skus) {
    const requested = orders.filter(order => order.clusterId === cluster.id && order.skuId === sku.id).reduce((sum, order) => sum + BigInt(order.remainingQty), 0n)
    commands.push({ type: 'SET_GT_DELIVERY_LIMIT', clusterId: cluster.id, skuId: sku.id,
      maxPacksPerDay: Number([requested, BigInt(warehouseCapacity), BigInt(MAX_COMMAND_QTY)].reduce((min, value) => value < min ? value : min)) })
  }
  commands.push(...chosen.purchases)
  let hiringCash = chosen.remaining
  const wageReserve = BigInt(params.safetyWeeks) * fixed
  const warehouseWeekly = warehouseCapacity * 7
  const salesWeekly = chosen.weekly * Math.min(1, salesCapacity / Math.max(1, outlets.length))
  for (const role of ['warehouse', 'sales'] as const) {
    const info = content.roles.find(info => info.role === role)!
    const before = Math.min(chosen.weekly, warehouseWeekly, salesWeekly)
    const after = role === 'warehouse'
      ? Math.min(chosen.weekly, warehouseWeekly + info.dailyCapacity * 7, salesWeekly)
      : Math.min(chosen.weekly, warehouseWeekly, chosen.weekly * Math.min(1, (salesCapacity + info.dailyCapacity) / Math.max(1, outlets.length)))
    const addedContribution = Math.max(0, after - before) * Math.max(0, chosen.margin)
    const wage = BigInt(info.baseWeeklyWageVnd)
    // Reserve the whole payback window and require the recurring contribution to cover its wages.
    if (staff(role) < 10_000 && addedContribution >= info.baseWeeklyWageVnd
      && hiringCash >= wageReserve + wage * BigInt(params.paybackWeeks)) {
      commands.push({ type: 'HIRE', role, count: 1 })
      hiringCash -= wage * BigInt(params.paybackWeeks)
    }
  }
  return commands.map(command => CommandSchema.parse(command))
}

export const utilityV1 = { id: 'utility-v1', pickSetup: pickUtilitySetup, decide: decideUtilityCommands }
