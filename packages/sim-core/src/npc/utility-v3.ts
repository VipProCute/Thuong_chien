import { CompanyHistoryRowSchema, MAX_COMMAND_QTY, mulDivFloor,
  type Command, type Company, type Content, type MatchConfig, type MatchState, type Rng } from '@tc/contracts'
import type { NpcModel } from './index.ts'
import { availableCash } from '../validate.ts'
import { techEffects } from '../tech/lifecycle.ts'
import { getResearchOwnerView } from '../tech/data.ts'
import { estimateDemand, type NpcProfile } from './utility-v1.ts'
import { npcParams, profilePolicy } from './utility-v2.ts'
import { newsBelief } from './news.ts'
import { pickV3Setup } from './utility-v3-setup.ts'
import { composeV3 } from './utility-v3-compose.ts'

export function visibleV3History(state: MatchState, company: Company, content: Content, config?: MatchConfig) {
  // shortcut: join entitled rounds to retained price observations; full 52-week fitting needs price history in the owner research seam.
  const history = state.companyHistory && Object.hasOwn(state.companyHistory, company.id) ? state.companyHistory[company.id]! : []
  let rounds = new Set([state.round - 1])
  const tech = state.techState?.companies.find(row => row.companyId === company.id)
  const research = state.researchState?.companies.find(row => row.companyId === company.id)
  if (tech && content.tech && research && state.researchState && content.research && config) {
    const ownResearch = { ...state.researchState, companies: [research] }
    const ctx = { seed: config.seed, durationWeeks: state.techState!.durationWeeks, content: content.tech,
      business: { company, content, channels: state.channelsState?.companies.find(row => row.companyId === company.id) },
      research: { state: ownResearch, content: content.research } }
    const dwh = techEffects(ctx, tech).activeProducts.find(row => row.familyId === 'dwh')
    if (dwh) {
      const view = getResearchOwnerView(ownResearch, company.id, dwh.stars, content.research)
      rounds = new Set([...rounds, ...view.history.filter(row => row.round < state.round).map(row => row.round)])
    }
  }
  return history.filter(row => row.round < state.round && rounds.has(row.round)).map(row => CompanyHistoryRowSchema.parse(row))
}

function forecastFreshStock(supply: { qty: number; arrivalDay: number; expiryDay: number }[], daily: number, startDay: number, days: number) {
  const lots = supply.map(row => ({ ...row })).sort((a, b) => a.expiryDay - b.expiryDay)
  const missing = [0]
  let stockout = Infinity, served = 0
  for (let offset = 0; offset < days; offset++) {
    const day = startDay + offset
    let needed = daily
    for (const lot of lots) {
      if (lot.arrivalDay > day || lot.expiryDay < day) continue
      const sold = Math.min(needed, lot.qty)
      lot.qty -= sold; needed -= sold
    }
    if (needed > 0 && stockout === Infinity) stockout = offset + (daily - needed) / daily
    missing.push(missing[offset]! + needed)
    if (offset < 7) served += daily - needed
  }
  const waste = lots.filter(row => row.expiryDay < startDay + days).reduce((sum, row) => sum + row.qty, 0)
  return { missing, stockout, served, waste }
}

// V3-only operational preferences; frozen v1/v2 anchors and downstream policy params retain their meaning.
export function v3Profile(profile: NpcProfile, tuning?: Content['npcV3ProfileTuning']) {
  let params = npcParams(profile), policy = profilePolicy(profile)
  if (profile === 'BRAND_BUILDER') params = { ...params, cashPenaltyWeight: npcParams('COVERAGE_BUILDER').cashPenaltyWeight,
    safetyWeeks: npcParams('DIGITAL_OPTIMIZER').safetyWeeks, carryingWeight: npcParams('COVERAGE_BUILDER').carryingWeight }
  if (profile === 'LEAN_OPERATOR') {
    params = { ...params, carryingWeight: npcParams('COVERAGE_BUILDER').carryingWeight }
    policy = { ...policy, covers: [7, 10] }
  }
  const override = tuning?.[profile]
  if (override) {
    const { covers, ...weights } = override
    // Optional undefined fields are omissions, not replacements of working defaults.
    params = { ...params, ...Object.fromEntries(Object.entries(weights).filter(([, value]) => value !== undefined)) }
    if (covers) policy = { ...policy, covers }
  }
  return { params, policy }
}

function operationalCommands(state: MatchState, company: Company, profile: NpcProfile, content: Content, rng: Rng, config?: MatchConfig): Command[] {
  const { params, policy } = v3Profile(profile, content.npcV3ProfileTuning)
  const news = newsBelief(state, company, content, params, config)
  // A committed pivot must receive target stock before it can complete; old stock still sells through normally.
  const purchaseCategory = content.sector ? state.sectorState?.companies.find(row => row.companyId === company.id)
    ?.activeProject?.toCategoryId ?? company.categoryId : company.categoryId
  const skus = content.skus.filter(sku => sku.categoryId === purchaseCategory)
  if (!skus.length) return []
  const startDay = (state.round - 1) * 7 + 1
  const outlets = content.outlets.filter(row => company.partnerOutletIds.includes(row.id))
  const orders = state.gtOrders.filter(row => row.companyId === company.id && company.partnerOutletIds.includes(row.outletId))
  const lots = state.inventoryLots.filter(row => row.owner.kind === 'COMPANY' && row.owner.companyId === company.id)
  const pos = state.purchaseOrders.filter(row => row.companyId === company.id)
  const sales = state.recentSales.filter(row => row.supplierCompanyId === company.id && row.day >= startDay - 7 && row.day < startDay)
  const history = visibleV3History(state, company, content, config)
  const previous = history.find(row => row.round === state.round - 1)
  const items = skus.map(sku => {
    const skuLots = lots.filter(row => row.skuId === sku.id)
    const stock = skuLots.filter(row => row.expiryDay >= startDay).reduce((sum, row) => sum + row.qty, 0)
    const arrivals = pos.filter(row => row.skuId === sku.id)
    const offers = content.suppliers.flatMap(supplier => supplier.offers.filter(offer => offer.skuId === sku.id).map(offer => ({ supplier, offer })))
    const lead = Math.max(0, ...offers.map(row => row.offer.leadTimeDays))
    const supply = sku.expiryDays < lead + 7 + Math.max(...policy.covers) + news.extraCoverDays ? [
      ...skuLots.map(row => ({ qty: row.qty, arrivalDay: row.receivedDay, expiryDay: row.expiryDay })),
      ...arrivals.map(row => ({ qty: row.qty, arrivalDay: Math.max(startDay, row.etaDay), expiryDay: row.etaDay + sku.expiryDays })),
    ] : []
    const sold = sales.filter(row => row.skuId === sku.id).reduce((sum, row) => sum + row.qty, 0)
    const open = orders.filter(row => row.skuId === sku.id).reduce((sum, row) => sum + row.remainingQty, 0)
    const baseline = Math.max(sold + open, state.round === 1 ? stock : 0, outlets.length * 10)
    const sellingDays = new Set(sales.filter(row => row.skuId === sku.id && row.qty > 0).map(row => row.day)).size
    const freshBaseline = sold > 0 ? sold * 7 / (previous && previous.stockoutDays >= 3 ? Math.max(1, sellingDays) : 7)
      : Math.max(state.round === 1 ? stock : content.startingInventory.filter(row => row.skuId === sku.id).reduce((sum, row) => sum + row.qty, 0), outlets.length * 10)
    return { sku, stock, arrivals, offers, lead, supply, baseline, freshBaseline }
  })
  const baseline = items.reduce((sum, row) => sum + row.baseline, 0)
  const belief = estimateDemand(history, params.priorElasticity, baseline)
  const shelfStock = state.inventoryLots.filter(row => row.owner.kind === 'OUTLET' && row.supplierCompanyId === company.id
    && row.expiryDay >= startDay && skus.some(sku => sku.id === row.skuId)).reduce((sum, row) => sum + row.qty, 0)
  // Isoelastic clearing price uses only actually offered, unsold own shelves, not the warehouse safety buffer.
  const clearingPrice = previous && previous.stockoutDays < 3 && shelfStock > 0
    ? previous.priceIndexBps * (previous.packsSold / (previous.packsSold + shelfStock)) ** (1 / Math.abs(belief.elasticity)) : 11000
  const priceFloor = policy.prices.find(index => items.every(({ sku, offers, lead }) => {
    if (!offers.length || sku.expiryDays >= lead + 7 + Math.max(...policy.covers)) return true
    const landed = Math.min(...offers.map(row => row.offer.unitCostVnd)) + (content.logisticsPerPackVnd ?? 300)
    return Math.floor(mulDivFloor(sku.wholesalePriceVnd, index, 10000) / 100) * 100 > landed
  })) ?? policy.prices.at(-1)!
  const priceCap = Math.max(priceFloor, clearingPrice)
  const prices = policy.prices.filter(price => price >= priceFloor && price <= priceCap)
  const rent = content.regions.find(row => row.id === company.regionId)?.weeklyRentVnd ?? 0
  const cash = availableCash(state, company) - BigInt(rent)
    - pos.filter(row => row.etaDay > state.round * 7).reduce((sum, row) => sum + BigInt(row.qty) * BigInt(row.unitCostVnd), 0n)
  const capacityOf = (skuId: string) => content.skus.find(row => row.id === skuId)!.pack.capacityUnits
  const space = BigInt(company.warehouseCapacityUnits)
    - lots.reduce((sum, row) => sum + BigInt(row.qty) * BigInt(capacityOf(row.skuId)), 0n)
    - pos.reduce((sum, row) => sum + BigInt(row.qty) * BigInt(capacityOf(row.skuId)), 0n)
  const fixed = BigInt(rent) + company.workforce.reduce((sum, row) => sum + BigInt(row.headcount) * BigInt(row.weeklyWageVnd), 0n)
  const staffCapacity = (role: 'sales' | 'warehouse') => company.workforce.filter(row => row.role === role && row.effectiveDay <= startDay)
    .reduce((sum, row) => sum + row.headcount, 0) * content.roles.find(row => row.role === role)!.dailyCapacity
  const warehouseCapacity = staffCapacity('warehouse'), salesCapacity = staffCapacity('sales')
  const candidates = prices.flatMap(indexBps => policy.covers.map(baseCover => {
    const cover = baseCover + news.extraCoverDays
    let weekly = Math.min(MAX_COMMAND_QTY, belief.q0 * (indexBps / 10000) ** belief.elasticity * news.demandMultiplier)
    // Censored/zero weeks must not erase service demand; unconstrained low sales remain legitimate observations.
    if (previous && (previous.stockoutDays >= 3 || previous.packsSold === 0)) weekly = Math.max(weekly, baseline * news.demandMultiplier)
    let remaining = cash, room = space, contribution = 0, soldPacks = 0, carrying = 0
    const purchases: Command[] = []
    for (const item of items) {
      let daily = baseline ? weekly * item.baseline / baseline / 7 : 0
      const { sku, stock, arrivals, offers, supply } = item
      // Replay the public arrival schedule until a gap, rather than treating every pending PO as today's stock.
      const horizon = item.lead + 7 + cover
      const perishable = sku.expiryDays < horizon
      // A wholesale backlog is not fresh sell-out; extrapolate only observed selling days when supply was censored.
      if (perishable) daily = Math.min(MAX_COMMAND_QTY / 7, item.freshBaseline / 7
        * (indexBps / (previous?.priceIndexBps ?? 10000)) ** belief.elasticity * news.demandMultiplier)
      // Receipt resets life in the resolver; the lead deduction is a conservative PO sizing cap, not transit ageing.
      const fresh = perishable ? forecastFreshStock(supply, daily, startDay, horizon * 2) : undefined
      let projected = stock, stockout = fresh?.stockout ?? Infinity
      if (!perishable) for (let day = 0; day <= horizon; day++) {
        projected += arrivals.filter(row => Math.max(0, row.etaDay - startDay) === day).reduce((sum, row) => sum + row.qty, 0)
        if (projected < daily) { stockout = day + (daily ? projected / daily : 0); break }
        projected -= daily
      }
      const withinLife = perishable ? offers.filter(row => row.offer.leadTimeDays < sku.expiryDays) : []
      const feasible = (withinLife.length ? withinLife : offers).flatMap(({ supplier, offer }) => {
        const pending = arrivals.filter(row => row.etaDay <= startDay + offer.leadTimeDays + 7 + cover).reduce((sum, row) => sum + row.qty, 0)
        const targetDays = offer.leadTimeDays + 7 + cover
        let needed = Math.max(0, Math.ceil(daily * targetDays) - stock - pending)
        if (fresh) {
          const days = Math.min(targetDays, Math.max(1, sku.expiryDays - offer.leadTimeDays))
          needed = Math.ceil(fresh.missing[offer.leadTimeDays + days]! - fresh.missing[offer.leadTimeDays]!)
        } else {
          // A large late PO cannot cancel the bridge stock needed before it arrives.
          for (let day = offer.leadTimeDays; day <= targetDays; day++) {
            const arrived = arrivals.filter(row => row.etaDay < startDay + day).reduce((sum, row) => sum + row.qty, 0)
            needed = Math.max(needed, Math.ceil(daily * day) - stock - arrived)
          }
        }
        const affordable = offer.unitCostVnd && remaining > 0n ? remaining / BigInt(offer.unitCostVnd) : offer.unitCostVnd ? 0n : BigInt(MAX_COMMAND_QTY)
        const fits = room > 0n ? room / BigInt(sku.pack.capacityUnits) : 0n
        const safeQty = offer.unitCostVnd ? BigInt(Number.MAX_SAFE_INTEGER) / BigInt(offer.unitCostVnd) : BigInt(MAX_COMMAND_QTY)
        const capped = [BigInt(perishable ? needed : Math.ceil(needed / offer.moq) * offer.moq), affordable, fits, safeQty, BigInt(MAX_COMMAND_QTY)]
          .reduce((min, value) => value < min ? value : min)
        const qty = Number(capped / BigInt(offer.moq) * BigInt(offer.moq))
        if (qty < offer.moq) return []
        const waste = fresh ? Math.max(0, forecastFreshStock([...supply, { qty, arrivalDay: startDay + offer.leadTimeDays,
          expiryDay: startDay + offer.leadTimeDays + sku.expiryDays }], daily, startDay, horizon * 2).waste - fresh.waste) : 0
        const price = Math.floor(mulDivFloor(sku.wholesalePriceVnd, indexBps, 10000) / 100) * 100
        // Share utility must not justify selling below acquisition, freight and forecast expiry loss.
        if (perishable && (price - (content.logisticsPerPackVnd ?? 300)) * (qty - waste) <= offer.unitCostVnd * qty) return []
        return [{ supplier, offer, qty, waste }]
      })
      const timely = feasible.filter(row => row.offer.leadTimeDays <= stockout)
      const lifeRescue = perishable && offers.some(({ offer }) => (offer.leadTimeDays >= sku.expiryDays
        || offer.moq > Math.ceil(daily * Math.max(1, sku.expiryDays - offer.leadTimeDays)))
        && feasible.every(row => row.offer.unitCostVnd > offer.unitCostVnd))
      const chosen = (timely.length && !lifeRescue ? timely : feasible).sort((a, b) => timely.length && !lifeRescue
        ? a.offer.unitCostVnd - b.offer.unitCostVnd || a.offer.leadTimeDays - b.offer.leadTimeDays || (a.supplier.id < b.supplier.id ? -1 : a.supplier.id > b.supplier.id ? 1 : 0)
        : a.offer.leadTimeDays - b.offer.leadTimeDays || a.offer.unitCostVnd - b.offer.unitCostVnd || (a.supplier.id < b.supplier.id ? -1 : a.supplier.id > b.supplier.id ? 1 : 0))[0]
      if (chosen) {
        purchases.push({ type: 'PLACE_PO', supplierId: chosen.supplier.id, skuId: sku.id, qty: chosen.qty })
        remaining -= BigInt(chosen.qty) * BigInt(chosen.offer.unitCostVnd)
        room -= BigInt(chosen.qty) * BigInt(sku.pack.capacityUnits)
      }
      let available = stock, served = 0
      if (perishable) {
        served = forecastFreshStock(chosen ? [...supply, { qty: chosen.qty, arrivalDay: startDay + chosen.offer.leadTimeDays,
          expiryDay: startDay + chosen.offer.leadTimeDays + sku.expiryDays }] : supply, daily, startDay, 7).served
      } else for (let day = 0; day < 7; day++) {
        available += arrivals.filter(row => Math.max(0, row.etaDay - startDay) === day).reduce((sum, row) => sum + row.qty, 0)
          + (chosen?.offer.leadTimeDays === day ? chosen.qty : 0)
        const delivered = Math.min(daily, available)
        available -= delivered; served += delivered
      }
      const cost = chosen?.offer.unitCostVnd ?? (offers.length ? Math.min(...offers.map(row => row.offer.unitCostVnd)) : 0)
      const margin = Math.floor(mulDivFloor(sku.wholesalePriceVnd, indexBps, 10000) / 100) * 100 - cost - (content.logisticsPerPackVnd ?? 300)
      contribution += served * margin - (chosen?.waste ?? 0) * cost; soldPacks += served
      carrying += (stock + arrivals.reduce((sum, row) => sum + row.qty, 0) + (chosen?.qty ?? 0)) * cost * params.carryingWeight * Math.min(1, cover / sku.expiryDays)
    }
    const fraction = Math.min(1, warehouseCapacity * 7 / Math.max(1, soldPacks), salesCapacity / Math.max(1, outlets.length))
    // Contribution is volume-weighted; no stand-alone absolute pack-margin bonus (R13).
    const utility = (contribution + params.shareWeight * soldPacks) * fraction - carrying
      + params.lowPriceWeight * (11000 - indexBps) / 1500
      - params.cashPenaltyWeight * Number(BigInt(params.safetyWeeks) * fixed > remaining ? BigInt(params.safetyWeeks) * fixed - remaining : 0n)
    return { indexBps, purchases, utility }
  }))
  const best = Math.max(...candidates.map(row => row.utility))
  const weights = candidates.map(row => Math.exp((row.utility - best) / params.tau))
  let draw = rng.nextU32() / 0x1_0000_0000 * weights.reduce((sum, value) => sum + value, 0)
  let chosen = candidates.at(-1)!
  for (const [index, weight] of weights.entries()) { draw -= weight; if (draw < 0) { chosen = candidates[index]!; break } }
  const commands: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: chosen.indexBps }, ...chosen.purchases]
  for (const cluster of content.clusters.filter(row => row.regionId === company.regionId && outlets.some(outlet => outlet.clusterId === row.id))) {
    for (const { sku } of items) {
      const existing = company.policies.deliveryLimits.find(row => row.clusterId === cluster.id && row.skuId === sku.id)
      if (!existing) continue
      const requested = orders.filter(row => row.clusterId === cluster.id && row.skuId === sku.id).reduce((sum, row) => sum + row.remainingQty, 0)
      // shortcut: stored zero caps cannot be lifted without opening requests; needs an engine reset command.
      const maxPacksPerDay = Math.min(requested, MAX_COMMAND_QTY)
      if (maxPacksPerDay > existing.maxPacksPerDay) commands.push({ type: 'SET_GT_DELIVERY_LIMIT', clusterId: cluster.id, skuId: sku.id, maxPacksPerDay })
    }
  }
  return commands
}

export const utilityV3: NpcModel = {
  id: 'utility-v3',
  pickSetup: pickV3Setup,
  decide: (state, companyId, content, rng, config, profileOverride) => {
    const company = state.companies.find(row => row.id === companyId)
    const profile = profileOverride ?? company?.profile
    if (!company || !profile || profile === 'PLAYER' || !company.regionId || !company.categoryId || state.phase !== 'PREPARE') return []
    return composeV3(state, companyId, content, rng, operationalCommands(state, company, profile, content, rng, config), config, profileOverride)
  },
}
