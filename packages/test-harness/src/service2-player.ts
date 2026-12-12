import { z } from 'zod'
import { MAX_COMMAND_HEADCOUNT, MAX_COMMAND_QTY, type Command, type Content, type MatchState, type WeeklyReport } from '@tc/contracts'

// Keep the historical service policy untouched for paired controls.
/** Weekly-review replenishment and staffing using only public content and the owner's state/report. */
export function service2Player(state: MatchState, content: Content, previous?: WeeklyReport, coverDays = 10): Command[] {
  z.number().int().min(0).max(52).parse(coverDays)
  if (coverDays === 0) return []
  const player = state.companies.find(company => company.profile === 'PLAYER')!
  const report = previous?.companyId === player.id ? previous : undefined
  const lots = state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE' && lot.location.companyId === player.id)
  const orders = state.purchaseOrders.filter(po => po.companyId === player.id)
  const requests = state.gtOrders.filter(order => order.companyId === player.id)
  const reserve = 2n * player.workforce.reduce((sum, group) => sum + BigInt(group.headcount) * BigInt(group.weeklyWageVnd), 0n)
  let cash = BigInt(player.cash) - reserve - orders.reduce((sum, po) => sum + BigInt(po.qty) * BigInt(po.unitCostVnd), 0n)
  let capacity = BigInt(player.warehouseCapacityUnits)
    - lots.reduce((sum, lot) => sum + BigInt(lot.qty) * BigInt(content.skus.find(sku => sku.id === lot.skuId)!.pack.capacityUnits), 0n)
    - orders.reduce((sum, po) => sum + BigInt(po.qty) * BigInt(content.skus.find(sku => sku.id === po.skuId)!.pack.capacityUnits), 0n)
  const commands: Command[] = []
  const hrms = state.hrmsState?.companies.find(company => company.companyId === player.id)
  const staffing = content.operations?.hrms
  const day = (state.round - 1) * 7 + 1
  for (const role of content.roles) {
    const rule = staffing?.staffingRules.find(row => row.role === role.role)
    if (staffing && !hrms) continue
    const readyDay = day + (rule?.hireDelayDays ?? 7)
    if (readyDay > 364) continue
    const groups = player.workforce.filter(group => group.role === role.role)
    const total = groups.reduce((sum, group) => sum + group.headcount, 0)
    const local = hrms?.groups.filter(group => group.role === role.role && group.regionId === player.regionId)
    const projected = local?.map(group => ({ ...group })) ?? []
    let remainder = hrms?.advanced?.churnRemainders.find(row => row.role === role.role && row.regionId === player.regionId)?.remainder ?? 0
    let departures = 0
    // shortcut: base churn is a conservative forecast; model funded retention if this policy starts buying it.
    for (let weekDay = day; weekDay < readyDay; weekDay += 7) {
      const active = projected.filter(group => group.payrollFromDay <= weekDay)
      const count = active.reduce((sum, group) => sum + group.headcount, 0)
      const accrued = count * (staffing?.advancedContent.churnBpsByRole[role.role] ?? 0) + remainder
      let leaving = Math.floor(accrued / 10_000)
      remainder = count ? accrued % 10_000 : 0
      departures += leaving
      for (const group of active) {
        const take = Math.min(leaving, group.headcount)
        group.headcount -= take
        leaving -= take
      }
    }
    const region = content.regions.find(row => row.id === player.regionId)!
    const wage = hrms?.wagePolicies.find(row => row.regionId === player.regionId && row.role === role.role)?.weeklyVnd
      ?? region.baseWeeklyWageVndByRole?.[role.role] ?? role.baseWeeklyWageVnd
    const perHead = BigInt(rule?.hireCostPerHeadVnd ?? 0) + 2n * BigInt(wage)
    const room = (staffing?.regionLimits.find(row => row.regionId === player.regionId && row.role === role.role)?.maxHeadcount
      ?? MAX_COMMAND_HEADCOUNT) - (local?.reduce((sum, group) => sum + group.headcount, 0) ?? total)
    const count = Math.min(Math.max(0, content.startingWorkforce[role.role] - total + departures),
      room, MAX_COMMAND_HEADCOUNT - total, cash <= 0n ? 0 : perHead ? Number(cash / perHead) : MAX_COMMAND_HEADCOUNT)
    if (count <= 0) continue
    commands.push({ type: 'HIRE', role: role.role, count })
    cash -= BigInt(count) * perHead
  }

  const plans = content.skus.filter(sku => sku.categoryId === player.categoryId).flatMap(sku => {
    const stock = lots.filter(lot => lot.skuId === sku.id).reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
    const arrivals = orders.filter(po => po.skuId === sku.id)
    const pending = arrivals.reduce((sum, po) => sum + BigInt(po.qty), 0n)
    const opening = content.startingInventory.filter(lot => lot.skuId === sku.id).reduce((sum, lot) => sum + BigInt(lot.qty), 0n)
    // Market-unmet days do not measure own availability; use observable sell-out and outstanding requests.
    const estimate = (report?.clusterSku.filter(row => row.skuId === sku.id).reduce((sum, row) => sum + BigInt(row.shelfSold), 0n) ?? 0n)
      + requests.filter(order => order.skuId === sku.id).reduce((sum, order) => sum + BigInt(order.remainingQty), 0n)
    // Only one previous week is supplied; a zero week falls back to opening stock so ordering recovers.
    const fallback = estimate || opening
    // R34 §1: demand is in sale packs; standardUnits counts consumption units per pack, not a pack floor.
    const demand = fallback > 1n ? fallback : 1n
    const units = BigInt(sku.pack.capacityUnits)
    const offers = content.suppliers.flatMap(supplier => supplier.offers.filter(offer => offer.skuId === sku.id).map(offer => {
      const affordable = cash <= 0n ? 0n : offer.unitCostVnd === 0 ? BigInt(MAX_COMMAND_QTY) : cash / BigInt(offer.unitCostVnd)
      const space = capacity > 0n ? capacity / units : 0n
      const cap = Number([BigInt(MAX_COMMAND_QTY), affordable, space].reduce((a, b) => a < b ? a : b))
      return { supplierId: supplier.id, ...offer, cap }
    })).filter(offer => offer.cap >= offer.moq)
    const timely = offers.filter(offer => {
      let available = stock
      // Arrivals precede daily demand; a later PO cannot erase an earlier gap before the new offer arrives.
      for (let elapsed = 0; elapsed < offer.leadTimeDays; elapsed++) {
        available += arrivals.filter(po => Math.max(0, po.etaDay - day) === elapsed).reduce((sum, po) => sum + BigInt(po.qty), 0n)
        if (available * 7n < demand * BigInt(elapsed + 1)) return false
      }
      return true
    })
    const selected = (timely.length ? timely.sort((a, b) => a.unitCostVnd - b.unitCostVnd || a.leadTimeDays - b.leadTimeDays || a.supplierId.localeCompare(b.supplierId))
      : offers.sort((a, b) => a.leadTimeDays - b.leadTimeDays || a.unitCostVnd - b.unitCostVnd || a.supplierId.localeCompare(b.supplierId)))[0]
    if (!selected) return []
    // shortcut: the target still nets all pending stock; add bridge sizing only in a separately measured treatment.
    const target = (demand * BigInt(selected.leadTimeDays + 7 + coverDays) + 6n) / 7n - stock - pending
    if (target <= 0n) return []
    const moq = BigInt(selected.moq)
    const batches = (target + moq - 1n) / moq
    const maxBatches = BigInt(Math.floor(selected.cap / selected.moq))
    return [{ skuId: sku.id, selected, demand, units, moq, cost: BigInt(selected.unitCostVnd),
      target: (batches < maxBatches ? batches : maxBatches) * moq, qty: 0n, fraction: 0n }]
  })

  let remaining = plans.slice()
  while (remaining.length) {
    const unitWeight = remaining.reduce((sum, plan) => sum + plan.demand * plan.units, 0n)
    const costWeight = remaining.reduce((sum, plan) => sum + plan.demand * plan.cost, 0n)
    const cashBound = costWeight > 0n && cash * unitWeight < capacity * costWeight
    const numerator = cashBound ? cash : capacity
    const denominator = cashBound ? costWeight : unitWeight
    const capped = remaining.filter(plan => plan.target * denominator <= numerator * plan.demand)
    if (capped.length) {
      for (const plan of capped) {
        plan.qty = plan.target
        capacity -= plan.qty * plan.units
        cash -= plan.qty * plan.cost
      }
      remaining = remaining.filter(plan => !capped.includes(plan))
      continue
    }
    for (const plan of remaining) {
      const share = numerator * plan.demand
      plan.qty = share / (denominator * plan.moq) * plan.moq
      plan.fraction = share % (denominator * plan.moq)
      capacity -= plan.qty * plan.units
      cash -= plan.qty * plan.cost
    }
    // Largest fractional MOQ first; stable catalogue order breaks ties without starving later SKUs.
    remaining.sort((a, b) => {
      const difference = b.fraction * a.moq - a.fraction * b.moq
      return difference > 0n ? 1 : difference < 0n ? -1 : 0
    })
    for (const plan of remaining) {
      if (plan.qty + plan.moq <= plan.target && plan.moq * plan.units <= capacity && plan.moq * plan.cost <= cash) {
        plan.qty += plan.moq
        capacity -= plan.moq * plan.units
        cash -= plan.moq * plan.cost
      }
    }
    break
  }
  for (const plan of plans) {
    if (plan.qty >= plan.moq) commands.push({ type: 'PLACE_PO', supplierId: plan.selected.supplierId, skuId: plan.skuId, qty: Number(plan.qty) })
  }
  return commands
}
