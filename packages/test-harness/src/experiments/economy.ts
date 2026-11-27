import { registerHooks } from 'node:module'

// Source packages use emitted .js specifiers; plain Node runs their .ts sources here.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) }
    catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND'
        && specifier.startsWith('.') && specifier.endsWith('.js')) {
        return nextResolve(`${specifier.slice(0, -3)}.ts`, context)
      }
      throw error
    }
  },
})

const { MAX_COMMAND_QTY, mulDivFloor } = await import('@tc/contracts')
const { loadContent } = await import('@tc/content')
const {
  createInitialState, createRng, decideNpcCommands, outletReorderDay,
  pickNpcSetup, resolveWeek, seedFor, sellOutDay, startMatch, validateCommands,
} = await import('@tc/sim-core')
const { matchConfig, playerCommands, runMatch } = await import('../match.ts')

type Command = import('@tc/contracts').Command
type Content = import('@tc/contracts').Content
type LedgerEntry = import('@tc/contracts').LedgerEntry
type MatchState = import('@tc/contracts').MatchState
type WeeklyReport = import('@tc/contracts').WeeklyReport
type MarketCarry = import('@tc/sim-core').MarketCarry
type ShelfSale = import('@tc/sim-core').ShelfSale
type ShelfStock = import('@tc/sim-core').ShelfStock

const content: Content = loadContent('an-phu-m1')
const WEEKS = 12

function sumAccount(entries: LedgerEntry[], companyId: string, week: number, account: string, debitMinusCredit = true): number {
  let total = 0
  for (const e of entries) {
    if (e.companyId !== companyId || e.week !== week) continue
    for (const l of e.lines) {
      if (l.account !== account) continue
      total += debitMinusCredit ? l.debit - l.credit : l.credit - l.debit
    }
  }
  return total
}

function wholesalePrice(company: MatchState['companies'][number], sku: Content['skus'][number]): number {
  return Math.floor(mulDivFloor(sku.wholesalePriceVnd, company.policies.priceIndexBps, 10000) / 100) * 100
}

/**
 * Replays week-by-week daily market steps in parallel with resolveWeek (read-only)
 * to observe daily shelf stock-out days, warehouse stock-out days, and unmet demand units.
 */
function traceSeed1Daily(seed: number) {
  const result = runMatch({ seed, weeks: WEEKS, content })
  const dailyStats: {
    week: number
    zeroShelfDays: number
    zeroWhDays: number
    unmetUnits: number
    unmetLost: number
    unmetDeferred: number
    playerShelfEndByDay: number[]
    playerWhEndByDay: number[]
    marketShelfValueByCompany: Record<string, number>
  }[] = []

  for (let w = 0; w < WEEKS; w++) {
    const week = w + 1
    const firstDay = w * 7 + 1
    const state = structuredClone(result.states[w])
    state.round = week
    state.phase = 'PREPARE'
    state.phaseDeadline = week * 30_000
    const commands = result.commands[w]

    // Apply day-1 commands identically to round.ts
    let serial = 0
    const id = (prefix: string) => `${prefix}_${week}_${++serial}`
    for (const { companyId, command } of commands) {
      const company = state.companies.find(c => c.id === companyId)!
      switch (command.type) {
        case 'SET_PRICE_INDEX': company.policies.priceIndexBps = command.indexBps; break
        case 'SET_PRICE': company.policies.prices = [...company.policies.prices.filter(p => p.skuId !== command.skuId), { skuId: command.skuId, priceVnd: command.priceVnd }]; break
        case 'SET_GT_DELIVERY_LIMIT': company.policies.deliveryLimits = [...company.policies.deliveryLimits.filter(p => p.skuId !== command.skuId || p.clusterId !== command.clusterId), { clusterId: command.clusterId, skuId: command.skuId, maxPacksPerDay: command.maxPacksPerDay }]; break
        case 'SET_REPLENISHMENT': company.policies.replenishment = [...company.policies.replenishment.filter(p => p.skuId !== command.skuId), { skuId: command.skuId, minQty: command.minQty, targetQty: command.targetQty, maxSpendVnd: command.maxSpendVnd }]; break
        case 'PLACE_PO': {
          const offer = content.suppliers.find(s => s.id === command.supplierId)!.offers.find(o => o.skuId === command.skuId)!
          state.purchaseOrders.push({ id: id('po'), companyId, supplierId: command.supplierId, skuId: command.skuId, qty: command.qty, unitCostVnd: offer.unitCostVnd, placedDay: firstDay, etaDay: firstDay + offer.leadTimeDays, payableId: null })
          break
        }
        case 'HIRE': company.workforce.push({ role: command.role, headcount: command.count, weeklyWageVnd: content.roles.find(r => r.role === command.role)!.baseWeeklyWageVnd, effectiveDay: firstDay + 7 }); break
        case 'LAYOFF': { let rem = command.count; for (const g of company.workforce.filter(x => x.role === command.role)) { const n = Math.min(g.headcount, rem); g.headcount -= n; rem -= n } break }
        case 'SET_WAGE': for (const g of company.workforce.filter(x => x.role === command.role)) g.weeklyWageVnd = command.weeklyVnd; break
      }
    }

    const knownShelves = new Map<string, ShelfStock>()
    const lotShelfPrices = new Map<string, number>()
    for (const lot of state.inventoryLots) if (lot.location.kind === 'SHELF' && lot.supplierCompanyId) {
      const shelfPriceVnd = content.skus.find(s => s.id === lot.skuId)!.shelfPriceVnd
      knownShelves.set(`${lot.location.outletId}|${lot.skuId}|${lot.supplierCompanyId}`, { outletId: lot.location.outletId, skuId: lot.skuId, supplierCompanyId: lot.supplierCompanyId, qty: 0, shelfPriceVnd })
      lotShelfPrices.set(lot.id, shelfPriceVnd)
    }
    const shelves = (): ShelfStock[] => [...knownShelves.values()].map(shelf => {
      const matching = state.inventoryLots.filter(lot => lot.location.kind === 'SHELF' && lot.location.outletId === shelf.outletId && lot.skuId === shelf.skuId && lot.supplierCompanyId === shelf.supplierCompanyId && lot.qty > 0)
        .sort((a, b) => a.expiryDay - b.expiryDay || a.receivedDay - b.receivedDay || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      const qty = matching.reduce((s, l) => s + l.qty, 0)
      return { ...shelf, qty, shelfPriceVnd: matching[0] ? lotShelfPrices.get(matching[0].id)! : shelf.shelfPriceVnd }
    })

    const rng = createRng(seedFor(seed, 'market', week))
    let carry: MarketCarry = {}
    const salesByDay: ShelfSale[][] = []
    let zeroShelfDays = 0
    let zeroWhDays = 0
    let unmetUnits = 0
    let unmetLost = 0
    let unmetDeferred = 0
    const playerShelfEndByDay: number[] = []
    const playerWhEndByDay: number[] = []
    const marketShelfValueByCompany: Record<string, number> = {}

    for (let day = firstDay; day < firstDay + 7; day++) {
      state.inventoryLots = state.inventoryLots.filter(l => l.expiryDay >= day)
      for (const po of state.purchaseOrders.filter(p => p.etaDay <= day)) {
        const company = state.companies.find(c => c.id === po.companyId)!, sku = content.skus.find(s => s.id === po.skuId)!
        const used = state.inventoryLots.filter(l => l.location.kind === 'WAREHOUSE' && l.location.companyId === company.id).reduce((s, l) => s + l.qty * content.skus.find(x => x.id === l.skuId)!.pack.capacityUnits, 0)
        if (used + po.qty * sku.pack.capacityUnits > company.warehouseCapacityUnits) continue
        state.inventoryLots.push({ id: id('lot'), skuId: po.skuId, owner: { kind: 'COMPANY', companyId: company.id }, location: { kind: 'WAREHOUSE', companyId: company.id, regionId: company.regionId! }, supplierCompanyId: null, qty: po.qty, unitCostVnd: po.unitCostVnd, costRemainderVnd: 0, receivedDay: day, expiryDay: day + sku.expiryDays })
        state.payables.push({ id: id('payable'), companyId: company.id, supplierId: po.supplierId, purchaseOrderId: po.id, amountVnd: po.qty * po.unitCostVnd, outstandingVnd: po.qty * po.unitCostVnd, dueDay: day })
        state.purchaseOrders = state.purchaseOrders.filter(p => p !== po)
      }
      const usedLimits = new Map<string, number>(), warehouseUsed = new Map<string, number>(), salesUsed = new Map<string, Set<string>>()
      for (const order of state.gtOrders.filter(o => o.deliveryDay <= day && o.remainingQty > 0)) {
        const company = state.companies.find(c => c.id === order.companyId)!, outlet = content.outlets.find(o => o.id === order.outletId)!
        const limitKey = `${company.id}|${order.clusterId}|${order.skuId}`
        const limit = company.policies.deliveryLimits.find(p => p.clusterId === order.clusterId && p.skuId === order.skuId)?.maxPacksPerDay ?? Number.MAX_SAFE_INTEGER
        const capacity = (role: 'sales' | 'warehouse') => company.workforce.filter(g => g.role === role && g.effectiveDay <= day).reduce((s, g) => s + g.headcount, 0) * content.roles.find(r => r.role === role)!.dailyCapacity
        const outlets = salesUsed.get(company.id) ?? new Set<string>()
        if (!outlets.has(outlet.id) && outlets.size >= capacity('sales')) continue
        const shelfUsed = state.inventoryLots.filter(l => l.location.kind === 'SHELF' && l.location.outletId === outlet.id).reduce((s, l) => s + l.qty, 0)
        const creditUsed = state.receivables.filter(r => r.outletId === outlet.id).reduce((s, r) => s + r.outstandingVnd, 0)
        const creditQty = order.wholesalePriceVnd ? Math.floor(Math.max(0, outlet.creditLimitVnd - creditUsed) / order.wholesalePriceVnd) : Number.MAX_SAFE_INTEGER
        let allowed = Math.max(0, Math.min(order.remainingQty, limit - (usedLimits.get(limitKey) ?? 0), capacity('warehouse') - (warehouseUsed.get(company.id) ?? 0), outlet.shelfCapacityPacks - shelfUsed, creditQty))
        const candidates = state.inventoryLots.filter(l => l.qty > 0 && l.owner.kind === 'COMPANY' && l.owner.companyId === company.id && l.location.kind === 'WAREHOUSE' && l.location.companyId === company.id && l.skuId === order.skuId && l.receivedDay <= day && l.expiryDay >= day)
          .sort((a, b) => a.expiryDay - b.expiryDay || a.receivedDay - b.receivedDay || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        let moved = 0
        for (const src of candidates) {
          if (allowed <= 0) break
          const take = Math.min(allowed, src.qty)
          src.qty -= take
          allowed -= take
          moved += take
          const lotId = id('lot')
          lotShelfPrices.set(lotId, order.shelfPriceVnd)
          state.inventoryLots.push({ ...src, id: lotId, owner: { kind: 'OUTLET', outletId: outlet.id }, location: { kind: 'SHELF', outletId: outlet.id }, supplierCompanyId: company.id, qty: take, costRemainderVnd: 0, receivedDay: day })
        }
        state.inventoryLots = state.inventoryLots.filter(l => l.qty > 0)
        if (!moved) continue
        outlets.add(outlet.id); salesUsed.set(company.id, outlets); usedLimits.set(limitKey, (usedLimits.get(limitKey) ?? 0) + moved); warehouseUsed.set(company.id, (warehouseUsed.get(company.id) ?? 0) + moved)
        knownShelves.set(`${outlet.id}|${order.skuId}|${company.id}`, { outletId: outlet.id, skuId: order.skuId, supplierCompanyId: company.id, qty: 0, shelfPriceVnd: order.shelfPriceVnd })
        order.remainingQty -= moved
        const amount = moved * order.wholesalePriceVnd
        state.receivables.push({ id: id('ar'), companyId: company.id, outletId: outlet.id, invoiceId: id('invoice'), amountVnd: amount, outstandingVnd: amount, dueDay: day + order.receivableDays })
      }
      state.gtOrders = state.gtOrders.filter(o => o.remainingQty > 0)
      const res = sellOutDay({ day, content, shelves: shelves(), carry, rng }); carry = res.carry
      for (const sale of res.sales) {
        let rem = sale.qty
        const shelfLots = state.inventoryLots.filter(l => l.location.kind === 'SHELF' && l.location.outletId === sale.outletId && l.skuId === sale.skuId && l.supplierCompanyId === sale.supplierCompanyId && l.qty > 0)
          .sort((a, b) => a.expiryDay - b.expiryDay || a.receivedDay - b.receivedDay || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        for (const lot of shelfLots) {
          if (rem <= 0) break
          const take = Math.min(rem, lot.qty)
          lot.qty -= take
          rem -= take
        }
        state.inventoryLots = state.inventoryLots.filter(l => l.qty > 0)
        marketShelfValueByCompany[sale.supplierCompanyId] = (marketShelfValueByCompany[sale.supplierCompanyId] ?? 0) + sale.shelfValueVnd
      }
      for (const u of res.unmet) {
        if (u.clusterId.startsWith('ind_')) {
          unmetUnits += u.qty
          if (u.branch === 'LOST') unmetLost += u.qty
          else unmetDeferred += u.qty
        }
      }
      salesByDay.push(res.sales)
      const offers = state.companies.flatMap(c => c.partnerOutletIds.flatMap(outletId => content.skus.filter(s => s.categoryId === c.categoryId).map(s => ({ companyId: c.id, outletId, skuId: s.id, wholesalePriceVnd: wholesalePrice(c, s) }))))
      const reorderContent = { ...content, outlets: content.outlets.map(outlet => ({ ...outlet, creditLimitVnd: Math.max(0, outlet.creditLimitVnd - state.receivables.filter(ar => ar.outletId === outlet.id).reduce((sum, ar) => sum + ar.outstandingVnd, 0)) })) }
      for (const request of outletReorderDay({ day, content: reorderContent, shelves: shelves(), recentSales: salesByDay.slice(-7).flat(), openOrders: state.gtOrders, offers, rng })) {
        const outlet = content.outlets.find(o => o.id === request.outletId)!
        state.gtOrders.push({ ...request, id: id('gt'), remainingQty: request.qty, orderedDay: day, deliveryDay: day + 1, receivableDays: outlet.receivableDays })
      }
      for (const ar of state.receivables.filter(r => r.dueDay <= day && r.outstandingVnd)) {
        const company = state.companies.find(c => c.id === ar.companyId)!; company.cash += ar.outstandingVnd; ar.outstandingVnd = 0
      }
      for (const ap of state.payables.filter(p => p.dueDay <= day && p.outstandingVnd)) {
        const company = state.companies.find(c => c.id === ap.companyId)!; const amt = Math.min(company.cash, ap.outstandingVnd); company.cash -= amt; ap.outstandingVnd -= amt
      }

      const pShelf = state.inventoryLots.filter(l => l.location.kind === 'SHELF' && l.supplierCompanyId === 'player').reduce((s, l) => s + l.qty, 0)
      const pWh = state.inventoryLots.filter(l => l.location.kind === 'WAREHOUSE' && l.location.companyId === 'player').reduce((s, l) => s + l.qty, 0)
      if (pShelf === 0) zeroShelfDays++
      if (pWh === 0) zeroWhDays++
      playerShelfEndByDay.push(pShelf)
      playerWhEndByDay.push(pWh)
    }

    dailyStats.push({ week, zeroShelfDays, zeroWhDays, unmetUnits, unmetLost, unmetDeferred, playerShelfEndByDay, playerWhEndByDay, marketShelfValueByCompany })
  }

  return { result, dailyStats }
}

console.log('=== SEED 1: WEEKLY PLAYER ECONOMY BREAKDOWN (12 WEEKS) ===')
const { result: seed1, dailyStats } = traceSeed1Daily(1)

for (let w = 0; w < WEEKS; w++) {
  const week = w + 1
  const r = seed1.reports[w]
  const delivered = r.clusterSku.reduce((s, x) => s + x.delivered, 0)
  const shelfSold = r.clusterSku.reduce((s, x) => s + x.shelfSold, 0)
  const reportStockoutDays = r.clusterSku.reduce((s, x) => s + x.stockoutDays, 0)
  const rev = sumAccount(seed1.ledger, 'player', week, 'revenue', false)
  const cogs = sumAccount(seed1.ledger, 'player', week, 'cogs', true)
  const wages = sumAccount(seed1.ledger, 'player', week, 'wages', true)
  const logistics = sumAccount(seed1.ledger, 'player', week, 'logistics', true)
  const rent = sumAccount(seed1.ledger, 'player', week, 'rent', true)
  const other = sumAccount(seed1.ledger, 'player', week, 'spoilage', true)
    + sumAccount(seed1.ledger, 'player', week, 'hiring', true)
    + sumAccount(seed1.ledger, 'player', week, 'severance', true)
  const d = dailyStats[w]
  const whEnd = [...new Set(r.clusterSku.map(x => x.skuId))].reduce((s, skuId) => s + (r.clusterSku.find(x => x.skuId === skuId)?.warehouseStock ?? 0), 0)
  const shelfEnd = r.clusterSku.reduce((s, x) => s + x.shelfStock, 0)
  const posPlaced = seed1.commands[w].filter(c => c.companyId === 'player' && c.command.type === 'PLACE_PO')
    .map(c => c.command.type === 'PLACE_PO' ? `${c.command.skuId}:${c.command.qty}` : '').join(',') || 'none'
  const totalMktShelfVnd = Object.values(d.marketShelfValueByCompany).reduce((a, b) => a + b, 0)
  const byComp = Object.entries(d.marketShelfValueByCompany).sort(([a], [b]) => a < b ? -1 : 1)
    .map(([cid, v]) => `${cid}=${v}`).join(' ')

  console.log(
    `W${String(week).padStart(2, '0')} | deliv=${delivered} sold=${shelfSold} | rev=${rev} cogs=${cogs} gp=${rev - cogs} wages=${wages} log=${logistics} rent=${rent} other=${other} | profit=${r.kpi.profitLastWeek} cash=${r.kpi.cash} | arOpen=${r.receivablesOpen} share=${r.kpi.marketShareBps}bps`
  )
  console.log(
    `    stockoutDays(report)=${reportStockoutDays} actualZeroShelfDays=${d.zeroShelfDays}/7 actualZeroWhDays=${d.zeroWhDays}/7 indUnmet=${d.unmetUnits}(lost=${d.unmetLost},def=${d.unmetDeferred}) | whEnd=${whEnd} shelfEnd=${shelfEnd} PO=[${posPlaced}]`
  )
  console.log(
    `    dayEndWh=[${d.playerWhEndByDay.join(',')}] dayEndShelf=[${d.playerShelfEndByDay.join(',')}] | totalShelfVnd=${totalMktShelfVnd} (${byComp})`
  )
  console.log(
    `    alerts=${r.alerts.length} [${r.alerts.map(a => a.kind).join(',')}] | rules: CASH_SHORTFALL=${r.kpi.cash < 18_000_000 ? 'FIRED' : `no(cash ${r.kpi.cash}>=wages 18M)`}; STOCKOUT=no_rule(t.stockout never incremented,sellOut.unmet ignored; actual zeroShelfDays=${d.zeroShelfDays},indUnmet=${d.unmetUnits}); RECEIVABLE_DUE=no_rule(receivablesOpen=${r.receivablesOpen}); LOW_STOCK/DELIVERY_LIMIT/CAPACITY/EXPIRY=no_rule`
  )
}

console.log('\n=== SEED 1: SKU-LEVEL BREAKDOWN & RIVAL SHARES ===')
for (let w = 0; w < WEEKS; w++) {
  const r = seed1.reports[w]
  const rivalShares = r.competitors.map(c => `${c.companyId}(${c.categoryId},${c.regionId}):${c.marketShareBps}bps`).join(' ')
  const skuLines = r.clusterSku.map(cs => `${cs.clusterId}/${cs.skuId}:deliv=${cs.delivered},sold=${cs.shelfSold},wh=${cs.warehouseStock},sh=${cs.shelfStock}`).join(' | ')
  console.log(`W${String(w + 1).padStart(2, '0')} player=${r.kpi.marketShareBps}bps | ${rivalShares}`)
  console.log(`    ${skuLines}`)
}

// --- 50-SEED POLICY BENCHMARK ---
type PolicyFn = (state: MatchState, content: Content, previous?: WeeklyReport) => Command[]

function makeCoverPolicy(priceIndexBps: number, coverDays: number): PolicyFn {
  return (state, contentData, previous) => {
    const player = state.companies.find(c => c.profile === 'PLAYER')!
    const commands: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: priceIndexBps }]
    let cash = player.cash
    let capacity = player.warehouseCapacityUnits - state.inventoryLots.reduce((sum, lot) =>
      sum + (lot.location.kind === 'WAREHOUSE' && lot.location.companyId === player.id
        ? lot.qty * contentData.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits : 0), 0)
    for (const po of state.purchaseOrders.filter(po => po.companyId === player.id)) {
      cash -= mulDivFloor(po.qty, po.unitCostVnd, 1)
      capacity -= po.qty * contentData.skus.find(sku => sku.id === po.skuId)!.pack.capacityUnits
    }

    const catSkus = contentData.skus.filter(sku => sku.categoryId === player.categoryId)
    for (const sku of catSkus) {
      const stock = state.inventoryLots
        .filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === player.id && lot.skuId === sku.id)
        .reduce((sum, lot) => sum + lot.qty, 0)
      const pending = state.purchaseOrders
        .filter(po => po.companyId === player.id && po.skuId === sku.id)
        .reduce((sum, po) => sum + po.qty, 0)
      const prevDelivered = previous?.clusterSku
        .filter(row => row.skuId === sku.id)
        .reduce((sum, row) => sum + row.delivered, 0) ?? 0
      const openGt = state.gtOrders
        .filter(o => o.companyId === player.id && o.skuId === sku.id)
        .reduce((sum, o) => sum + o.remainingQty, 0)
      // Week 1 has no prior deliveries; seed each SKU from opening or warehouse throughput share across category SKUs.
      const starterWeekly = Math.max(
        contentData.startingInventory.find(lot => lot.skuId === sku.id)?.qty ?? 0,
        Math.floor(1500 / sku.pack.standardUnits),
      )
      const weeklyRate = previous ? Math.max(prevDelivered + openGt, starterWeekly) : starterWeekly
      const targetQty = Math.ceil(weeklyRate * coverDays / 7)
      const needed = targetQty - stock - pending
      if (needed <= 0) continue

      // Pick cheapest supplier (tie-break shorter lead time)
      const candidates = contentData.suppliers
        .flatMap(s => s.offers.filter(o => o.skuId === sku.id).map(o => ({ supplierId: s.id, offer: o })))
        .sort((a, b) => a.offer.unitCostVnd - b.offer.unitCostVnd || a.offer.leadTimeDays - b.offer.leadTimeDays)
      if (!candidates.length) continue
      const { supplierId, offer } = candidates[0]
      const qty = Math.min(
        MAX_COMMAND_QTY,
        Math.max(offer.moq, needed),
        offer.unitCostVnd ? Math.floor(Math.max(0, cash) / offer.unitCostVnd) : MAX_COMMAND_QTY,
        Math.floor(Math.max(0, capacity) / sku.pack.capacityUnits),
      )
      if (qty < offer.moq) continue
      commands.push({ type: 'PLACE_PO', supplierId, skuId: sku.id, qty })
      cash -= mulDivFloor(qty, offer.unitCostVnd, 1)
      capacity -= qty * sku.pack.capacityUnits
    }
    return commands
  }
}

function runPolicyMatch(seed: number, policy: PolicyFn) {
  const config = matchConfig(seed, content)
  let state = createInitialState(config, content, [
    { id: 'player', name: 'Player', profile: 'PLAYER' },
    { id: 'cost_leader', name: 'Cost leader', profile: 'COST_LEADER' },
    { id: 'coverage_builder', name: 'Coverage builder', profile: 'COVERAGE_BUILDER' },
    { id: 'digital_optimizer', name: 'Digital optimizer', profile: 'DIGITAL_OPTIMIZER' },
  ])
  state = startMatch(state, state.companies.map(company => ({
    companyId: company.id,
    ...(company.profile === 'PLAYER'
      ? { regionId: 'industrial', categoryId: 'C07' }
      : pickNpcSetup(state, company.id, content, createRng(seedFor(seed, `npc-setup:${company.id}`, 0)))),
  })), content, 30_000)

  const reports: WeeklyReport[] = []
  for (let week = 1; week <= WEEKS; week++) {
    state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
    const commands = state.companies.flatMap(company => validateCommands(
      state,
      company.id,
      company.profile === 'PLAYER'
        ? policy(state, content, reports.at(-1))
        : decideNpcCommands(state, company.id, content, createRng(seedFor(seed, `npc:${company.id}`, week))),
      content,
    ).accepted)
    const resolved = resolveWeek(state, commands, config, content)
    reports.push(resolved.report)
    state = resolved.state
  }
  return reports
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

console.log('\n=== 50-SEED POLICY COMPARISON (seeds 1..50, 12 weeks = 600 player-weeks each) ===')
const policies: { name: string; fn: PolicyFn }[] = [
  { name: 'current script', fn: playerCommands },
  { name: 'price index 100% + PO to 7 days cover', fn: makeCoverPolicy(10_000, 7) },
  { name: 'price index 95% + PO to 14 days cover', fn: makeCoverPolicy(9_500, 14) },
]

for (const { name, fn } of policies) {
  const allProfits: number[] = []
  const allRevenues: number[] = []
  const allShares: number[] = []
  const finalCashes: number[] = []
  for (let s = 1; s <= 50; s++) {
    const reports = runPolicyMatch(s, fn)
    for (const r of reports) {
      allProfits.push(r.kpi.profitLastWeek)
      allRevenues.push(r.revenue)
      if (r.kpi.marketShareBps !== null) allShares.push(r.kpi.marketShareBps)
    }
    finalCashes.push(reports.at(-1)!.kpi.cash)
  }
  const medProfit = median(allProfits)
  const meanProfit = Math.round(allProfits.reduce((a, b) => a + b, 0) / allProfits.length)
  const minProfit = Math.min(...allProfits)
  const maxProfit = Math.max(...allProfits)
  const medRev = median(allRevenues)
  const medShare = median(allShares)
  const medFinalCash = median(finalCashes)
  console.log(
    `${name}: median_weekly_profit=${medProfit} mean_profit=${meanProfit} range=[${minProfit}, ${maxProfit}] median_rev=${medRev} median_share=${medShare}bps median_W12_cash=${medFinalCash}`
  )
}

console.log('\n=== STRUCTURAL CEILING CHECK (an-phu-m1 content bounds) ===')
for (const region of content.regions.filter(r => r.open)) {
  const clusterIds = new Set(content.clusters.filter(c => c.regionId === region.id).map(c => c.id))
  const regionOutlets = content.outlets.filter(o => clusterIds.has(o.clusterId))
  const totalCredit = regionOutlets.reduce((s, o) => s + o.creditLimitVnd, 0)
  const avgReceivableDays = regionOutlets.reduce((s, o) => s + o.receivableDays, 0) / regionOutlets.length
  const totalShelfPacks = regionOutlets.reduce((s, o) => s + o.shelfCapacityPacks, 0)
  const maxWeeklyCreditTurnover = Math.round(totalCredit * 7 / avgReceivableDays)
  const regionCohorts = content.cohorts.filter(c => c.regionId === region.id)
  const c07DemandUnits = regionCohorts.reduce((s, c) => s + c.count * c.weeklyDemandUnits.C07, 0)
  console.log(
    `region=${region.id} outlets=${regionOutlets.length} totalCredit=${totalCredit} avgReceivableDays=${avgReceivableDays} maxWeeklyCreditTurnover=${maxWeeklyCreditTurnover} totalShelfPacks=${totalShelfPacks} C07_weekly_demand=${c07DemandUnits}`
  )
}
const weeklyWages = content.roles.reduce((s, r) => s + r.baseWeeklyWageVnd * content.startingWorkforce[r.role], 0)
const whShipCapPerWeek = content.roles.find(r => r.role === 'warehouse')!.dailyCapacity * content.startingWorkforce.warehouse * 7
console.log(`startingWages=${weeklyWages}/wk startingWhShipCap=${whShipCapPerWeek} packs/wk startingWhStorage=${content.startingWarehouseCapacityUnits} capUnits`)
