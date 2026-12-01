import { describe, expect, it } from 'vitest'
import { anPhuM1 } from '@tc/content'
import { ContentSchema, fixtureContentMini, fixtureInventoryCase, type Effect, type MatchConfig } from '@tc/contracts'
import { createInitialState, startMatch, resolveWeek, validateCommands } from '../src/index.ts'
import { buildAlerts } from '../src/alerts.ts'

// Pin the concurrently tuned parameters so the pre-wiring golden remains reproducible.
const content = ContentSchema.parse({ ...anPhuM1, cohorts: anPhuM1.cohorts.map(cohort => ({ ...cohort,
  priceSensitivityByCategoryBps: cohort.regionId === 'industrial' ? { C06: 200000 } : { C01: 30000, C06: 200000 },
})), market: { ...anPhuM1.market!, localSupply: anPhuM1.market!.localSupply.map(row => ({ ...row, priceBps: 8000 })) } })
const config: MatchConfig = { matchId: 'events-golden', seed: 1, contentVersion: content.contentVersion, weeks: 12, prepareSeconds: 30, mode: 'STANDARD_PVE' }
const initial = () => startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
  [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30000)

const miniConfig: MatchConfig = { ...fixtureInventoryCase.config, events: 'on', startWeekOfYear: 1 }
const miniState = () => {
  const state = structuredClone(fixtureInventoryCase.state)
  state.companies[0].partnerOutletIds = []
  return state
}
const seasonalContent = (effects: Effect[]) => ContentSchema.parse({ ...fixtureContentMini,
  seasons: [{ id: 'season', name: 'Season', fromWeek: 1, toWeek: 12,
    scope: { regionIds: ['industrial'], categoryIds: ['C07'] }, effects }],
})
const posted = (result: ReturnType<typeof resolveWeek>, account: string) => result.ledger.flatMap(item => item.lines)
  .filter(line => line.account === account).reduce((sum, line) => sum + line.debit - line.credit, 0)

describe('events runner wiring', () => {
  it.each(['logit-v1', 'logit-v2'])('ERROR events-off-golden %s seed=1 week=1', marketModel => {
    const result = resolveWeek(initial(), [], { ...config, marketModel }, content)
    expect(result.stateHash).toBe(marketModel === 'logit-v1' ? '06a6c3f1' : '4ae366dc')
    expect(resolveWeek(initial(), [], { ...config, marketModel, events: 'off', startWeekOfYear: 48 }, content).stateHash).toBe(result.stateHash)
  })

  it.each(['logit-v1', 'logit-v2'])('ERROR neutral-events-off-golden %s seed=1 week=1', marketModel => {
    const result = resolveWeek(initial(), [], { ...config, marketModel, capacityRule: 'neutral' }, content)
    expect(result.stateHash).toBe(marketModel === 'logit-v1' ? '2d7c04d9' : '47f3b094')
    expect(resolveWeek(initial(), [], { ...config, marketModel, capacityRule: 'neutral', events: 'off', startWeekOfYear: 48 }, content).stateHash).toBe(result.stateHash)
  })

  it('ERROR supplier-cost-reservation seed=1 week=1', () => {
    const state = miniState(), modified = seasonalContent([{ target: 'supplierCost', bps: 15000 }])
    const command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 } as const
    const wages = state.companies[0].workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0)
    state.companies[0].cash = wages + 140000
    expect(validateCommands(state, 'company_player', [command, command], modified).accepted).toHaveLength(2)
    const validation = validateCommands(state, 'company_player', [command, command], modified, miniConfig)
    expect(validation.accepted).toHaveLength(1)
    expect(validation.rejected).toHaveLength(1)
    expect(validation.rejected[0].reason).toContain('70000 VND')
    const result = resolveWeek(state, validation.accepted, miniConfig, modified)
    expect(posted(result, 'inventory') + posted(result, 'cogs')).toBe(105000)
    expect(result.state.inventoryLots.some(lot => lot.unitCostVnd === 10500)).toBe(true)
  })

  it('ERROR supplier-placement-fixed-cost-and-lead seed=1 week=1', () => {
    const modified = seasonalContent([{ target: 'supplierCost', bps: 15000 }, { target: 'leadTime', bps: 15000 }])
    modified.suppliers[0].offers[0].leadTimeDays = 5
    const result = resolveWeek(miniState(), [{ companyId: 'company_player', command: {
      type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10,
    } }], miniConfig, modified)
    expect(result.state.purchaseOrders[0]).toMatchObject({ unitCostVnd: 10500, placedDay: 1, etaDay: 9 })
    const next = resolveWeek({ ...result.state, round: 2, phase: 'PREPARE', phaseDeadline: 30000 }, [],
      { ...miniConfig, events: 'off' }, modified)
    expect(next.state.purchaseOrders).toEqual([])
    expect(next.state.inventoryLots.some(lot => lot.unitCostVnd === 10500)).toBe(true)
    expect(next.ledger.some(item => item.cause === 'Nhận hàng nhà cung cấp')).toBe(true)
  })

  it('ERROR lead-minimum-one-day seed=1 week=1', () => {
    const modified = seasonalContent([{ target: 'leadTime', bps: 5000 }])
    modified.suppliers[0].offers[0].leadTimeDays = 0
    const command = { companyId: 'company_player', command: {
      type: 'PLACE_PO' as const, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10,
    } }
    const result = resolveWeek(miniState(), [command], miniConfig, modified)
    expect(result.ledger.find(item => item.cause === 'Nhận hàng nhà cung cấp')?.day).toBe(2)
  })

  it.each(['logit-v1', 'logit-v2'])('ERROR runner-demand-%s seed=1 week=1', marketModel => {
    const modified = seasonalContent([{ target: 'demand', bps: 15000 }])
    modified.cohorts[0].weeklyEnvelopeVnd.C07 = 24000
    const before = resolveWeek(miniState(), [], { ...fixtureInventoryCase.config, marketModel }, modified)
    const after = resolveWeek(miniState(), [], { ...miniConfig, marketModel }, modified)
    expect(before.report.clusterSku[0].shelfSold).toBe(40)
    expect(after.report.clusterSku[0].shelfSold).toBe(60)
  })

  it('ERROR modified-po-overflow seed=1 week=1', () => {
    const modified = seasonalContent([{ target: 'supplierCost', bps: 20000 }])
    modified.suppliers[0].offers[0].unitCostVnd = Number.MAX_SAFE_INTEGER
    const command = { type: 'PLACE_PO' as const, supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }
    expect(validateCommands(miniState(), 'company_player', [command], modified, miniConfig).rejected[0].reason).toContain('quá lớn')
    expect(() => resolveWeek(miniState(), [{ companyId: 'company_player', command }], miniConfig, modified)).toThrow('overflow')
  })

  it('ERROR logistics-rate seed=1 week=1', () => {
    const modified = seasonalContent([{ target: 'logistics', bps: 15000 }])
    const before = resolveWeek(miniState(), [], fixtureInventoryCase.config, modified)
    const after = resolveWeek(miniState(), [], miniConfig, modified)
    expect(after.report.clusterSku[0].delivered).toBe(before.report.clusterSku[0].delivered)
    expect(posted(after, 'logistics')).toBe(60 * 450)
    expect(posted(before, 'logistics')).toBe(60 * 300)
  })

  it.each(['sales', 'warehouse'] as const)('ERROR delivery-capacity-%s seed=1 week=1', role => {
    const modified = seasonalContent([{ target: 'deliveryCapacity', bps: 5000 }])
    const state = miniState()
    const group = state.companies[0].workforce.find(group => group.role === role)!
    group.headcount = 1
    modified.roles.find(item => item.role === role)!.dailyCapacity = role === 'sales' ? 1 : 20
    state.gtOrders[0].deliveryDay = 7
    const before = resolveWeek(state, [], fixtureInventoryCase.config, modified)
    const after = resolveWeek(state, [], miniConfig, modified)
    expect(before.report.clusterSku[0].delivered).toBe(role === 'sales' ? 60 : 20)
    expect(after.report.clusterSku.reduce((sum, row) => sum + row.delivered, 0)).toBe(role === 'sales' ? 0 : 10)
  })

  it('ERROR current-event-news-and-alerts-without-future-leak seed=1 week=4', () => {
    const modified = ContentSchema.parse({ ...fixtureContentMini,
      events: [{ id: 'event', name: 'Event', newsText: 'Market changed', scope: { regionIds: ['industrial'], categoryIds: ['C07'] },
        weight: 1, phases: [{ weeks: 1, effects: [{ target: 'demand', bps: 15000 }] }] }],
      eventRules: { firstWeek: 4, gapWeeks: { min: 3, max: 3 }, warningAccuracyBps: 10000 },
    })
    const state = { ...miniState(), round: 4 }
    const result = resolveWeek(state, [], miniConfig, modified)
    expect(result.report.marketNews).toContainEqual(expect.objectContaining({ kind: 'EVENT', id: 'event' }))
    expect(result.report.alerts).toContainEqual(expect.objectContaining({ kind: 'MARKET_EVENT', message: 'Market changed' }))
    expect(result.report.alerts.length).toBeLessThanOrEqual(3)
    expect(result.state).not.toHaveProperty('schedule')
    const early = resolveWeek({ ...state, round: 2 }, [], miniConfig, modified)
    expect(early.report.marketNews).toEqual([])
    expect(resolveWeek(state, [], miniConfig, modified)).toEqual(result)
    const ended = resolveWeek({ ...state, round: 5 }, [], miniConfig, modified)
    expect(ended.report.marketNews).toEqual([])
    const wrongScope = structuredClone(modified)
    wrongScope.events![0].scope.categoryIds = []
    expect(resolveWeek(state, [], miniConfig, wrongScope).report.alerts.some(alert => alert.kind === 'MARKET_EVENT')).toBe(false)
  })

  it('ERROR market-event-priority-and-scope seed=1 week=4', () => {
    const state = miniState()
    const news = { kind: 'EVENT' as const, id: 'event', name: 'Event', text: 'Market changed',
      regionIds: ['industrial'], categoryIds: ['C07'], weeksLeft: 1 }
    const input = { state, content: fixtureContentMini, companyId: 'company_player', day: 7,
      clusterSku: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', delivered: 100, shelfSold: 100, warehouseStock: 0, shelfStock: 0, stockoutDays: 3 }],
      activity: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', requestedPacks: 100, deliveryLimitedPacks: 50, capacityLimitedPacks: 50, stockoutOutletCount: 1 }],
      wageShortfall: 100, marketEvents: [news] }
    expect(buildAlerts(input).map(alert => alert.kind)).toEqual(['CASH_SHORTFALL', 'STOCKOUT', 'MARKET_EVENT'])
    expect(buildAlerts({ ...input, marketEvents: [{ ...news, regionIds: ['other'] }] }).some(alert => alert.kind === 'MARKET_EVENT')).toBe(false)
    expect(buildAlerts({ ...input, marketEvents: [{ ...news, kind: 'WARNING' }] }).some(alert => alert.kind === 'MARKET_EVENT')).toBe(false)
  })
})
