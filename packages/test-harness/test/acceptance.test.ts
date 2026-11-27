import { describe, expect, it } from 'vitest'
import { ContentSchema, MatchStateSchema, fixtureContentMini, fixtureInventoryCase, type Command } from '@tc/contracts'
import { loadContent } from '@tc/content'
import { resolveWeek, validateCommands } from '@tc/sim-core'
import { matchConfig, playerCommands, runMatch } from '../src/match.ts'

const content = loadContent('an-phu-m1')

describe('GDD §12.3', () => {
  it('ERROR setup seed=1 week=1: An Phú industrial/noodles shares customers and shelves with an NPC', () => {
    const result = runMatch({ seed: 1, weeks: 1, content })
    const state = result.states[0]
    expect(content.regions.filter(region => region.open)).toHaveLength(2)
    expect(state.companies.map(company => company.profile)).toEqual(['PLAYER', 'COST_LEADER', 'COVERAGE_BUILDER', 'DIGITAL_OPTIMIZER'])
    const [player, rival] = state.companies
    expect([player.regionId, player.categoryId]).toEqual(['industrial', 'C07'])
    expect([rival.regionId, rival.categoryId]).toEqual(['industrial', 'C07'])
    expect(rival.partnerOutletIds).toEqual(player.partnerOutletIds)
    expect(result.reports[0].clusterSku.some(row => row.delivered > 0 && row.shelfSold > 0)).toBe(true)
  })

  it('ERROR delivery-limit seed=1 week=1: identical starts differ by exactly the valid delivery amount', () => {
    const state = structuredClone(runMatch({ seed: 1, weeks: 1, content }).states[0])
    const player = state.companies[0]
    const sku = content.skus.find(sku => sku.id === 'c07_noodle_cup')!
    const outlet = content.outlets.find(outlet => outlet.id === player.partnerOutletIds[0])!
    player.partnerOutletIds = [outlet.id]
    // Isolate one delivery day so a daily cap cannot be recovered on a later day.
    for (const group of player.workforce) group.effectiveDay = 7
    state.gtOrders = [{ id: 'acceptance_order', companyId: player.id, outletId: outlet.id, clusterId: outlet.clusterId,
      skuId: sku.id, qty: 100, remainingQty: 100, wholesalePriceVnd: sku.wholesalePriceVnd, shelfPriceVnd: sku.shelfPriceVnd,
      orderedDay: 0, deliveryDay: 7, receivableDays: outlet.receivableDays }]
    MatchStateSchema.parse(state)
    const before = structuredClone(state)
    const resolve = (limit: number) => {
      const command: Command = { type: 'SET_GT_DELIVERY_LIMIT', clusterId: outlet.clusterId, skuId: sku.id, maxPacksPerDay: limit }
      const validation = validateCommands(state, player.id, [command], content)
      expect(validation.rejected).toEqual([])
      expect(validation.accepted).toEqual([{ companyId: player.id, command }])
      return resolveWeek(state, validation.accepted, matchConfig(1, content), content)
    }
    const low = resolve(40), high = resolve(60)
    const lowRow = low.report.clusterSku.find(row => row.clusterId === outlet.clusterId && row.skuId === sku.id)!
    const highRow = high.report.clusterSku.find(row => row.clusterId === outlet.clusterId && row.skuId === sku.id)!
    expect(lowRow).toMatchObject({ delivered: 40, shelfSold: 40, shelfStock: 0 })
    expect(highRow).toMatchObject({ delivered: 60, shelfSold: 60, shelfStock: 0 })
    expect(lowRow.warehouseStock - highRow.warehouseStock).toBe(20)
    expect(high.report.revenue - low.report.revenue).toBe(20 * sku.wholesalePriceVnd)
    expect(high.report.shelfValueSold - low.report.shelfValueSold).toBe(20 * sku.shelfPriceVnd)
    for (const result of [low, high]) {
      expect(result.report.cashCollected).toBe(0)
      expect(result.report.receivablesOpen).toBe(result.report.revenue)
    }
    expect(high.report.kpi.marketShareBps!).toBeGreaterThan(low.report.kpi.marketShareBps!)
    const zero = resolve(0).report
    expect(zero.clusterSku.find(row => row.clusterId === outlet.clusterId && row.skuId === sku.id)?.delivered ?? 0).toBe(0)
    expect(zero.revenue).toBe(low.report.revenue - 40 * sku.wholesalePriceVnd)
    expect(resolve(60)).toEqual(high)
    expect(state).toEqual(before)
  })

  it('ERROR inventory-reference seed=1 week=1: 100 → deliver 60 → sell 40', () => {
    const { config, companyId, expected } = fixtureInventoryCase
    const state = structuredClone(fixtureInventoryCase.state)
    // The reference case has only its existing commitment, not autonomous follow-up orders.
    state.companies[0].partnerOutletIds = []
    const validation = validateCommands(state, companyId, [], fixtureContentMini)
    expect(validation.rejected).toEqual([])
    const result = resolveWeek(state, validation.accepted, config, fixtureContentMini)
    expect(result.report.clusterSku).toEqual([expect.objectContaining({ delivered: expected.delivered, shelfSold: expected.shelfSold,
      warehouseStock: expected.warehouseStock, shelfStock: expected.shelfStock })])
    expect(result.report).toMatchObject({ revenue: expected.revenue, shelfValueSold: expected.shelfValueSold,
      cashCollected: expected.cashCollected, receivablesOpen: expected.receivablesOpen })
    expect(resolveWeek(state, validation.accepted, config, fixtureContentMini)).toEqual(result)
  })
})

describe('scripted player and input boundary', () => {
  it('ERROR player-policy seed=1 week=2: buys below seven-day cover without changing defaults or double-ordering', () => {
    const result = runMatch({ seed: 1, weeks: 1, content })
    const initial = result.states[0], next = result.states[1]
    // Opening stock is 7 days of cover (< 10), so week 1 already orders every SKU up to 10 days.
    const first = playerCommands(initial, content)
    expect(first.length).toBeGreaterThan(0)
    const commands = playerCommands(next, content, result.reports[0])
    expect(commands.length).toBeGreaterThan(0)
    for (const list of [first, commands]) expect(list.every(command => command.type === 'PLACE_PO')).toBe(true)
    expect(validateCommands({ ...next, round: 2, phase: 'PREPARE', phaseDeadline: 60_000 }, 'player', commands, content).rejected).toEqual([])
    const stocked = structuredClone(initial)
    // Same stock plus the orders already open: cover is now >= 10 days, so no double-ordering.
    first.forEach((command, i) => {
      if (command.type !== 'PLACE_PO') throw new Error('ERROR player-policy seed=1 week=2')
      stocked.purchaseOrders.push({ id: `pending${i}`, companyId: 'player', supplierId: command.supplierId, skuId: command.skuId,
        qty: command.qty, unitCostVnd: 7000, placedDay: 1, etaDay: 4, payableId: null })
    })
    expect(playerCommands(stocked, content)).toEqual([])
    stocked.purchaseOrders = []
    stocked.companies[0].cash = 0
    expect(playerCommands(stocked, content)).toEqual([])
    stocked.companies[0].cash = 500_000_000
    stocked.companies[0].warehouseCapacityUnits = 0
    expect(playerCommands(stocked, content)).toEqual([])
  })

  it('rejects invalid seeds, week counts and content before simulating', () => {
    for (const seed of [-1, 0x1_0000_0000, 1.5, NaN]) expect(() => runMatch({ seed, weeks: 1, content })).toThrow()
    for (const weeks of [0, 13, 1.5]) expect(() => runMatch({ seed: 1, weeks, content })).toThrow()
    expect(() => runMatch({ seed: 1, weeks: 1, content: { ...content, startingCashVnd: -1 } })).toThrow()
    expect(ContentSchema.safeParse(content).success).toBe(true)
  })
})
