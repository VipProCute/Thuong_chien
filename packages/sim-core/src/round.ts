import { LedgerBalancesSchema, mulDivFloor } from '@tc/contracts'
import type { Company, Content, FinalRankedResult, InventoryLot, LedgerEntry, MatchState, ResolveWeek, ScoringWeek, WeeklyReport } from '@tc/contracts'
import { marketModels } from './market/index.ts'
import { allocateSharedCapacity } from './market/allocation.ts'
import type { MarketCarry, MarketModel, ShelfSale, ShelfStock } from './market/types.ts'
import { createRng, seedFor } from './rng/index.ts'
import { applyEntries, collect, costOfSale, entry, payLogistics, payRent, paySupplier, payWages, receiveGoods, saleOnCredit } from './ledger/index.ts'
import { buildAlerts, type AlertActivity } from './alerts.ts'
import { consume, expire, moveToShelf, pickFefo, receive } from './inventory/index.ts'
import { eventSchedule, modifiersFor, newsFor } from './events/index.ts'
import { scoreFinalMatch } from './scoring.ts'
import { applyTechCommand, isTechCommand, lockTechCompany, TECH_UPKEEP_SUPPLIER, type TechStep } from './tech/lifecycle.ts'
import { settleTechArrear } from './tech/maintenance.ts'

const checked = (n: number) => {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Simulation arithmetic overflow')
  return n
}
// Default for content without logisticsPerPackVnd (GDD §2.2: transport cost per delivery, no figure given; 300đ/pack ≈ 3% of a 10,000đ pack is an assumption).
const LOGISTICS_PER_PACK_VND = 300
// Beta expense accounts are never posted by legacy rounds, so legacy profit is unchanged.
const PROFIT_ACCOUNTS: string[] = ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance', 'interest', 'channel_fees', 'tech_fees']
// Obligations due every week whatever is sold (GDD §8.3 resilience); logistics and COGS scale with sales.
const MANDATORY_OPEX_ACCOUNTS: string[] = ['wages', 'rent', 'tech_fees']
const signed = (n: number) => {
  if (!Number.isSafeInteger(n)) throw new RangeError('Simulation arithmetic overflow')
  return n
}
const product = (a: number, b: number) => checked(checked(a) * checked(b)) || 0
const wholesalePrice = (company: Company, sku: Content['skus'][number]) => Math.floor(mulDivFloor(sku.wholesalePriceVnd, company.policies.priceIndexBps, 10000) / 100) * 100
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value !== null && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => compare(a, b)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`
  return JSON.stringify(value)
}
const hash = (value: unknown) => {
  let h = 2166136261
  for (const ch of stable(value)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return (h >>> 0).toString(16).padStart(8, '0')
}

export const makeResolveWeek = (models: Record<string, MarketModel>): ResolveWeek => (input, commands, config, content) => {
  const modelId = config.marketModel ?? 'logit-v1'
  const model = models[modelId]
  if (!Object.hasOwn(models, modelId) || !model) throw new Error(`Unknown market model ${modelId}`)
  const state: MatchState = structuredClone(input)
  if (state.round < 1 || state.round > config.weeks || state.matchId !== config.matchId || state.contentVersion !== config.contentVersion || content.contentVersion !== config.contentVersion) throw new Error('Invalid round configuration')
  // Legacy rules never prune settled invoices or blocked POs, so state would grow for a whole year.
  if (config.weeks > 12 && config.stateRules !== 'v2') throw new Error('Matches longer than 12 weeks require stateRules v2')
  if (state.companies.some(c => c.id === 'local')) throw new Error('Company id local is reserved for local supply')
  const players = state.companies.filter(c => c.profile === 'PLAYER')
  if (!players.length) throw new Error('Missing player company')
  const companies = new Map(state.companies.map(company => [company.id, company]))
  const skus = new Map(content.skus.map(sku => [sku.id, sku]))
  const outletsById = new Map(content.outlets.map(outlet => [outlet.id, outlet]))
  const schedule = eventSchedule(config, content)
  const modifiers = modifiersFor(config, content, schedule, state.round)
  const activeNews = newsFor(config, content, schedule, state.round).filter(item => item.kind === 'EVENT')
  // Next-round warnings concern round + 2, which is not public in this report yet.
  const marketNews = newsFor(config, content, schedule, state.round + 1).filter(item => item.kind !== 'WARNING')
  for (const item of activeNews) if (!marketNews.some(next => next.kind === item.kind && next.id === item.id
    && next.regionIds.join(':') === item.regionIds.join(':') && next.categoryIds.join(':') === item.categoryIds.join(':'))) marketNews.push(item)
  const firstDay = (state.round - 1) * 7 + 1
  const ledger: LedgerEntry[] = []
  let serial = 0
  const id = (prefix: string) => `${prefix}_${state.round}_${++serial}`
  const post = (day: number, posting: Parameters<typeof entry>[4], cause: string) => {
    if (!posting.lines.some(line => line.debit || line.credit)) return
    const item = entry(id('tx'), state.round, day, cause, posting)
    state.ledgerBalances = applyEntries(state.ledgerBalances, [item], e => e.companyId)
    ledger.push(item)
  }
  const placePo = (company: Company, supplierId: string, skuId: string, qty: number, day: number) => {
    const offer = content.suppliers.find(s => s.id === supplierId)?.offers.find(o => o.skuId === skuId)
    if (!offer) throw new Error('Unknown supplier offer')
    const supply = modifiers.supply.get(`${company.regionId}:${skus.get(skuId)!.categoryId}`)
    const unitCostVnd = mulDivFloor(offer.unitCostVnd, supply?.supplierCostBps ?? 10000, 10000)
    const leadTimeDays = supply?.leadTimeBps === undefined || supply.leadTimeBps === 10000 ? offer.leadTimeDays
      : Math.max(1, checked(Number((BigInt(offer.leadTimeDays) * BigInt(supply.leadTimeBps) + 9999n) / 10000n)))
    product(qty, unitCostVnd)
    const poId = id('po')
    state.purchaseOrders.push({ id: poId, companyId: company.id, supplierId, skuId, qty, unitCostVnd, placedDay: day, etaDay: checked(day + leadTimeDays), payableId: null })
  }
  // Tech week order (docs/ENGINE-INTEGRATION.md): draft commands at lock → reactivate/bill upkeep → next week's shop.
  const techCtx = state.techState && content.tech ? { seed: config.seed, content: content.tech, durationWeeks: state.techState.durationWeeks } : undefined
  const tech = new Map(state.techState?.companies.map(row => [row.companyId, row]))
  const techStep = (company: Company, step: TechStep) => {
    company.cash = step.cashVnd
    tech.set(company.id, step.company)
    for (const posting of step.postings) post(1, { companyId: company.id, lines: posting.lines }, posting.cause)
  }
  if (techCtx) for (const row of tech.values()) if (row.shop.week !== state.round) throw new Error('Tech shop week differs from the round')
  for (const { companyId, command } of commands) {
    const company = companies.get(companyId)
    if (!company) throw new Error('Unknown command company')
    if (isTechCommand(command)) {
      const slice = tech.get(companyId)
      if (!techCtx || !slice) throw new Error('Tech is not enabled for this match')
      if (command.type === 'PAY_TECH_ARREARS') for (const arrear of slice.products.find(row => row.productId === command.productId)?.arrears ?? []) {
        for (const ap of state.payables) if (ap.companyId === companyId && ap.supplierId === TECH_UPKEEP_SUPPLIER && ap.purchaseOrderId === arrear.payableId) ap.outstandingVnd = 0
      }
      techStep(company, applyTechCommand(techCtx, slice, command, company.cash))
      continue
    }
    switch (command.type) {
      case 'SET_PRICE_INDEX': company.policies.priceIndexBps = command.indexBps; break
      case 'SET_PRICE': company.policies.prices = [...company.policies.prices.filter(p => p.skuId !== command.skuId), { skuId: command.skuId, priceVnd: command.priceVnd }]; break
      case 'SET_GT_DELIVERY_LIMIT': company.policies.deliveryLimits = [...company.policies.deliveryLimits.filter(p => p.skuId !== command.skuId || p.clusterId !== command.clusterId), { clusterId: command.clusterId, skuId: command.skuId, maxPacksPerDay: command.maxPacksPerDay }]; break
      case 'SET_REPLENISHMENT': company.policies.replenishment = [...company.policies.replenishment.filter(p => p.skuId !== command.skuId), { skuId: command.skuId, minQty: command.minQty, targetQty: command.targetQty, maxSpendVnd: command.maxSpendVnd }]; break
      case 'PLACE_PO': placePo(company, command.supplierId, command.skuId, command.qty, firstDay); break
      case 'HIRE': company.workforce.push({ role: command.role, headcount: command.count, weeklyWageVnd: content.roles.find(r => r.role === command.role)!.baseWeeklyWageVnd, effectiveDay: firstDay + 7 }); break
      case 'LAYOFF': { let remaining = command.count; for (const group of company.workforce.filter(g => g.role === command.role)) { const n = Math.min(group.headcount, remaining); group.headcount -= n; remaining -= n } if (remaining) throw new Error('Insufficient workforce'); break }
      case 'SET_WAGE': for (const group of company.workforce.filter(g => g.role === command.role)) group.weeklyWageVnd = command.weeklyVnd; break
      case 'EXPAND_OUTLETS': throw new Error('Outlet expansion pricing is not defined in content')
    }
  }
  if (techCtx) for (const row of [...tech.values()]) {
    const company = companies.get(row.companyId)!
    const step = lockTechCompany(techCtx, row, company.cash)
    techStep(company, step)
    // Unpaid upkeep is an ordinary payable (due next week, like other expenses); the AP loop settles its arrear too.
    for (const { payableId, amountVnd } of step.unpaid) state.payables.push({ id: id('payable'), companyId: company.id, supplierId: TECH_UPKEEP_SUPPLIER,
      purchaseOrderId: payableId, amountVnd, outstandingVnd: amountVnd, dueDay: firstDay + 7 })
  }
  // Operating expense: cash first, the unpaid part stays owed as a payable (wages are paid first, see the daily AP loop).
  const expenseHelpers = { wages: payWages, rent: payRent, logistics: payLogistics }
  const expense = (company: Company, account: keyof typeof expenseHelpers, due: number, weekday: number, dueDay: number, cause: string) => {
    const paid = Math.min(company.cash, due), unpaid = due - paid
    company.cash -= paid
    post(weekday, { companyId: company.id, lines: [expenseHelpers[account](company.id, due).lines[0], { account: 'cash', debit: 0, credit: paid }, { account: 'payable', debit: 0, credit: unpaid }].filter(l => l.debit || l.credit) as LedgerEntry['lines'] }, cause)
    if (unpaid) state.payables.push({ id: id('payable'), companyId: company.id, supplierId: account, purchaseOrderId: `${account}_${state.round}_${weekday}`, amountVnd: unpaid, outstandingVnd: unpaid, dueDay })
    return { paid, unpaid }
  }
  const historyStockouts = config.npcModel === undefined ? undefined : new Map(state.companies.map(company => [company.id, new Set<number>()]))
  const totals = new Map<string, { delivered: number; sold: number; value: number; stockout: number }>()
  const row = (companyId: string, clusterId: string, skuId: string) => {
    const key = `${companyId}|${clusterId}|${skuId}`
    let value = totals.get(key); if (!value) { value = { delivered: 0, sold: 0, value: 0, stockout: 0 }; totals.set(key, value) } return value
  }
  const localSupply = content.market?.localSupply ?? []
  const localOutlets = new Map(localSupply.map(row => [row.clusterId, {
    id: `local_${row.clusterId}`, clusterId: row.clusterId, position: { x: 0, y: 0 },
    shelfCapacityPacks: Number.MAX_SAFE_INTEGER, creditLimitVnd: 0,
    storage: content.categories.find(c => c.id === row.categoryId)?.storage ?? 'ambient', receivableDays: 7,
  }]))
  const marketContent: Content = { ...content, outlets: [...content.outlets, ...localOutlets.values()] }
  const localShelves: ShelfStock[] = localSupply.flatMap(row => content.skus.filter(s => s.categoryId === row.categoryId).map(sku => ({
    outletId: `local_${row.clusterId}`, skuId: sku.id, supplierCompanyId: 'local', qty: row.dailyPacksPerSku,
    shelfPriceVnd: mulDivFloor(sku.shelfPriceVnd, row.priceBps, 10000),
  })))
  const demand = new Map<string, { sold: number; lost: number }>()
  const demandRow = (clusterId: string, skuId: string) => {
    const key = `${clusterId}|${skuId}`
    let value = demand.get(key); if (!value) { value = { sold: 0, lost: 0 }; demand.set(key, value) } return value
  }
  const knownShelves = new Map<string, ShelfStock>()
  for (const lot of state.inventoryLots) if (lot.location.kind === 'SHELF' && lot.supplierCompanyId) {
    const shelfPriceVnd = lot.shelfPriceVnd ?? skus.get(lot.skuId)!.shelfPriceVnd
    knownShelves.set(`${lot.location.outletId}|${lot.skuId}|${lot.supplierCompanyId}`, { outletId: lot.location.outletId, skuId: lot.skuId, supplierCompanyId: lot.supplierCompanyId, qty: 0, shelfPriceVnd })
  }
  const shelfKey = (outletId: string, skuId: string, companyId: string) => `${outletId}|${skuId}|${companyId}`
  const shelfLots = () => {
    const groups = new Map<string, InventoryLot[]>()
    for (const lot of state.inventoryLots) if (lot.location.kind === 'SHELF' && lot.supplierCompanyId) {
      const key = shelfKey(lot.location.outletId, lot.skuId, lot.supplierCompanyId)
      const group = groups.get(key)
      if (group) group.push(lot)
      else groups.set(key, [lot])
    }
    return groups
  }
  const shelves = (): ShelfStock[] => {
    const groups = shelfLots()
    return [...[...knownShelves.entries()].map(([key, shelf]) => {
      const lots = groups.get(key) ?? []
      const qty = lots.reduce((sum, lot) => checked(sum + lot.qty), 0)
      const first = pickFefo(lots, () => true, 1).picks[0]
      const lot = first && lots.find(l => l.id === first.lotId)
      return { ...shelf, qty, shelfPriceVnd: lot ? lot.shelfPriceVnd ?? skus.get(lot.skuId)!.shelfPriceVnd : shelf.shelfPriceVnd }
    }), ...localShelves]
  }
  const reportData = new Map(players.map(company => [company.id, {
    revenue: 0, cashCollected: 0, wages: 0, wageShortfall: 0, activity: new Map<string, AlertActivity>(),
  }]))
  const act = (companyId: string, clusterId: string, skuId: string) => {
    const activity = reportData.get(companyId)!.activity
    const key = `${clusterId}|${skuId}`
    let a = activity.get(key); if (!a) { a = { clusterId, skuId, requestedPacks: 0, deliveryLimitedPacks: 0, capacityLimitedPacks: 0, stockoutOutletCount: 0 }; activity.set(key, a) } return a
  }
  const cancelledPos = new Map<string, { skuId: string; count: number }>()
  const rng = createRng(seedFor(config.seed, 'market', state.round))
  let carry: MarketCarry = state.marketCarry ?? {}
  let memory = state.marketMemory
  const history = [...state.recentSales]
  const companyOffers = new Map(state.companies.map(company => [company.id, content.skus.filter(sku => sku.categoryId === company.categoryId)
    .map(sku => ({ skuId: sku.id, wholesalePriceVnd: wholesalePrice(company, sku) }))]))
  for (let day = firstDay; day < firstDay + 7; day++) {
    const weekday = day - firstDay + 1
    const expired = expire(state.inventoryLots, day)
    state.inventoryLots = expired.lots
    for (const lot of expired.expired) if (lot.owner.kind === 'COMPANY') {
      const amount = checked(product(lot.qty, lot.unitCostVnd) + lot.costRemainderVnd)
      post(weekday, { companyId: lot.owner.companyId, lines: [{ account: 'spoilage', debit: amount, credit: 0 }, { account: 'inventory', debit: 0, credit: amount }] }, 'Hàng hết hạn')
    }
    for (const po of state.purchaseOrders.filter(p => p.etaDay <= day)) {
      const company = companies.get(po.companyId)!, sku = skus.get(po.skuId)!
      if (!company.regionId) throw new Error('Company has no region')
      const used = state.inventoryLots.filter(l => l.location.kind === 'WAREHOUSE' && l.location.companyId === company.id).reduce((s, l) => checked(s + product(l.qty, skus.get(l.skuId)!.pack.capacityUnits)), 0)
      if (config.stateRules === 'v2'
        ? BigInt(used) + BigInt(po.qty) * BigInt(sku.pack.capacityUnits) > BigInt(company.warehouseCapacityUnits)
        : checked(used + product(po.qty, sku.pack.capacityUnits)) > company.warehouseCapacityUnits) {
        // Allow one weekly cycle to free room; POs are unpaid until receipt, so cancellation has no ledger effect.
        if (config.stateRules === 'v2' && day >= po.etaDay + 7) {
          state.purchaseOrders = state.purchaseOrders.filter(p => p !== po)
          const cancelled = cancelledPos.get(company.id)
          cancelledPos.set(company.id, { skuId: cancelled?.skuId ?? po.skuId, count: checked((cancelled?.count ?? 0) + 1) })
        }
        continue
      }
      const amount = product(po.qty, po.unitCostVnd), payableId = id('payable')
      state.inventoryLots = receive(state.inventoryLots, { id: id('lot'), skuId: po.skuId, owner: { kind: 'COMPANY', companyId: company.id }, location: { kind: 'WAREHOUSE', companyId: company.id, regionId: company.regionId }, supplierCompanyId: null, qty: po.qty, unitCostVnd: po.unitCostVnd, costRemainderVnd: 0, receivedDay: day, expiryDay: day + sku.expiryDays })
      state.payables.push({ id: payableId, companyId: company.id, supplierId: po.supplierId, purchaseOrderId: po.id, amountVnd: amount, outstandingVnd: amount, dueDay: day })
      post(weekday, receiveGoods(company.id, amount), 'Nhận hàng nhà cung cấp')
      state.purchaseOrders = state.purchaseOrders.filter(p => p !== po)
    }
    const logisticsDue = new Map<string, number>()
    const shelfUsed = new Map<string, number>(), creditUsed = new Map<string, number>()
    for (const lot of state.inventoryLots) if (lot.location.kind === 'SHELF') {
      const key = lot.location.outletId
      shelfUsed.set(key, checked((shelfUsed.get(key) ?? 0) + lot.qty))
    }
    for (const ar of state.receivables) creditUsed.set(ar.outletId, checked((creditUsed.get(ar.outletId) ?? 0) + ar.outstandingVnd))
    const staffCapacity = new Map(state.companies.map(company => [company.id, Object.fromEntries((['sales', 'warehouse'] as const).map(role => [role,
      mulDivFloor(product(company.workforce.filter(g => g.role === role && g.effectiveDay <= day).reduce((s, g) => checked(s + g.headcount), 0), content.roles.find(r => r.role === role)!.dailyCapacity),
        modifiers.supply.get(`${company.regionId}:${company.categoryId}`)?.deliveryCapacityBps ?? 10000, 10000),
    ]))]))
    const usedLimits = new Map<string, number>(), warehouseUsed = new Map<string, number>(), salesUsed = new Map<string, Set<string>>()
    function* deliveries() {
      const due = state.gtOrders.filter(o => o.deliveryDay <= day && o.remainingQty > 0)
      if (config.capacityRule !== 'neutral') {
        for (const order of due) yield { order, sharedQty: Number.MAX_SAFE_INTEGER }
        return
      }
      const orders = [...due].sort((a, b) => a.deliveryDay - b.deliveryDay || compare(a.outletId, b.outletId)
        || compare(a.skuId, b.skuId) || compare(a.companyId, b.companyId) || compare(a.id, b.id))
      const groups = new Map<string, { indices: number[]; room: number; credit: number; rng: ReturnType<typeof createRng> }>()
      const plannedLimits = new Map(usedLimits), plannedStaff = new Map(warehouseUsed), plannedStock = new Map<string, number>()
      const plannedSales = new Map<string, Set<string>>()
      orders.forEach((order, index) => {
        const outlet = outletsById.get(order.outletId)!
        const group = groups.get(outlet.id) ?? { indices: [],
          room: Math.max(0, outlet.shelfCapacityPacks - (shelfUsed.get(outlet.id) ?? 0)),
          credit: Math.max(0, outlet.creditLimitVnd - (creditUsed.get(outlet.id) ?? 0)),
          rng: createRng(seedFor(config.seed, `capacity:${outlet.id}`, day)) }
        group.indices.push(index); groups.set(outlet.id, group)
        const key = `${order.companyId}|${order.skuId}`
        if (!plannedStock.has(key)) plannedStock.set(key, state.inventoryLots.filter(l => l.owner.kind === 'COMPANY' && l.owner.companyId === order.companyId
          && l.location.kind === 'WAREHOUSE' && l.location.companyId === order.companyId && l.skuId === order.skuId && l.receivedDay <= day && l.expiryDay >= day)
          .reduce((total, lot) => checked(total + lot.qty), 0))
      })
      const quantities = orders.map(() => 0)
      while (true) {
        const limits = new Map(plannedLimits), staff = new Map(plannedStaff), stock = new Map(plannedStock)
        const visits = new Map([...plannedSales].map(([companyId, visited]) => [companyId, new Set(visited)]))
        // Private capacity keeps oldest-order priority across outlets; only shared capacity is apportioned.
        const requests = orders.map((order, index) => {
          const company = companies.get(order.companyId)!, capacity = staffCapacity.get(company.id)!, group = groups.get(order.outletId)!
          const visited = visits.get(company.id) ?? new Set<string>()
          const limitKey = `${company.id}|${order.clusterId}|${order.skuId}`, stockKey = `${company.id}|${order.skuId}`
          const limit = company.policies.deliveryLimits.find(p => p.clusterId === order.clusterId && p.skuId === order.skuId)?.maxPacksPerDay ?? Number.MAX_SAFE_INTEGER
          const qty = !group.room || order.wholesalePriceVnd > group.credit || (!visited.has(order.outletId) && visited.size >= capacity.sales) ? 0
            : Math.max(0, Math.min(order.remainingQty - quantities[index], stock.get(stockKey)!,
              limit - (limits.get(limitKey) ?? 0), capacity.warehouse - (staff.get(company.id) ?? 0)))
          stock.set(stockKey, stock.get(stockKey)! - qty)
          limits.set(limitKey, checked((limits.get(limitKey) ?? 0) + qty)); staff.set(company.id, checked((staff.get(company.id) ?? 0) + qty))
          if (qty) { visited.add(order.outletId); visits.set(company.id, visited) }
          return { qty, price: order.wholesalePriceVnd }
        })
        let shipped = false
        for (const group of groups.values()) {
          const batch = allocateSharedCapacity(group.indices.map(index => requests[index]), group.room, group.credit, group.rng)
          // Commit only shipped packs; rejected requests release private reservations on the next pass.
          group.indices.forEach((index, i) => {
            const qty = batch[i], order = orders[index]
            if (!qty) return
            shipped = true
            const limitKey = `${order.companyId}|${order.clusterId}|${order.skuId}`, stockKey = `${order.companyId}|${order.skuId}`
            quantities[index] += qty; group.room -= qty; group.credit -= product(qty, order.wholesalePriceVnd)
            plannedStock.set(stockKey, plannedStock.get(stockKey)! - qty)
            plannedLimits.set(limitKey, checked((plannedLimits.get(limitKey) ?? 0) + qty)); plannedStaff.set(order.companyId, checked((plannedStaff.get(order.companyId) ?? 0) + qty))
            const visited = plannedSales.get(order.companyId) ?? new Set<string>()
            visited.add(order.outletId); plannedSales.set(order.companyId, visited)
          })
        }
        if (!shipped) break
      }
      for (const [index, order] of orders.entries()) yield { order, sharedQty: quantities[index] }
    }
    for (const { order, sharedQty } of deliveries()) {
      const company = companies.get(order.companyId)!, outlet = outletsById.get(order.outletId)!
      const limitKey = `${company.id}|${order.clusterId}|${order.skuId}`
      const limit = company.policies.deliveryLimits.find(p => p.clusterId === order.clusterId && p.skuId === order.skuId)?.maxPacksPerDay ?? Number.MAX_SAFE_INTEGER
      const capacity = staffCapacity.get(company.id)!
      const outlets = salesUsed.get(company.id) ?? new Set<string>()
      const seen = reportData.has(company.id) ? act(company.id, order.clusterId, order.skuId) : undefined
      if (seen) seen.requestedPacks = checked(seen.requestedPacks + order.remainingQty)
      if (!outlets.has(outlet.id) && outlets.size >= capacity.sales) { if (seen) seen.capacityLimitedPacks = checked(seen.capacityLimitedPacks + order.remainingQty); continue }
      const creditQty = order.wholesalePriceVnd ? Math.floor(Math.max(0, outlet.creditLimitVnd - (creditUsed.get(outlet.id) ?? 0)) / order.wholesalePriceVnd) : Number.MAX_SAFE_INTEGER
      const limitLeft = Math.max(0, limit - (usedLimits.get(limitKey) ?? 0)), staffLeft = Math.max(0, capacity.warehouse - (warehouseUsed.get(company.id) ?? 0))
      const roomy = Math.max(0, Math.min(order.remainingQty, outlet.shelfCapacityPacks - (shelfUsed.get(outlet.id) ?? 0), creditQty))
      const allowed = Math.min(roomy, limitLeft, staffLeft, sharedQty)
      if (seen) { seen.deliveryLimitedPacks = checked(seen.deliveryLimitedPacks + Math.max(0, Math.min(roomy, staffLeft) - limitLeft)); seen.capacityLimitedPacks = checked(seen.capacityLimitedPacks + Math.max(0, Math.min(roomy, limitLeft) - staffLeft)) }
      const { picks } = pickFefo(state.inventoryLots, l => l.owner.kind === 'COMPANY' && l.owner.companyId === company.id && l.location.kind === 'WAREHOUSE' && l.location.companyId === company.id && l.skuId === order.skuId && l.receivedDay <= day && l.expiryDay >= day, allowed)
      const qty = picks.reduce((s, p) => checked(s + p.qty), 0), cost = picks.reduce((s, p) => checked(s + p.costVnd), 0)
      if (!qty) continue
      outlets.add(outlet.id); salesUsed.set(company.id, outlets); usedLimits.set(limitKey, checked((usedLimits.get(limitKey) ?? 0) + qty)); warehouseUsed.set(company.id, checked((warehouseUsed.get(company.id) ?? 0) + qty))
      const newShelfIds = new Set<string>()
      state.inventoryLots = moveToShelf(state.inventoryLots, company.id, outlet.id, order.skuId, qty, day, () => {
        const lotId = id('lot'); newShelfIds.add(lotId); return lotId
      }).map(lot => newShelfIds.has(lot.id) ? { ...lot, shelfPriceVnd: order.shelfPriceVnd } : lot)
      knownShelves.set(`${outlet.id}|${order.skuId}|${company.id}`, { outletId: outlet.id, skuId: order.skuId, supplierCompanyId: company.id, qty: 0, shelfPriceVnd: order.shelfPriceVnd })
      order.remainingQty -= qty
      const amount = product(qty, order.wholesalePriceVnd), invoiceId = id('invoice')
      shelfUsed.set(outlet.id, checked((shelfUsed.get(outlet.id) ?? 0) + qty))
      creditUsed.set(outlet.id, checked((creditUsed.get(outlet.id) ?? 0) + amount))
      state.receivables.push({ id: id('ar'), companyId: company.id, outletId: outlet.id, invoiceId, amountVnd: amount, outstandingVnd: amount, dueDay: day + order.receivableDays })
      post(weekday, saleOnCredit(company.id, amount), 'Giao hàng GT'); post(weekday, costOfSale(company.id, cost), 'Giá vốn hàng GT')
      row(company.id, order.clusterId, order.skuId).delivered += qty
      const logisticsRate = mulDivFloor(content.logisticsPerPackVnd ?? LOGISTICS_PER_PACK_VND,
        modifiers.supply.get(`${content.clusters.find(cluster => cluster.id === order.clusterId)!.regionId}:${skus.get(order.skuId)!.categoryId}`)?.logisticsBps ?? 10000, 10000)
      logisticsDue.set(company.id, checked((logisticsDue.get(company.id) ?? 0) + product(qty, logisticsRate)))
      const data = reportData.get(company.id)
      if (data) data.revenue = checked(data.revenue + amount)
    }
    for (const [companyId, due] of logisticsDue) expense(companies.get(companyId)!, 'logistics', due, weekday, day + 1, 'Chi phí vận chuyển')
    // An order still open 2 days after its delivery day will never ship; nothing was invoiced, so dropping it has no ledger effect.
    state.gtOrders = state.gtOrders.filter(o => o.remainingQty > 0 && day < o.deliveryDay + 2)
    const dayShelves = shelves()
    const playerShelves = new Map<string, ShelfStock[]>()
    for (const shelf of dayShelves) if (reportData.has(shelf.supplierCompanyId)) {
      const key = `${shelf.supplierCompanyId}|${outletsById.get(shelf.outletId)?.clusterId}|${shelf.skuId}`
      const group = playerShelves.get(key)
      if (group) group.push(shelf)
      else playerShelves.set(key, [shelf])
    }
    const result = model.sellOutDay({ day, content: marketContent, shelves: dayShelves, carry, memory, rng, priceMath: config.priceMath, modifiers: modifiers.cohort })
    carry = result.carry; memory = result.memory ?? memory
    const missedToday = new Set<string>() // unmet is split by branch; count each cluster x SKU once per day
    for (const miss of result.unmet) {
      if (miss.branch === 'LOST') { const d = demandRow(miss.clusterId, miss.skuId); d.lost = checked(d.lost + miss.qty) }
      for (const player of players) {
        const missKey = `${player.id}|${miss.clusterId}|${miss.skuId}`
        const mine = playerShelves.get(missKey) ?? []
        if (!mine.length) continue
        if (!missedToday.has(missKey)) { missedToday.add(missKey); row(player.id, miss.clusterId, miss.skuId).stockout++ }
        const a = act(player.id, miss.clusterId, miss.skuId); a.stockoutOutletCount = Math.max(a.stockoutOutletCount, mine.filter(s => !s.qty).length || 1)
      }
    }
    const saleLots = shelfLots()
    const consumedLots = new Map<string, InventoryLot | null>()
    for (const sale of result.sales) {
      const d = demandRow(sale.clusterId, sale.skuId); d.sold = checked(d.sold + sale.qty)
      const r = row(sale.supplierCompanyId, sale.clusterId, sale.skuId); r.sold = checked(r.sold + sale.qty); r.value = checked(r.value + sale.shelfValueVnd)
      if (sale.supplierCompanyId === 'local') continue
      const key = shelfKey(sale.outletId, sale.skuId, sale.supplierCompanyId)
      const lots = saleLots.get(key) ?? []
      const consumed = consume(lots, () => true, sale.qty)
      if (consumed.shortBy) throw new Error('Market sold more than shelf stock')
      for (const pick of consumed.picks) consumedLots.set(pick.lotId, null)
      for (const lot of consumed.lots) consumedLots.set(lot.id, lot)
      saleLots.set(key, consumed.lots)
      history.push({ day, outletId: sale.outletId, skuId: sale.skuId, supplierCompanyId: sale.supplierCompanyId, qty: sale.qty })
    }
    // Own shelves can exhaust even when rivals satisfy all demand; keep this separate from legacy report stockouts.
    if (historyStockouts) for (const shelf of dayShelves) {
      const days = historyStockouts.get(shelf.supplierCompanyId)
      if (days && !(saleLots.get(shelfKey(shelf.outletId, shelf.skuId, shelf.supplierCompanyId)) ?? []).some(lot => lot.qty > 0)) days.add(day)
    }
    const remainingLots: InventoryLot[] = []
    for (const lot of state.inventoryLots) {
      const updated = consumedLots.get(lot.id)
      if (updated !== null) remainingLots.push(updated ?? lot)
    }
    state.inventoryLots = remainingLots
    // Offer only what the company can ship: warehouse stock, or a PO arriving within 3 days.
    const supply = new Set<string>()
    for (const lot of state.inventoryLots) if (lot.qty > 0 && lot.location.kind === 'WAREHOUSE') supply.add(`${lot.location.companyId}|${lot.skuId}`)
    for (const po of state.purchaseOrders) if (po.etaDay <= day + 3) supply.add(`${po.companyId}|${po.skuId}`)
    const offers = state.companies.flatMap(c => {
      const available = companyOffers.get(c.id)!.filter(offer => supply.has(`${c.id}|${offer.skuId}`))
      return c.partnerOutletIds.flatMap(outletId => available.map(offer => ({ companyId: c.id, outletId, ...offer })))
    })
    // shortcut: persisted sales carry no shelf value; the reorder seam only validates it.
    const recentSales: ShelfSale[] = history.filter(s => s.day > day - 7).map(s => ({ ...s, clusterId: outletsById.get(s.outletId)!.clusterId, shelfValueVnd: 0 }))
    const reorderContent = { ...content, outlets: content.outlets.map(outlet => ({ ...outlet, creditLimitVnd: Math.max(0, outlet.creditLimitVnd - (creditUsed.get(outlet.id) ?? 0)) })) }
    for (const request of model.outletReorderDay({ day, content: reorderContent, shelves: shelves().filter(s => s.supplierCompanyId !== 'local'), recentSales, openOrders: state.gtOrders, offers, rng, priceMath: config.priceMath })) {
      const outlet = outletsById.get(request.outletId)!
      state.gtOrders.push({ ...request, id: id('gt'), remainingQty: request.qty, orderedDay: day, deliveryDay: day + 1, receivableDays: outlet.receivableDays })
    }
    for (const ar of state.receivables.filter(r => r.dueDay <= day && r.outstandingVnd)) {
      const company = companies.get(ar.companyId)!, amount = ar.outstandingVnd
      company.cash = checked(company.cash + amount); ar.outstandingVnd = 0; post(weekday, collect(company.id, amount), 'Thu công nợ GT')
      const data = reportData.get(company.id)
      if (data) data.cashCollected = checked(data.cashCollected + amount)
    }
    // Unpaid wages (supplierId 'wages') are settled before supplier invoices.
    for (const ap of state.payables.filter(p => p.dueDay <= day && p.outstandingVnd).sort((a, b) => +(b.supplierId === 'wages') - +(a.supplierId === 'wages'))) {
      const company = companies.get(ap.companyId)!, amount = Math.min(company.cash, ap.outstandingVnd)
      company.cash -= amount; ap.outstandingVnd -= amount; post(weekday, paySupplier(company.id, amount), 'Trả nhà cung cấp')
      const slice = ap.supplierId === TECH_UPKEEP_SUPPLIER && amount ? tech.get(ap.companyId) : undefined
      // A sold SKU leaves its payable behind (inventory.ts); only a still-owned arrear is settled in the tech slice.
      if (techCtx && slice?.products.some(row => row.arrears.some(arrear => arrear.payableId === ap.purchaseOrderId))) {
        tech.set(ap.companyId, settleTechArrear({ company: slice, content: techCtx.content, durationWeeks: techCtx.durationWeeks, payableId: ap.purchaseOrderId, paidVnd: amount }))
      }
    }
    if (config.stateRules === 'v2') {
      state.receivables = state.receivables.filter(ar => ar.outstandingVnd > 0)
      state.payables = state.payables.filter(ap => ap.outstandingVnd > 0)
    }
  }
  for (const company of state.companies) {
    const due = company.workforce.filter(g => g.effectiveDay <= firstDay + 6).reduce((s, g) => checked(s + product(g.headcount, g.weeklyWageVnd)), 0)
    const { paid, unpaid } = expense(company, 'wages', due, 7, firstDay + 7, 'Trả lương tuần')
    const region = content.regions.find(r => r.id === company.regionId)
    if (region) expense(company, 'rent', region.weeklyRentVnd, 7, firstDay + 7, 'Tiền thuê kho tuần')
    const data = reportData.get(company.id)
    if (data) { data.wages = paid; data.wageShortfall = unpaid }
    // M1 has no erp.auto_po entitlement; retain saved rules without executing them.
  }
  state.inventoryLots = state.inventoryLots.filter(l => l.qty > 0)
  state.recentSales = history.filter(s => s.day >= firstDay)
  state.marketCarry = carry
  if (memory) state.marketMemory = memory
  if (state.techState) {
    state.techState = { ...state.techState, companies: state.techState.companies.map(row => tech.get(row.companyId)!) }
    // A sold-out tech_asset can return to 0; drop zero Beta accounts so persisted (parsed) and live states hash alike.
    state.ledgerBalances = state.ledgerBalances.map(row => LedgerBalancesSchema.parse(row))
  }
  if (historyStockouts) {
    state.companyHistory ??= {}
    for (const company of state.companies) {
      const packsSold = [...totals.entries()].filter(([key]) => key.startsWith(`${company.id}|`)).reduce((sum, [, value]) => checked(sum + value.sold), 0)
      const revenueVnd = ledger.filter(item => item.companyId === company.id).flatMap(item => item.lines)
        .filter(line => line.account === 'revenue').reduce((sum, line) => checked(sum + line.credit - line.debit), 0)
      // NPC beliefs read at most 12 weeks; long DWH history belongs in researchState, not hot state.
      const previous = Object.hasOwn(state.companyHistory, company.id) ? state.companyHistory[company.id] : []
      state.companyHistory[company.id] = [...previous, {
        round: state.round, priceIndexBps: company.policies.priceIndexBps, packsSold, revenueVnd,
        stockoutDays: historyStockouts.get(company.id)!.size,
      }].slice(-12)
    }
  }
  const soldValue = (id: string) => [...totals.entries()].filter(([k]) => k.startsWith(`${id}|`)).reduce((s, [, v]) => checked(s + v.value), 0)
  // Share is per category x region: only sellers of the same category in the same region compete.
  const share = (id: string) => {
    const me = state.companies.find(c => c.id === id)!
    if (!me.regionId || !me.categoryId) return null
    const localValue = [...totals.entries()].filter(([key]) => {
      const [seller, clusterId, skuId] = key.split('|')
      return seller === 'local' && content.clusters.some(c => c.id === clusterId && c.regionId === me.regionId) && content.skus.some(s => s.id === skuId && s.categoryId === me.categoryId)
    }).reduce((sum, [, t]) => checked(sum + t.value), 0)
    const total = state.companies.filter(c => c.regionId === me.regionId && c.categoryId === me.categoryId).reduce((s, c) => checked(s + soldValue(c.id)), localValue)
    return total ? mulDivFloor(soldValue(id), 10000, total) : null
  }
  state.publicSignals = state.companies.map(c => ({ companyId: c.id, name: c.name, regionId: c.regionId, categoryId: c.categoryId, observedPrices: content.skus.filter(s => s.categoryId === c.categoryId).map(s => ({ skuId: s.id, priceVnd: wholesalePrice(c, s) })), marketShareBps: share(c.id), activeOutletCount: c.partnerOutletIds.length }))
  const lines = (companyId: string) => ledger.filter(e => e.companyId === companyId).flatMap(e => e.lines)
  const profitOf = (companyId: string) => {
    const profit = lines(companyId).reduce((s, l) => PROFIT_ACCOUNTS.includes(l.account) ? s + l.credit - l.debit : s, 0)
    if (!Number.isSafeInteger(profit)) throw new RangeError('Profit overflow')
    return profit
  }
  state.version = checked(state.version + 1); state.phase = state.round === config.weeks ? 'FINISHED' : 'REPORT'; state.phaseDeadline = null
  // Scenario targets switch scoring on (Beta content); inputs come from this week's ledger and totals only.
  let week: ScoringWeek | undefined, finalResult: FinalRankedResult | undefined
  if (content.scoringTargets) {
    const balance = (companyId: string, account: 'tech_asset' | 'fixed_asset' | 'loan') => state.ledgerBalances.find(b => b.companyId === companyId)?.balances[account] ?? 0
    const previous = state.scoring
    week = { round: state.round, totalMarketSellOutVnd: [...totals.values()].reduce((s, t) => checked(s + t.value), 0),
      companies: state.companies.map(company => {
        const own = lines(company.id), entries = ledger.filter(e => e.companyId === company.id && !e.lines.some(l => l.account === 'loan' || l.account === 'interest'))
        return { companyId: company.id, shelfValueSold: soldValue(company.id), netProfitVnd: profitOf(company.id),
          mandatoryOpexVnd: own.filter(l => MANDATORY_OPEX_ACCOUNTS.includes(l.account)).reduce((s, l) => checked(s + l.debit), 0),
          operatingCashFlowVnd: signed(entries.flatMap(e => e.lines).filter(l => l.account === 'cash').reduce((s, l) => s + l.debit - l.credit, 0)),
          // shortcut: the round has no loans yet, so nothing is due; finance wiring (T228b/T240) supplies principal + interest due.
          debtServiceDueVnd: 0 }
      }) }
    state.scoring = {
      companies: state.companies.map(company => ({ companyId: company.id,
        technologyInvestmentVnd: Math.max(0, balance(company.id, 'tech_asset')), otherAssetsVnd: Math.max(0, balance(company.id, 'fixed_asset')),
        otherLiabilitiesVnd: Math.max(0, -balance(company.id, 'loan')),
        // GDD §4.4: insolvent after two rounds of unpaid obligations (a payable due by last round is still open); the verdict sticks.
        // shortcut: no financing option exists in the round yet, so "no valid financing left" is always true.
        insolvent: (previous?.companies.find(row => row.companyId === company.id)?.insolvent ?? false)
          || state.payables.some(p => p.companyId === company.id && p.outstandingVnd > 0 && p.dueDay < firstDay) })),
      weeks: [...previous?.weeks ?? [], week],
    }
    if (state.phase === 'FINISHED') finalResult = { round: state.round, rankings: scoreFinalMatch({ state, targets: content.scoringTargets, companies: state.scoring.companies, weeks: state.scoring.weeks }) }
  }
  const buildReport = (companyId: string): WeeklyReport => {
    const company = companies.get(companyId)!
    const { revenue, cashCollected, wages, wageShortfall, activity } = reportData.get(companyId)!
    const clusterSku = [...totals.entries()].filter(([key]) => key.startsWith(`${companyId}|`)).map(([key, t]) => {
      const [, clusterId, skuId] = key.split('|')
      const d = demandRow(clusterId, skuId), totalDemand = checked(d.sold + d.lost)
      return { clusterId, skuId, demandServedBps: totalDemand ? mulDivFloor(d.sold, 10000, totalDemand) : null, delivered: t.delivered, shelfSold: t.sold, warehouseStock: state.inventoryLots.filter(l => l.location.kind === 'WAREHOUSE' && l.location.companyId === companyId && l.skuId === skuId).reduce((s, l) => checked(s + l.qty), 0), shelfStock: state.inventoryLots.filter(l => l.location.kind === 'SHELF' && l.supplierCompanyId === companyId && l.skuId === skuId && content.outlets.some(o => o.id === (l.location.kind === 'SHELF' ? l.location.outletId : '') && o.clusterId === clusterId)).reduce((s, l) => checked(s + l.qty), 0), stockoutDays: t.stockout }
    })
    const stock = state.inventoryLots.filter(l => l.location.kind === 'WAREHOUSE' ? l.location.companyId === companyId : l.supplierCompanyId === companyId).reduce((s, l) => checked(s + l.qty), 0)
    const sold = clusterSku.reduce((s, row) => checked(s + row.shelfSold), 0)
    const stockDays = sold ? Math.min(999, mulDivFloor(stock, 7, sold)) : null
    const profit = profitOf(companyId)
    const mine = week?.companies.find(row => row.companyId === companyId)
    const alerts = buildAlerts({ state, content, companyId, day: firstDay + 6, clusterSku, activity: [...activity.values()], wageShortfall, marketEvents: activeNews })
    const cancelled = cancelledPos.get(companyId)
    if (cancelled) alerts.unshift({ kind: 'CAPACITY', skuId: cancelled.skuId,
      clusterId: content.clusters.find(cluster => cluster.regionId === company.regionId)!.id,
      message: `Đã hủy ${cancelled.count} đơn nhập hàng: kho vẫn thiếu chỗ sau 7 ngày quá ETA; chưa thanh toán` })
    return { matchId: state.matchId, companyId, round: state.round, kpi: { cash: company.cash, profitLastWeek: profit, marketShareBps: share(companyId), stockDays }, alerts: alerts.slice(0, 3), marketNews, clusterSku, revenue, shelfValueSold: soldValue(companyId), cashCollected, receivablesOpen: state.receivables.filter(r => r.companyId === companyId).reduce((s, r) => checked(s + r.outstandingVnd), 0), wages, competitors: state.publicSignals.filter(s => s.companyId !== companyId),
      ...(mine ? { scoring: { netProfitVnd: mine.netProfitVnd, mandatoryOpexVnd: mine.mandatoryOpexVnd, operatingCashFlowVnd: mine.operatingCashFlowVnd,
        debtServiceDueVnd: mine.debtServiceDueVnd, totalMarketSellOutVnd: week!.totalMarketSellOutVnd } } : {}),
      ...(finalResult ? { finalResult } : {}) }
  }
  const reports = players.map(company => buildReport(company.id))
  return { state, report: reports[0], reports, ledger, stateHash: hash(state) }
}

export const resolveWeek = makeResolveWeek(marketModels)
