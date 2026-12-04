import { mulDivFloor, type Sku } from '@tc/contracts'
import { allocate, compare, integerPriceWeights, priceWeights, safe, shelvesSnapshot, valueVnd, WEIGHT_SCALE } from './allocation.ts'
import type { MarketCarry, SellOutDay, ShelfSale, UnmetDemand } from './types.ts'
import { applyCampaignDemand } from './campaigns.ts'

const DAYS_PER_WEEK = 7 // GDD §4.3
const BPS = 10_000 // GDD §4.2: β is supplied in fixed-point basis points.
// Legacy replay defaults only; new content supplies market.categories[].legacyStockoutSplitBps (GDD §4.13).
const LEGACY_STOCKOUT_SPLITS: Record<string, number[]> = {
  C01: [5500, 3000, 500, 1000], C07: [4500, 3100, 1500, 900], C06: [4000, 3000, 1000, 2000], C16: [4000, 3500, 2000, 500],
}
const DEFAULT_STOCKOUT_SPLIT = LEGACY_STOCKOUT_SPLITS.C07

type Demand = {
  sku: Sku; qty: number; origin: number | undefined; retry: boolean
  cohortId: string; clusterId: string; beta: number; wallet: { remaining: number }
}

export const makeSellOutDay = (options: { anchored?: boolean; noBuy?: boolean }): SellOutDay => input => {
  const { day, content, shelves, carry, rng, modifiers, priceMath } = applyCampaignDemand(input)
  safe(day)
  if (day === 0) throw new RangeError('Market day must be positive')
  for (const amount of Object.values(carry)) safe(amount)
  for (const modifier of modifiers?.values() ?? []) {
    safe(modifier.demandBps)
    safe(modifier.budgetBps)
    safe(modifier.sensitivityBps)
  }
  const stock = shelvesSnapshot(content, shelves)
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const outlets = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
  const categories = [...content.categories].sort((a, b) => compare(a.id, b.id))
  const categorySkus = new Map<string, Sku[]>()
  for (const sku of [...content.skus].sort((a, b) => compare(a.id, b.id))) {
    const rows = categorySkus.get(sku.categoryId) ?? []
    rows.push(sku)
    categorySkus.set(sku.categoryId, rows)
  }
  const marketCategories = new Map(content.market?.categories.map(row => [row.categoryId, row]))
  const shelfGroups = new Map<string, Map<string, { indices: number[]; bySku: Map<string, number[]> }>>()
  for (let i = 0; i < stock.length; i++) {
    const clusterId = outlets.get(stock[i].outletId)!.clusterId
    const categoryId = skus.get(stock[i].skuId)!.categoryId
    const cluster = shelfGroups.get(clusterId) ?? new Map<string, { indices: number[]; bySku: Map<string, number[]> }>()
    const group = cluster.get(categoryId) ?? { indices: [], bySku: new Map<string, number[]>() }
    group.indices.push(i)
    const indices = group.bySku.get(stock[i].skuId) ?? []
    indices.push(i)
    group.bySku.set(stock[i].skuId, indices)
    cluster.set(categoryId, group)
    shelfGroups.set(clusterId, cluster)
  }
  const nextCarry: MarketCarry = {}
  const sales = new Map<string, ShelfSale>()
  const unmet = new Map<string, UnmetDemand>()
  const demands: Demand[] = []
  const wallets: { key: string; remaining: number }[] = []
  const week = Math.floor((day - 1) / DAYS_PER_WEEK)

  const weightCache = new Map<number, Map<string, number[]>>()
  const weightsFor = (indices: number[], beta: number) => {
    const key = indices.join(',')
    const byIndices = weightCache.get(beta) ?? new Map<string, number[]>()
    let weights = byIndices.get(key)
    if (!weights) {
      weights = (priceMath === 'integer' ? integerPriceWeights : priceWeights)(indices.map(i => stock[i].shelfPriceVnd),
        indices.map(i => skus.get(stock[i].skuId)!.shelfPriceVnd), beta, options.anchored)
      byIndices.set(key, weights)
      weightCache.set(beta, byIndices)
    }
    return weights
  }
  const miss = (demand: Demand, qty: number, branch: UnmetDemand['branch']) => {
    if (!qty) return
    const key = `${demand.clusterId}:${demand.sku.id}:${branch}`
    const previous = unmet.get(key)
    unmet.set(key, { clusterId: demand.clusterId, skuId: demand.sku.id, qty: safe((previous?.qty ?? 0) + qty), branch })
    if (branch === 'DEFERRED') {
      const deferredKey = `deferred:${day + 1}:${demand.cohortId}:${demand.sku.id}`
      nextCarry[deferredKey] = safe((nextCarry[deferredKey] ?? 0) + qty)
    }
  }
  const buy = (index: number, qty: number, wallet: Demand['wallet']) => {
    if (!qty) return
    const shelf = stock[index]
    const value = valueVnd(qty, shelf.shelfPriceVnd)
    wallet.remaining -= value
    shelf.qty -= qty
    const key = `${shelf.outletId}:${shelf.skuId}:${shelf.supplierCompanyId}`
    const previous = sales.get(key)
    sales.set(key, {
      outletId: shelf.outletId, clusterId: outlets.get(shelf.outletId)!.clusterId,
      skuId: shelf.skuId, supplierCompanyId: shelf.supplierCompanyId,
      qty: safe((previous?.qty ?? 0) + qty), shelfValueVnd: safe((previous?.shelfValueVnd ?? 0) + value),
    })
  }

  for (const cohort of [...content.cohorts].sort((a, b) => compare(a.id, b.id))) {
    for (const category of categories) {
      const key = `${cohort.id}:${category.id}`
      const modifier = modifiers?.get(key)
      const remainderKey = `daily:${key}`
      const baseWeeklyUnits = valueVnd(cohort.count, cohort.weeklyDemandUnits[category.id])
      const weeklyUnits = modifier && modifier.demandBps !== BPS ? mulDivFloor(baseWeeklyUnits, modifier.demandBps, BPS) : baseWeeklyUnits
      const numerator = safe(weeklyUnits + (carry[remainderKey] ?? 0))
      const units = Math.floor(numerator / DAYS_PER_WEEK)
      nextCarry[remainderKey] = numerator % DAYS_PER_WEEK
      const walletKey = `wallet:${week}:${key}`
      const wallet = { key: walletKey, remaining: carry[walletKey] ?? (modifier && modifier.budgetBps !== BPS
        ? mulDivFloor(valueVnd(cohort.count, cohort.weeklyEnvelopeVnd[category.id]), modifier.budgetBps, BPS)
        : valueVnd(cohort.count, cohort.weeklyEnvelopeVnd[category.id])) }
      wallets.push(wallet)
      const betaBps = cohort.priceSensitivityByCategoryBps?.[category.id] ?? cohort.priceSensitivityBps
      const effectiveBetaBps = modifier && modifier.sensitivityBps !== BPS ? mulDivFloor(betaBps, modifier.sensitivityBps, BPS) : betaBps
      const beta = priceMath === 'integer' ? effectiveBetaBps : effectiveBetaBps / BPS
      const group = shelfGroups.get(cohort.clusterId)?.get(category.id)
      const indices = group?.indices ?? []
      const choicesInCategory = categorySkus.get(category.id) ?? []
      if (!choicesInCategory.length) {
        if (units) throw new RangeError('Demand category has no SKU')
        continue
      }
      const choices = choicesInCategory.filter(sku => group?.bySku.has(sku.id)
        || (carry[`units:${cohort.id}:${sku.id}`] ?? 0) > 0 || (carry[`deferred:${day}:${cohort.id}:${sku.id}`] ?? 0) > 0)
      if (!choices.length) choices.push(choicesInCategory[0])
      const weights = weightsFor(indices, beta)
      const weightsBySku = new Map<string, number>()
      for (let n = 0; n < indices.length; n++) {
        const skuId = stock[indices[n]].skuId
        weightsBySku.set(skuId, safe((weightsBySku.get(skuId) ?? 0) + weights[n]))
      }
      const skuWeights = choices.map(sku => weightsBySku.get(sku.id) ?? 0)
      if (!skuWeights.some(Boolean)) skuWeights.fill(1)
      const noBuyWeightBps = options.noBuy ? marketCategories.get(category.id)?.noBuyWeightBps ?? 0 : 0
      if (indices.length && noBuyWeightBps) skuWeights.push(mulDivFloor(noBuyWeightBps, valueVnd(indices.length, WEIGHT_SCALE), BPS))
      const allocation = allocate(units, skuWeights, rng)
      for (let n = 0; n < choices.length; n++) {
        const sku = choices[n]
        const unitsKey = `units:${cohort.id}:${sku.id}`
        const availableUnits = safe(allocation[n] + (carry[unitsKey] ?? 0))
        const packs = Math.floor(availableUnits / sku.pack.standardUnits)
        nextCarry[unitsKey] = availableUnits % sku.pack.standardUnits
        const skuIndices = group?.bySku.get(sku.id) ?? []
        const skuPrices = weightsFor(skuIndices, beta)
        for (const [qty, retry] of [[packs, false], [carry[`deferred:${day}:${cohort.id}:${sku.id}`] ?? 0, true]] as const) {
          if (!qty) continue
          const shares = allocate(qty, skuPrices, rng)
          const base = { sku, retry, cohortId: cohort.id, clusterId: cohort.clusterId, beta, wallet }
          if (!skuIndices.length) demands.push({ ...base, qty, origin: undefined })
          for (let i = 0; i < skuIndices.length; i++) if (shares[i]) demands.push({ ...base, qty: shares[i], origin: skuIndices[i] })
        }
      }
    }
  }

  const shortages: Demand[] = []
  for (const demand of demands) {
    if (demand.origin === undefined) {
      shortages.push(demand)
      continue
    }
    const shelf = stock[demand.origin]
    const affordable = shelf.shelfPriceVnd === 0 ? demand.qty : Math.min(demand.qty, Math.floor(demand.wallet.remaining / shelf.shelfPriceVnd))
    const sold = Math.min(affordable, shelf.qty)
    buy(demand.origin, sold, demand.wallet)
    miss(demand, demand.qty - affordable, 'LOST')
    if (sold < affordable) shortages.push({ ...demand, qty: affordable - sold })
  }

  for (const demand of shortages) {
    const split = marketCategories.get(demand.sku.categoryId)?.legacyStockoutSplitBps
      ?? LEGACY_STOCKOUT_SPLITS[demand.sku.categoryId] ?? DEFAULT_STOCKOUT_SPLIT
    const branches = allocate(demand.qty, split, rng)
    const origin = demand.origin === undefined ? undefined : stock[demand.origin]
    for (const branch of [0, 1]) {
      const candidates = shelfGroups.get(demand.clusterId)?.get(demand.sku.categoryId)?.indices ?? []
      const indices = candidates.filter(i => stock[i].qty > 0
        && (branch === 0 ? origin !== undefined && stock[i].outletId === origin.outletId && i !== demand.origin
          : origin === undefined || stock[i].outletId !== origin.outletId))
      const shares = allocate(branches[branch], weightsFor(indices, demand.beta), rng)
      let fulfilled = 0
      for (let n = 0; n < indices.length; n++) {
        const index = indices[n]
        const shelf = stock[index]
        const targetUnits = skus.get(shelf.skuId)!.pack.standardUnits
        let a = demand.sku.pack.standardUnits
        let b = targetUnits
        while (b) [a, b] = [b, a % b]
        const sourceGroup = targetUnits / a
        const targetGroup = demand.sku.pack.standardUnits / a
        const affordable = shelf.shelfPriceVnd === 0 ? shelf.qty : Math.floor(demand.wallet.remaining / shelf.shelfPriceVnd)
        const groups = Math.min(Math.floor(shares[n] / sourceGroup), Math.floor(shelf.qty / targetGroup), Math.floor(affordable / targetGroup))
        const qty = groups * targetGroup
        buy(index, qty, demand.wallet)
        fulfilled = safe(fulfilled + groups * sourceGroup)
      }
      miss(demand, branches[branch] - fulfilled, 'LOST')
    }
    miss(demand, branches[2], demand.retry ? 'LOST' : 'DEFERRED')
    miss(demand, branches[3], 'LOST')
  }
  for (const wallet of wallets) nextCarry[wallet.key] = wallet.remaining
  return { sales: [...sales.entries()].sort(([a], [b]) => compare(a, b)).map(([, sale]) => sale),
    unmet: [...unmet.entries()].sort(([a], [b]) => compare(a, b)).map(([, item]) => item), carry: nextCarry }
}

export const sellOutDay = makeSellOutDay({})
