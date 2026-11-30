import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { WeeklyReportSchema, type MatchConfig } from '@tc/contracts'
import { createInitialState, startMatch, resolveWeek, makeResolveWeek, marketModels, type ShelfSale } from '../src/index.ts'
import { matchConfig, runMatch } from '../../test-harness/src/match.ts'

const content = loadContent('an-phu-m1')
const label = 'ERROR per-company-reports seed=1 week=1'
const config: MatchConfig = { matchId: 'per-company-reports', contentVersion: content.contentVersion,
  seed: 1, weeks: 12, prepareSeconds: 30, mode: 'PVP', marketModel: 'logit-v2' }
const seats = [
  { id: 'cost_leader', name: 'NPC', profile: 'COST_LEADER' as const },
  { id: 'z_human', name: 'First human', profile: 'PLAYER' as const },
  { id: 'digital_optimizer', name: 'Other NPC', profile: 'DIGITAL_OPTIMIZER' as const },
  { id: 'a_human', name: 'Second human', profile: 'PLAYER' as const },
]
const picks = seats.map((seat, index) => ({ companyId: seat.id,
  regionId: index === 3 ? 'residential' : 'industrial', categoryId: index === 3 ? 'C01' : 'C07' }))
const setup = () => {
  const state = startMatch(createInitialState(config, content, seats), picks, content, 30_000)
  for (const [index, company] of state.companies.filter(company => company.profile === 'PLAYER').entries()) {
    const amount = (index + 1) * 12_345
    state.receivables.push({ id: `old_ar_${company.id}`, companyId: company.id, outletId: company.partnerOutletIds[0],
      invoiceId: `old_invoice_${company.id}`, amountVnd: amount, outstandingVnd: amount, dueDay: 1 })
    const balances = state.ledgerBalances.find(row => row.companyId === company.id)!.balances
    balances.receivable += amount
    balances.equity -= amount
  }
  return state
}

it('ERROR per-company-reports seed=1 week=2: preserves the PvE golden states, ledger and reports', () => {
  const match = runMatch({ seed: 1, weeks: 2, content, model: 'logit-v2' })
  // Hash identity vs before T90 is guarded by the conformance goldens in test-harness.
  for (let week = 1; week <= 2; week++) {
    const result = resolveWeek({ ...match.states[week - 1], round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 },
      match.commands[week - 1], matchConfig(1, content), content)
    expect(result.reports, `ERROR per-company-reports seed=1 week=${week}`).toEqual([result.report])
    expect(result.report, `ERROR per-company-reports seed=1 week=${week}`).toEqual(match.reports[week - 1])
    expect(result.stateHash, `ERROR per-company-reports seed=1 week=${week}`).toBe(match.stateHashes[week - 1])
  }
})

it(`${label}: resolves once and isolates each human's economics, stock and receivables`, () => {
  const input = setup()
  input.companies[3].workforce[0].weeklyWageVnd *= 2
  const before = structuredClone(input)
  const sales: ShelfSale[] = []
  let sellCalls = 0, reorderCalls = 0
  const model = marketModels['logit-v2']
  const result = makeResolveWeek({ 'logit-v2': { ...model,
    sellOutDay: input => {
      sellCalls++
      const result = model.sellOutDay(input)
      sales.push(...result.sales)
      return result
    },
    outletReorderDay: input => { reorderCalls++; return model.outletReorderDay(input) },
  } })(input, [], config, content)
  expect(input, label).toEqual(before)
  expect([sellCalls, reorderCalls], label).toEqual([7, 7])
  expect(result.reports!.map(report => report.companyId), label).toEqual(['z_human', 'a_human'])
  expect(result.report, label).toBe(result.reports![0])
  const { state, ledger } = result, reports = result.reports!
  expect(reports[0].kpi.cash, label).not.toBe(reports[1].kpi.cash)
  expect(reports[0].wages, label).not.toBe(reports[1].wages)
  expect(reports.map(report => report.cashCollected), label).toEqual([12_345, 24_690])
  for (const report of reports) {
    const company = state.companies.find(company => company.id === report.companyId)!
    const other = reports.find(other => other.companyId !== report.companyId)!
    const ownReceivables = state.receivables.filter(row => row.companyId === company.id)
    const ownLines = ledger.filter(entry => entry.companyId === company.id).flatMap(entry => entry.lines)
    expect(WeeklyReportSchema.safeParse(report).success, label).toBe(true)
    expect(report.kpi.cash, label).toBe(company.cash)
    expect(report.revenue, label).toBe(ownLines.filter(line => line.account === 'revenue').reduce((sum, line) => sum + line.credit - line.debit, 0))
    expect(report.kpi.profitLastWeek, label).toBe(ownLines.filter(line => ['revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance'].includes(line.account))
      .reduce((sum, line) => sum + line.credit - line.debit, 0))
    expect(report.wages, label).toBe(company.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0))
    expect(report.shelfValueSold, label).toBe(sales.filter(sale => sale.supplierCompanyId === company.id).reduce((sum, sale) => sum + sale.shelfValueVnd, 0))
    expect(report.receivablesOpen, label).toBe(ownReceivables.reduce((sum, row) => sum + row.outstandingVnd, 0))
    expect(report.receivablesOpen, label).toBeGreaterThan(0)
    expect(report.receivablesOpen, label).toBeLessThan(state.receivables.reduce((sum, row) => sum + row.outstandingVnd, 0))
    expect(ownReceivables.every(row => company.partnerOutletIds.includes(row.outletId)), label).toBe(true)
    expect(report.clusterSku.length, label).toBeGreaterThan(0)
    const otherKeys = new Set(other.clusterSku.map(row => `${row.clusterId}|${row.skuId}`))
    for (const row of report.clusterSku) {
      expect(otherKeys.has(`${row.clusterId}|${row.skuId}`), label).toBe(false)
      expect(content.clusters.find(cluster => cluster.id === row.clusterId)?.regionId, label).toBe(company.regionId)
      expect(content.skus.find(sku => sku.id === row.skuId)?.categoryId, label).toBe(company.categoryId)
      expect(row.warehouseStock, label).toBe(state.inventoryLots.filter(lot => lot.location.kind === 'WAREHOUSE'
        && lot.location.companyId === company.id && lot.skuId === row.skuId).reduce((sum, lot) => sum + lot.qty, 0))
      expect(row.shelfStock, label).toBe(state.inventoryLots.filter(lot => lot.location.kind === 'SHELF'
        && lot.supplierCompanyId === company.id && lot.skuId === row.skuId
        && content.outlets.some(outlet => lot.location.kind === 'SHELF' && outlet.id === lot.location.outletId && outlet.clusterId === row.clusterId))
        .reduce((sum, lot) => sum + lot.qty, 0))
    }
    expect(report.competitors, label).toEqual(state.publicSignals.filter(signal => signal.companyId !== company.id))
    const perspective = structuredClone(input)
    for (const company of perspective.companies) if (company.profile === 'PLAYER' && company.id !== report.companyId) company.profile = 'COST_LEADER'
    const single = resolveWeek(perspective, [], config, content)
    expect(report, label).toEqual(single.report)
    expect(single.reports, label).toEqual([single.report])
    expect(single.ledger, label).toEqual(ledger)
  }
})

// shortcut: DELIVERY_LIMIT and CAPACITY need week-1 GT orders, which arrive with T82 (opening orders); re-add them to this list when T82 merges.
it.each(['STOCKOUT', 'CASH_SHORTFALL'] as const)(`${label}: keeps %s activity private to the second human`, kind => {
  const input = setup()
  const target = input.companies[3]
  const orders = input.gtOrders.filter(order => order.companyId === target.id)
  input.gtOrders = kind === 'STOCKOUT' || kind === 'CASH_SHORTFALL' ? [] : orders
  if (kind === 'DELIVERY_LIMIT') for (const order of orders) {
    if (!target.policies.deliveryLimits.some(limit => limit.clusterId === order.clusterId && limit.skuId === order.skuId)) {
      target.policies.deliveryLimits.push({ clusterId: order.clusterId, skuId: order.skuId, maxPacksPerDay: 0 })
    }
  }
  if (kind === 'CAPACITY') target.workforce.find(group => group.role === 'sales')!.headcount = 0
  if (kind === 'CASH_SHORTFALL') {
    const balances = input.ledgerBalances.find(row => row.companyId === target.id)!.balances
    balances.equity += target.cash
    balances.cash = target.cash = 0
  }
  const stock = input.inventoryLots.find(lot => lot.owner.kind === 'COMPANY' && lot.owner.companyId === target.id)!
  const clusterId = content.outlets.find(outlet => outlet.id === target.partnerOutletIds[0])!.clusterId
  if (kind === 'STOCKOUT') for (const outletId of target.partnerOutletIds.slice(0, 2)) {
    input.inventoryLots.push({ ...stock, id: `empty_${outletId}`, qty: 0, owner: { kind: 'OUTLET', outletId },
      location: { kind: 'SHELF', outletId }, supplierCompanyId: target.id })
  }
  const result = makeResolveWeek({ 'logit-v2': { ...marketModels['logit-v2'],
    sellOutDay: () => ({ sales: [], carry: {}, unmet: kind === 'STOCKOUT'
      ? (['LOST', 'DEFERRED'] as const).map(branch => ({ clusterId, skuId: stock.skuId, qty: 1, branch })) : [] }),
    outletReorderDay: () => [],
  } })(input, [], config, content)
  const [first, second] = result.reports!
  expect(first.alerts.some(alert => alert.kind === kind), label).toBe(false)
  expect(second.alerts.some(alert => alert.kind === kind), label).toBe(true)
  if (kind === 'STOCKOUT') {
    expect(second.clusterSku.map(row => row.stockoutDays), label).toEqual([7])
    expect(second.alerts.find(alert => alert.kind === kind)?.message, label).toContain('2 tạp hóa')
    expect(first.clusterSku, label).toEqual([])
  }
  if (kind === 'CASH_SHORTFALL') {
    expect(second.wages, label).toBe(24_690)
    expect(first.wages, label).toBeGreaterThan(second.wages)
  }
})

it(`${label}: returns eight private reports with seven public rivals each`, () => {
  const humans = Array.from({ length: 8 }, (_, index) => ({ id: `human_${index}`, name: `Human ${index}`, profile: 'PLAYER' as const }))
  // shortcut: combine validated groups while createInitialState caps four seats; remove when setup supports eight.
  const initial = createInitialState(config, content, humans.slice(0, 4))
  const rest = createInitialState(config, content, humans.slice(4))
  initial.companies.push(...rest.companies)
  initial.ledgerBalances.push(...rest.ledgerBalances)
  const input = startMatch(initial, humans.map((company, index) => ({ companyId: company.id,
    regionId: index < 4 ? 'industrial' : 'residential', categoryId: index % 2 ? 'C07' : 'C01' })), content, 30_000)
  const result = resolveWeek(input, [], config, content)
  expect(result.reports!.map(report => report.companyId), label).toEqual(humans.map(company => company.id))
  expect(result.report, label).toEqual(result.reports![0])
  for (const report of result.reports!) {
    expect(report.competitors, label).toHaveLength(7)
    expect(report.competitors, label).toEqual(result.state.publicSignals.filter(signal => signal.companyId !== report.companyId))
    expect(WeeklyReportSchema.safeParse(report).success, label).toBe(true)
  }
})
