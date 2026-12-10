import { IdSchema, MarketMemorySchema, MoneyVndSchema, OnlineChannelKindSchema, type MarketMemory, type Rng, type Sku } from '@tc/contracts'
import { onlineReachBps } from '../../channels/online.ts'
import { allocate, compare, mulDivFloor, integerPriceWeights, integerUtilityWeight, priceWeights, safe, shelvesSnapshot, sum, valueVnd, WEIGHT_SCALE } from '../allocation.ts'
import type { MarketCarry, OnlineOffer, SellOutInput, SellOutResult, ShelfSale, ShelfStock, UnmetDemand } from '../types.ts'

const BPS = 10_000
const DAYS = 7
export type ChoiceNeed = { cohortId: string; categoryId: string; day: number; units: number; comparisonGroupId?: string }
export type ChoiceInput = SellOutInput & { memory?: MarketMemory; needs?: ChoiceNeed[] }
/** stock = shelves left after today's choices (aggregated snapshot), for extra pantry purchases. */
export type ChoiceResult = SellOutResult & { memory: MarketMemory; stock: ShelfStock[] }
type OnlineStock = { offer: OnlineOffer; remaining: number }
type Offer = { key: string; place: string; sku: Sku; indices: number[]; price: number; mix: number; weight: number; online?: OnlineStock; reach?: number }
type Need = { cohortId: string; categoryId: string; group: string; sku: Sku; units: number; retry: boolean; budget?: number }
const groupId = (sku: Sku) => sku.choice?.comparisonGroupId ?? sku.categoryId
const brandId = (sku: Sku) => sku.choice?.brandId ?? sku.id
// Content is immutable during a match, so per-SKU keys are memoised by object identity.
const variantKeys = new WeakMap<Sku, string>()
const variantKey = (sku: Sku) => variantKeys.get(sku) ?? variantKeys.set(sku, variantKeyOf(sku)).get(sku)!
const variantKeyOf = (sku: Sku) => JSON.stringify([groupId(sku), brandId(sku), sku.categoryId, sku.pack.standardUnits,
  sku.shelfPriceVnd, sku.choice?.qualityBps ?? 0, sku.choice?.mixWeight ?? 1,
  ...(sku.priceSensitivityBps === undefined ? [] : [sku.priceSensitivityBps])])
export const key = (...parts: (string | number)[]) => `v3:${JSON.stringify(parts)}`
const emptyMemory = (): MarketMemory => ({ pantry: [], futureDemandDebits: [], deferredNeeds: [], loyalty: [] })

/** Generate today's post-modifier demand once; pantry may reduce needs without losing division remainders. */
export function choiceNeeds(input: SellOutInput): { needs: ChoiceNeed[]; carry: MarketCarry } {
  const needs: ChoiceNeed[] = [], carry: MarketCarry = {}
  const categories = [...input.content.categories].sort((a, b) => compare(a.id, b.id))
  const groupsByCategory = new Map(categories.map(category => [category.id,
    [...new Set(input.content.skus.filter(sku => sku.categoryId === category.id).map(groupId))].sort(compare)]))
  for (const cohort of [...input.content.cohorts].sort((a, b) => compare(a.id, b.id))) {
    for (const category of categories) {
      if (cohort.weeklyDemandByGroupMilliUnits) {
        const groups = groupsByCategory.get(category.id)!
        for (const group of groups) {
          const id = key('daily-milli', cohort.id, category.id, group)
          // Carry both milli-unit and daily division fractions, including modifier fractions.
          const divisor = BigInt(BPS * DAYS * 1000)
          const numerator = BigInt(safe(cohort.weeklyDemandByGroupMilliUnits[group]))
            * BigInt(safe(input.modifiers?.get(`${cohort.id}:${category.id}`)?.demandBps ?? BPS))
            + BigInt(safe(input.carry[id] ?? 0))
          needs.push({ cohortId: cohort.id, categoryId: category.id, comparisonGroupId: group,
            day: input.day, units: safe(Number(numerator / divisor)) })
          if (numerator % divisor) carry[id] = Number(numerator % divisor)
        }
        continue
      }
      const id = key('daily', cohort.id, category.id)
      const weekly = mulDivFloor(valueVnd(cohort.count, cohort.weeklyDemandUnits[category.id]),
        input.modifiers?.get(`${cohort.id}:${category.id}`)?.demandBps ?? BPS, BPS)
      const numerator = safe(weekly + (input.carry[id] ?? 0))
      needs.push({ cohortId: cohort.id, categoryId: category.id, day: input.day, units: Math.floor(numerator / DAYS) })
      if (numerator % DAYS) carry[id] = numerator % DAYS
    }
  }
  return { needs, carry }
}

/** Choice only: the pantry owner adjusts demand before this call and records extra purchases separately. */
export function chooseDay(input: ChoiceInput): ChoiceResult {
  const { day, content, carry, rng, modifiers, priceMath } = input
  if (!safe(day)) throw new RangeError('Market day must be positive')
  for (const amount of Object.values(carry)) safe(amount)
  for (const row of modifiers?.values() ?? []) for (const value of Object.values(row)) safe(value)
  const stock = shelvesSnapshot(content, input.shelves)
  const openingQty = stock.map(row => row.qty)
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const onlineStock = new Map<string, OnlineStock>()
  for (const offer of input.online?.offers ?? []) {
    IdSchema.parse(offer.companyId)
    OnlineChannelKindSchema.parse(offer.kind)
    if (!skus.has(offer.skuId)) throw new RangeError('Unknown online market SKU')
    safe(offer.qty)
    MoneyVndSchema.parse(offer.priceVnd)
    const id = JSON.stringify([offer.companyId, offer.kind, offer.skuId])
    if (onlineStock.has(id)) throw new RangeError('Duplicate online market offer')
    onlineStock.set(id, { offer: { ...offer }, remaining: offer.qty })
  }
  let onlineSerial = 0
  const outlets = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
  const stockByCluster = new Map<string, number[]>()
  stock.forEach((shelf, i) => {
    const clusterId = outlets.get(shelf.outletId)!.clusterId
    const indices = stockByCluster.get(clusterId)
    if (indices) indices.push(i)
    else stockByCluster.set(clusterId, [i])
  })
  const clusters = new Map(content.clusters.map(cluster => [cluster.id, cluster]))
  const params = new Map(content.market?.categories.map(row => [row.categoryId, row]))
  const regions = new Map(content.market?.regions?.map(row => [row.regionId, row]))
  const categories = [...content.categories].sort((a, b) => compare(a.id, b.id))
  const catalog = [...content.skus].sort((a, b) => compare(a.id, b.id))
  const catalogByCategory = new Map(categories.map(category => {
    const rows = catalog.filter(sku => sku.categoryId === category.id)
    return [category.id, { rows, groups: [...new Set(rows.map(groupId))].sort(compare) }] as const
  }))
  const daily = choiceNeeds(input)
  const nextCarry: MarketCarry = { ...daily.carry }
  const needs = input.needs ?? daily.needs
  const needKey = (row: ChoiceNeed) => row.comparisonGroupId === undefined
    ? key(row.cohortId, row.categoryId) : key(row.cohortId, row.categoryId, row.comparisonGroupId)
  const dailyKeys = new Set(daily.needs.map(needKey))
  const dailyUnits = new Map<string, number>()
  for (const row of needs) {
    const id = needKey(row)
    if (row.day !== day || dailyUnits.has(id) || !dailyKeys.has(id)) throw new RangeError('Invalid daily choice need')
    dailyUnits.set(id, safe(row.units))
  }
  const memory = MarketMemorySchema.parse(input.memory ?? emptyMemory())
  const cohortIds = new Set(content.cohorts.map(row => row.id))
  const categoryIds = new Set(content.categories.map(row => row.id))
  for (const row of memory.deferredNeeds) {
    if (!cohortIds.has(row.cohortId) || !catalogReference(row.categoryId, row.comparisonGroupId)) throw new RangeError('Unknown deferred choice reference')
  }
  for (const row of memory.loyalty) {
    if (!cohortIds.has(row.cohortId) || (row.kind === 'OUTLET' ? !outlets.has(row.outletId) : !content.skus.some(sku => brandId(sku) === row.brandId))) throw new RangeError('Unknown loyalty reference')
  }
  function catalogReference(category: string, group: string) {
    return categoryIds.has(category) && content.skus.some(sku => sku.categoryId === category && groupId(sku) === group)
  }
  const deferralIds = new Set(memory.deferredNeeds.map(row => row.id))
  let deferralSerial = 0
  const references = new Map<Sku, Sku>()
  const purchases = new Map<string, { offer: Offer; qty: number }>()
  const sales = new Map<string, ShelfSale>()
  const unmet = new Map<string, UnmetDemand>()
  const week = Math.floor((day - 1) / DAYS)
  const power = (weight: number, exponentBps: number) => priceMath === 'integer'
    ? integerPriceWeights([WEIGHT_SCALE], [weight], exponentBps, true)[0]
    : Math.max(1, Math.min(WEIGHT_SCALE * 1000, Math.round(WEIGHT_SCALE * (weight / WEIGHT_SCALE) ** (exponentBps / BPS))))
  const exp = (utilityBps: number) => priceMath === 'integer' ? integerUtilityWeight(utilityBps)
    : Math.max(1, Math.round(Math.exp(Math.min(utilityBps / BPS, Math.log(1000))) * WEIGHT_SCALE))
  const places = new Map<string, string>()
  const placeOf = (outletId: string) => {
    let place = places.get(outletId)
    if (place === undefined) {
      const outlet = outlets.get(outletId)!
      places.set(outletId, place = JSON.stringify([outlet.clusterId, outlet.position.x, outlet.position.y]))
    }
    return place
  }
  const note = (need: Need, units: number, branch: UnmetDemand['branch'], sku = need.sku) => {
    if (!units) return
    const cohort = content.cohorts.find(row => row.id === need.cohortId)!
    const id = key(cohort.clusterId, sku.id, branch)
    const previous = unmet.get(id)
    // The legacy report seam counts packs; never round sub-pack losses into extra packs.
    const qty = Math.floor(units / sku.pack.standardUnits)
    if (qty) unmet.set(id, { clusterId: cohort.clusterId, skuId: sku.id, branch, qty: safe((previous?.qty ?? 0) + qty) })
  }

  for (const cohort of [...content.cohorts].sort((a, b) => compare(a.id, b.id))) {
    const budgets = categories.map(category => {
      const base = valueVnd(cohort.count, cohort.weeklyEnvelopeVnd[category.id])
      return mulDivFloor(base, modifiers?.get(`${cohort.id}:${category.id}`)?.budgetBps ?? BPS, BPS)
    })
    const baseEnvelope = sum(categories.map(category => valueVnd(cohort.count, cohort.weeklyEnvelopeVnd[category.id])))
    const weeklyWallet = cohort.weeklyWalletVnd === undefined ? baseEnvelope : valueVnd(cohort.count, cohort.weeklyWalletVnd)
    const flexible = Math.max(0, weeklyWallet - baseEnvelope)
    const priority = categories.map(category => cohort.weeklyDemandByGroupMilliUnits
      ? sum([...new Set(catalogByCategory.get(category.id)!.rows.map(groupId))]
        .map(group => cohort.weeklyDemandByGroupMilliUnits![group]))
      : cohort.weeklyDemandUnits[category.id])
    const extra = flexible && priority.some(Boolean) ? allocate(flexible, priority, rng) : categories.map(() => 0)
    const proposed = budgets.map((budget, i) => safe(budget + extra[i]))
    const initial = sum(proposed) > weeklyWallet ? allocate(weeklyWallet, proposed, rng) : proposed
    let wallet = carry[key('wallet', week, cohort.id)] ?? weeklyWallet
    const envelopes = new Map(categories.map((category, i) => [category.id, carry[key('envelope', week, cohort.id, category.id)] ?? initial[i]]))
    if (wallet > weeklyWallet || sum([...envelopes.values()]) > wallet) throw new RangeError('Invalid carried household wallet')
    const generated: Need[] = []

    for (const category of categories) {
      const { rows, groups } = catalogByCategory.get(category.id)!
      const units = dailyUnits.get(key(cohort.id, category.id)) ?? 0
      // Groups represent distinct uses, not the number of sellers or cloned catalogue rows.
      const shares = cohort.weeklyDemandByGroupMilliUnits
        ? groups.map(group => dailyUnits.get(key(cohort.id, category.id, group)) ?? 0)
        : allocate(units, groups.map(() => 1), rng)
      groups.forEach((group, i) => {
        const representative = rows.find(sku => groupId(sku) === group)!
        const remainderKey = key('units', cohort.id, category.id, group)
        const available = safe(shares[i] + (carry[remainderKey] ?? 0))
        if (available) generated.push({ cohortId: cohort.id, categoryId: category.id, group, sku: representative, units: available, retry: false })
      })
    }

    const deferred = memory.deferredNeeds.filter(row => row.cohortId === cohort.id)
    for (const row of deferred) {
      if (row.createdDay >= day) continue
      if (row.expiryDay < day) continue
      const sku = catalog.find(sku => sku.categoryId === row.categoryId && groupId(sku) === row.comparisonGroupId)
      if (!sku) throw new RangeError('Unknown deferred choice reference')
      generated.unshift({ cohortId: cohort.id, categoryId: row.categoryId, group: row.comparisonGroupId, sku, units: row.units, retry: true, budget: row.budgetVnd })
    }
    memory.deferredNeeds = memory.deferredNeeds.filter(row => row.cohortId !== cohort.id || row.createdDay >= day)

    const cohortReach = onlineStock.size ? content.onlineReach?.filter(row => row.cohortId === cohort.id) ?? [] : []
    const reachByCategory = new Map<string, number>()
    const reachFor = (categoryId: string) => {
      if (!reachByCategory.has(categoryId)) reachByCategory.set(categoryId, onlineReachBps(cohortReach, cohort.id, categoryId, 'PLANNED'))
      return reachByCategory.get(categoryId)!
    }
    const offersFor = (need: Need, predicate: (place: string) => boolean, substitute: boolean): Offer[] => {
      const grouped = new Map<string, Offer>()
      for (const i of stockByCluster.get(cohort.clusterId) ?? []) {
        const shelf = stock[i], sku = skus.get(shelf.skuId)!, outlet = outlets.get(shelf.outletId)!
        if (!predicate(placeOf(outlet.id))) continue
        const same = groupId(sku) === need.group
        const edge = content.market?.substitutions?.find(row => row.fromGroupId === need.group && row.toGroupId === groupId(sku))
        if (!same && (!substitute || !edge)) continue
        if (!substitute && sku.categoryId !== need.categoryId) continue
        const place = placeOf(outlet.id), id = JSON.stringify([place, variantKey(sku), shelf.shelfPriceVnd])
        const previous = grouped.get(id)
        if (previous) previous.indices.push(i)
        else grouped.set(id, { key: id, place, sku, indices: [i], price: shelf.shelfPriceVnd, mix: sku.choice?.mixWeight ?? 1, weight: same ? BPS : edge!.weightBps })
      }
      for (const online of onlineStock.values()) {
        const quote = online.offer, sku = skus.get(quote.skuId)!
        const reach = reachFor(sku.categoryId)
        const place = JSON.stringify(['online', quote.companyId, quote.kind])
        if (!reach || !predicate(place)) continue
        const same = groupId(sku) === need.group
        const edge = content.market?.substitutions?.find(row => row.fromGroupId === need.group && row.toGroupId === groupId(sku))
        if (!same && (!substitute || !edge)) continue
        if (!substitute && sku.categoryId !== need.categoryId) continue
        const id = JSON.stringify([place, variantKey(sku), quote.priceVnd, sku.id])
        grouped.set(id, { key: id, place, sku, indices: [], price: quote.priceVnd, mix: sku.choice?.mixWeight ?? 1,
          weight: same ? BPS : edge!.weightBps, online, reach })
      }
      const result = [...grouped.values()].sort((a, b) => compare(a.key, b.key))
      const variants = new Map<string, Map<string, number>>()
      const priceCounts = new Map<string, number>()
      for (const offer of result) {
        const brand = key(offer.place, groupId(offer.sku), brandId(offer.sku))
        if (!variants.has(brand)) variants.set(brand, new Map())
        variants.get(brand)!.set(variantKey(offer.sku), offer.mix)
        const variant = key(offer.place, variantKey(offer.sku))
        priceCounts.set(variant, (priceCounts.get(variant) ?? 0) + 1)
      }
      const brandMixes = new Map([...variants].map(([brand, rows]) => [brand, sum([...rows.values()])]))
      for (const offer of result) {
        const sku = offer.sku
        const brandMix = brandMixes.get(key(offer.place, groupId(sku), brandId(sku)))!
        const prices = priceCounts.get(key(offer.place, variantKey(sku)))!
        let reference = references.get(sku)
        if (!reference) {
          reference = catalog.filter(row => groupId(row) === groupId(sku)).reduce((best, row) =>
            BigInt(row.shelfPriceVnd) * BigInt(best.pack.standardUnits)
              < BigInt(best.shelfPriceVnd) * BigInt(row.pack.standardUnits) ? row : best, sku)
          references.set(sku, reference)
        }
        const category = params.get(need.categoryId)
        const modifier = modifiers?.get(`${cohort.id}:${need.categoryId}`)
        const beta = mulDivFloor(sku.priceSensitivityBps ?? cohort.priceSensitivityByCategoryBps?.[need.categoryId] ?? cohort.priceSensitivityBps, modifier?.sensitivityBps ?? BPS, BPS)
        const price = valueVnd(offer.price, reference.pack.standardUnits)
        const ref = valueVnd(reference.shelfPriceVnd, sku.pack.standardUnits)
        const priceWeight = priceMath === 'integer' ? integerPriceWeights([price], [ref], beta, true)[0]
          : priceWeights([price], [ref], beta / BPS, true)[0]
        const affinity = memory.loyalty.find(row => row.kind === 'BRAND' && row.cohortId === cohort.id && row.brandId === brandId(sku))?.affinityBps ?? 0
        const utility = safe((sku.choice?.qualityBps ?? 0) + mulDivFloor(category?.brandWeightBps ?? 0, affinity, BPS))
        offer.weight = Math.max(1, mulDivFloor(mulDivFloor(mulDivFloor(priceWeight, exp(utility), WEIGHT_SCALE), offer.mix, brandMix), offer.weight, BPS * prices))
      }
      return result
    }

    const buy = (offer: Offer, units: number, need: Need): number => {
      const packUnits = offer.sku.pack.standardUnits
      const funds = Math.min(wallet, envelopes.get(need.categoryId)!, need.budget ?? Number.MAX_SAFE_INTEGER)
      if (cohort.maxTransactionVnd !== undefined && offer.price > cohort.maxTransactionVnd) return 0
      const qty = Math.min(Math.floor(units / packUnits), offer.price ? Math.floor(funds / offer.price) : Number.MAX_SAFE_INTEGER,
        offer.online ? offer.online.remaining : sum(offer.indices.map(i => stock[i].qty)))
      if (!qty) return 0
      const spent = valueVnd(qty, offer.price)
      if (offer.online) {
        const admitted = input.online!.admit({ offer: { ...offer.online.offer }, cohortId: cohort.id,
          demandOriginId: `online_${day}_${onlineSerial++}`, qty })
        if (!admitted) { offer.online.remaining = 0; return 0 }
        offer.online.remaining -= qty
      } else {
        // Attribute shelf sellers after all choices, so seller clones never perturb upstream remainder ties.
        const previous = purchases.get(offer.key)
        purchases.set(offer.key, { offer, qty: safe((previous?.qty ?? 0) + qty) })
        let remaining = qty
        for (const i of offer.indices) { const taken = Math.min(remaining, stock[i].qty); stock[i].qty -= taken; remaining -= taken }
      }

      wallet -= spent
      envelopes.set(need.categoryId, envelopes.get(need.categoryId)! - spent)
      if (need.budget !== undefined) need.budget -= spent
      return valueVnd(qty, packUnits)
    }

    const defer = (need: Need, units: number, sku: Sku) => {
      if (!units) return
      const rule = params.get(need.categoryId)?.substitution
      if (need.retry || !rule) { note(need, units, 'LOST', sku); return }
      const budget = Math.min(wallet, envelopes.get(need.categoryId)!)
      let id: string
      do { id = `choice_${day}_${deferralSerial++}` } while (deferralIds.has(id))
      deferralIds.add(id)
      memory.deferredNeeds.push({ id, cohortId: cohort.id, categoryId: need.categoryId,
        comparisonGroupId: need.group, units, budgetVnd: budget, createdDay: day, expiryDay: safe(day + rule.maxDeferralDays) })
      note(need, units, 'DEFERRED', sku)
    }

    const retry = (need: Need, units: number, place: string | undefined, sku = need.sku) => {
      if (!units) return
      const rule = params.get(need.categoryId)?.substitution
      const branches = rule ? allocate(units, [rule.sameOutletBps, rule.otherOutletBps, rule.deferBps, rule.abandonBps], rng) : [0, 0, 0, units]
      for (const branch of [0, 1]) {
        const alternatives = offersFor(need, candidate => branch === 0 ? candidate === place : candidate !== place, true)
          .filter(offer => (offer.online ? offer.online.remaining > 0 : offer.indices.some(i => stock[i].qty > 0))
            && offer.price <= (cohort.maxTransactionVnd ?? Number.MAX_SAFE_INTEGER))
        const shares = alternatives.length ? allocate(branches[branch], alternatives.map(offer => offer.online
          ? Math.max(1, mulDivFloor(offer.weight, offer.reach!, BPS)) : offer.weight), rng) : []
        let filled = 0
        alternatives.forEach((offer, i) => { filled = safe(filled + buy(offer, shares[i], need)) })
        note(need, branches[branch] - filled, 'LOST')
      }
      defer(need, branches[2], sku); note(need, branches[3], 'LOST', sku)
    }

    for (const need of generated) {
      const offers = offersFor(need, () => true, false)
      const places = [...new Set(offers.map(offer => offer.place))].sort(compare)
      const weights = places.map(place => {
        const rows = offers.filter(offer => offer.place === place)
        const region = regions.get(cohort.regionId)
        if (rows[0].online) return Math.max(1, mulDivFloor(power(sum(rows.map(row => row.weight)), region?.storeChoiceLambdaBps ?? BPS), rows[0].reach!, BPS))
        const outlet = outlets.get(stock[rows[0].indices[0]].outletId)!
        const position = clusters.get(cohort.clusterId)!.position
        const distance = position ? Math.abs(position.x - outlet.position.x) + Math.abs(position.y - outlet.position.y) : 0
        const penalty = mulDivFloor(region?.distancePenaltyBps ?? 0, distance, safe(content.map.width + content.map.height))
        const serviceAffinity = Math.max(0, ...memory.loyalty.filter(row => row.kind === 'OUTLET' && row.cohortId === cohort.id
          && placeOf(row.outletId) === place).map(row => row.affinityBps))
        const service = mulDivFloor(params.get(need.categoryId)?.serviceWeightBps ?? 0, serviceAffinity, BPS)
        return Math.max(1, mulDivFloor(power(sum(rows.map(row => row.weight)), region?.storeChoiceLambdaBps ?? BPS), exp(service - penalty), WEIGHT_SCALE))
      })
      if (!offers.length) { retry(need, need.units, undefined); continue }
      const noBuy = params.get(need.categoryId)?.noBuyWeightBps ?? 0
      // Outside attraction is per need, never multiplied by seller, SKU or co-located outlet counts.
      const shares = allocate(need.units, [...weights, ...(noBuy ? [mulDivFloor(WEIGHT_SCALE, noBuy, BPS)] : [])], rng)
      let packingRemainder = 0
      places.forEach((place, p) => {
        const rows = offers.filter(offer => offer.place === place)
        const choices = allocate(shares[p], rows.map(row => row.weight), rng)
        rows.forEach((offer, i) => {
          const packUnits = offer.sku.pack.standardUnits
          const wholeUnits = choices[i] - choices[i] % packUnits
          packingRemainder = safe(packingRemainder + choices[i] % packUnits)
          const fulfilled = buy(offer, wholeUnits, need)
          retry(need, wholeUnits - fulfilled, place)
        })
      })
      if (packingRemainder && !need.retry) {
        const id = key('units', cohort.id, need.categoryId, need.group)
        nextCarry[id] = safe((nextCarry[id] ?? 0) + packingRemainder)
      } else if (packingRemainder) note(need, packingRemainder, 'LOST')
    }
    nextCarry[key('wallet', week, cohort.id)] = wallet
    for (const [category, remaining] of envelopes) nextCarry[key('envelope', week, cohort.id, category)] = remaining
  }
  // Checkout reserves pooled stock; rebuild the residual from the final supplier attribution.
  stock.forEach((shelf, i) => { shelf.qty = openingQty[i] })
  for (const { offer, qty } of [...purchases].sort(([a], [b]) => compare(a, b)).map(([, row]) => row)) {
    const sellers = [...new Set(offer.indices.map(i => stock[i].supplierCompanyId))].sort(compare)
    const capacities = sellers.map(seller => sum(offer.indices.filter(i => stock[i].supplierCompanyId === seller).map(i => openingQty[i])))
    const sold = splitSellers(qty, capacities, rng)
    sellers.forEach((seller, n) => {
      let rest = sold[n]
      for (const i of offer.indices.filter(i => stock[i].supplierCompanyId === seller)) {
        const shelf = stock[i], taken = Math.min(rest, shelf.qty)
        if (!taken) continue
        rest -= taken
        shelf.qty -= taken
        const id = key(shelf.outletId, shelf.skuId, seller)
        const previous = sales.get(id)
        sales.set(id, { outletId: shelf.outletId, clusterId: outlets.get(shelf.outletId)!.clusterId, skuId: shelf.skuId, supplierCompanyId: seller,
          qty: safe((previous?.qty ?? 0) + taken), shelfValueVnd: safe((previous?.shelfValueVnd ?? 0) + valueVnd(taken, offer.price)) })
      }
    })
  }
  return { sales: [...sales].sort(([a], [b]) => compare(a, b)).map(([, row]) => row),
    unmet: [...unmet].sort(([a], [b]) => compare(a, b)).map(([, row]) => row), carry: nextCarry, memory, stock }
}

/** Identical sellers split whole packs equally (seeded odd remainder), capped by each seller's stock; qty must fit. */
export function splitSellers(qty: number, capacities: number[], rng: Rng): number[] {
  const sold = capacities.map(() => 0)
  let remaining = qty
  while (remaining) {
    const active = capacities.map((_, i) => i).filter(i => sold[i] < capacities[i])
    const shares = allocate(remaining, active.map(() => 1), rng)
    active.forEach((i, n) => { const taken = Math.min(shares[n], capacities[i] - sold[i]); sold[i] += taken; remaining -= taken })
  }
  return sold
}
