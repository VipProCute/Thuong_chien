import { describe, expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { fixtureContentMini, fixtureInventoryCase, type InventoryLot, type MatchConfig, type MatchState, type WeeklyReport } from '@tc/contracts'
import { matchConfig, playerCommands, runMatch } from '../../test-harness/src/match.ts'
import { createInitialState, createRng, makeResolveWeek, marketModels, resolveWeek, roundCommands, setupPicks, startMatch } from '../src/index.ts'
import { shelvesSnapshot, valueVnd } from '../src/market/allocation.ts'

const content = loadContent('an-phu-m1')
const goldenV2 = ['a406d54e', '21559189', '20463404', '89dda0c5', 'd6bb34ed', 'a580df70', '8bed7ea3', 'e4def9f8', '485cd3e8', '2093ca9e', '7c1c40e3', '65461bff']
const noTrade = { ...marketModels['logit-v1'], sellOutDay: () => ({ sales: [], unmet: [], carry: {} }), outletReorderDay: () => [] }
// T207: seed 1, logit-v2, utility-v1, events on, start week 44, 52 weeks.
const golden52 = [
  '8869f497', 'b680efe1', '20088fed', 'aaed6465', '37d68940', 'de41e8b8', 'bec99e57', 'f3cbb781', '2b242c96', 'd418b126', '4b965f9d', '9db09488', '4ca1dd2b',
  '3a472916', 'f410ca7b', '6476d6b1', '3445a217', 'c4ce2aef', 'b4d10eda', '533c6380', '3a164da1', '1c385ed0', 'cd11ccc5', 'cf1d3235', '24354d56', 'e49b0898',
  '4eb1b666', '1f92fe89', '53bf970d', 'adbb0a69', '4a194f71', 'edb84340', '4061adf0', '10ab82b4', '8852d8e3', '7c8e6167', '59c2f00b', '55d6649b', '2877cbde',
  'a417cab0', '75d0c6f5', 'ae337166', '8651fa60', 'cdd2373f', 'e0809385', '102d8d95', 'c3c0a148', 'e8e18214', '59655381', '45b31ade', '09cab518', '98dc5a6e',
]

// The harness pins config.weeks to 12, so long matches mirror its loop with the stored duration.
function play(weeks: MatchConfig['weeks'], overrides: Partial<MatchConfig> = {}) {
  const config: MatchConfig = { ...matchConfig(1, content, 'logit-v2', 'utility-v1', 'on'), startWeekOfYear: 44, weeks, ...overrides }
  let state = createInitialState(config, content, [
    { id: 'player', name: 'Player', profile: 'PLAYER' }, { id: 'cost_leader', name: 'Cost leader', profile: 'COST_LEADER' },
    { id: 'coverage_builder', name: 'Coverage builder', profile: 'COVERAGE_BUILDER' }, { id: 'digital_optimizer', name: 'Digital optimizer', profile: 'DIGITAL_OPTIMIZER' },
  ])
  state = startMatch(state, setupPicks(state, config, content, { regionId: 'industrial', categoryId: 'C07' }), content, 30_000)
  const states: MatchState[] = [], hashes: string[] = []
  let report: WeeklyReport | undefined
  const start = performance.now()
  for (let week = 1; week <= weeks; week++) {
    state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
    const resolved = resolveWeek(state, roundCommands(state, config, content, playerCommands(state, content, report)), config, content)
    state = resolved.state; report = resolved.report
    states.push(state); hashes.push(resolved.stateHash)
  }
  return { config, states, hashes, elapsed: performance.now() - start }
}

describe('resolveWeek performance and indexed paths', () => {
  it('ERROR perf-logit-v2 seed=1 week=12: full match stays below 4 s with unchanged hashes', () => {
    // ~1.9 s alone, ~2.7 s inside the serial suite on this laptop; 4 s still catches a 2x regression
    const start = performance.now()
    const match = runMatch({ seed: 1, weeks: 12, content, model: 'logit-v2', capacityRule: 'company-order', priceMath: 'float', stateRules: null })
    const elapsed = performance.now() - start
    expect(elapsed, 'ERROR perf-logit-v2 seed=1 week=12').toBeLessThan(4000)
    goldenV2.forEach((hash, i) => expect(match.stateHashes[i], `ERROR perf-hash seed=1 week=${i + 1}`).toBe(hash))
    expect(match.stateHashes).toHaveLength(12)
  })

  it('ERROR perf-neutral-logit-v2 seed=1 week=12: integer math stays below 4 s with pinned hashes', () => {
    // T115 pins new-match state rules; the legacy performance case above keeps its original hashes.
    const golden = ['e7b4edd1', '64fa35fd', '6174f9d5', '2cf109a1', 'f040ca1d', 'e5f7a25d', '3f43600b', '74b8b2e2', '6b83631f', '610d2746', 'ec8bb374', '683410e5']
    const start = performance.now()
    const match = runMatch({ seed: 1, weeks: 12, content, model: 'logit-v2' })
    expect(performance.now() - start, 'ERROR perf-neutral-logit-v2 seed=1 week=12').toBeLessThan(4000)
    golden.forEach((hash, i) => expect(match.stateHashes[i], `ERROR perf-neutral-hash seed=1 week=${i + 1}`).toBe(hash))
    expect(match.stateHashes).toHaveLength(12)
  })

  it('ERROR duration-12 seed=1 week=12: the long-match loop replays the harness 12-week match exactly', () => {
    const harness = runMatch({ seed: 1, weeks: 12, content, model: 'logit-v2', npc: 'utility-v1', events: 'on' })
    // matchConfig draws seed 1's start week; reuse it so both runs share one calendar.
    const same = play(12, { startWeekOfYear: matchConfig(1, content, 'logit-v2', 'utility-v1', 'on').startWeekOfYear })
    expect(same.hashes, 'ERROR duration-12 seed=1 week=1..12').toEqual(harness.stateHashes)
    expect(same.states.map(state => state.phase).indexOf('FINISHED'), 'ERROR duration-12-finish seed=1 week=12').toBe(11)
  })

  it('ERROR duration-52 seed=1 week=52: terminates once, keeps state bounded, stays under 4x the 12-week budget', () => {
    const { config, states, hashes, elapsed } = play(52)
    const size = (week: number) => JSON.stringify(states[week - 1]).length
    console.log(`52-week match: ${Math.round(elapsed)} ms; state bytes week 12=${size(12)} week 26=${size(26)} week 52=${size(52)}`)
    expect(elapsed, 'ERROR perf-52 seed=1 week=52').toBeLessThan(4 * 4000)
    for (const week of [1, 12, 13, 26, 51]) expect(states[week - 1].phase, `ERROR duration-phase seed=1 week=${week}`).toBe('REPORT')
    expect(states[51].phase, 'ERROR duration-finish seed=1 week=52').toBe('FINISHED')
    expect(() => resolveWeek({ ...states[51], round: 53, phase: 'PREPARE', phaseDeadline: 1 }, [], config, content), 'ERROR duration-53 seed=1 week=53').toThrow('Invalid round configuration')
    for (const state of states) for (const rows of Object.values(state.companyHistory ?? {})) expect(rows.length, `ERROR history-bound seed=1 week=${state.round}`).toBeLessThanOrEqual(12)
    expect(Object.values(states[51].companyHistory!).map(rows => rows[0].round), 'ERROR history-window seed=1 week=52').toEqual([41, 41, 41, 41])
    expect(size(52), 'ERROR state-size seed=1 week=52').toBeLessThan(2 * size(12))
    golden52.forEach((hash, i) => expect(hashes[i], `ERROR perf-52-hash seed=1 week=${i + 1}`).toBe(hash))
    expect(hashes).toHaveLength(52)
  })

  it('ERROR duration-26 seed=1 week=26: a 26-week match finishes exactly at week 26', () => {
    const { states } = play(26)
    expect(states.map(state => state.phase).indexOf('FINISHED'), 'ERROR duration-26 seed=1 week=26').toBe(25)
    expect(states[12].phase, 'ERROR duration-26 seed=1 week=13').toBe('REPORT')
  })

  it('ERROR duration-rules seed=1 week=1: long matches require pruning state rules', () => {
    expect(() => play(52, { stateRules: undefined }), 'ERROR duration-rules seed=1 week=1').toThrow('require stateRules v2')
  })

  it('ERROR multiplication seed=1 week=1: validates operands, exact safe products and overflow', () => {
    for (const [qty, price] of [[Number.MAX_SAFE_INTEGER, 1], [3, 3_002_399_751_580_330], [0, Number.MAX_SAFE_INTEGER], [-0, 1]]) {
      expect(valueVnd(qty, price)).toBe(Number(BigInt(qty) * BigInt(price)))
    }
    expect(() => valueVnd(Number.MAX_SAFE_INTEGER, 2)).toThrow('overflow')
    for (const invalid of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => valueVnd(0, invalid)).toThrow()
      expect(() => valueVnd(invalid, 0)).toThrow()
    }
  })

  it('ERROR shelf-index seed=1 week=1: merges fragments, retains price variants and validates references', () => {
    const shelf = { outletId: 'gt_factory_01', skuId: 'noodle_cup', supplierCompanyId: 'company_player', qty: 2, shelfPriceVnd: 12000 }
    const cheaper = { ...shelf, shelfPriceVnd: 9000 }
    expect(shelvesSnapshot(fixtureContentMini, [cheaper, shelf, shelf])).toEqual([{ ...shelf, qty: 4 }, cheaper])
    expect(() => shelvesSnapshot(fixtureContentMini, [{ ...shelf, outletId: 'unknown' }])).toThrow('Unknown market shelf')
    expect(() => shelvesSnapshot(fixtureContentMini, [{ ...shelf, skuId: 'unknown' }])).toThrow('Unknown market shelf')
    expect(() => shelvesSnapshot(fixtureContentMini, [{ ...shelf, qty: Number.MAX_SAFE_INTEGER }, shelf])).toThrow()
  })

  it('ERROR batched-sales seed=1 week=1: repeated sales keep FEFO, lot order and next-day shelf price', () => {
    const input = structuredClone(fixtureInventoryCase.state)
    input.gtOrders = []
    const warehouse = input.inventoryLots[0]
    const shelf = (id: string, qty: number, expiryDay: number, shelfPriceVnd: number, outletId = 'gt_factory_01'): InventoryLot => ({
      ...warehouse, id, qty, expiryDay, shelfPriceVnd, owner: { kind: 'OUTLET', outletId }, location: { kind: 'SHELF', outletId }, supplierCompanyId: 'company_player',
    })
    input.inventoryLots = [warehouse, shelf('later', 3, 20, 12000), shelf('other', 2, 20, 11000, 'gt_factory_02'), shelf('first', 4, 10, 9000)]
    const observed: { day: number; qty: number; price: number }[] = []
    const resolve = makeResolveWeek({ 'logit-v1': { ...noTrade, sellOutDay: ({ day, shelves }) => {
      const stock = shelves.find(s => s.outletId === 'gt_factory_01')!
      observed.push({ day, qty: stock.qty, price: stock.shelfPriceVnd })
      return { sales: day === 1 ? [2, 3].map(qty => ({ outletId: stock.outletId, clusterId: 'factory_gate', skuId: stock.skuId, supplierCompanyId: stock.supplierCompanyId, qty, shelfValueVnd: qty * stock.shelfPriceVnd })) : [], unmet: [], carry: {} }
    } } })
    const result = resolve(input, [], fixtureInventoryCase.config, fixtureContentMini)
    expect(observed.slice(0, 2)).toEqual([{ day: 1, qty: 7, price: 9000 }, { day: 2, qty: 2, price: 12000 }])
    expect(result.state.inventoryLots.map(lot => [lot.id, lot.qty])).toEqual([[warehouse.id, warehouse.qty], ['later', 2], ['other', 2]])
    expect(input.inventoryLots.map(lot => lot.qty)).toEqual([100, 3, 2, 4])
    expect(resolve(input, [], fixtureInventoryCase.config, fixtureContentMini)).toEqual(result)
  })

  it.each([[700_000, 70], [10_000_000, 90]])('ERROR delivery-index seed=1 week=1: shares shelf room and credit %i across orders', (creditLimitVnd, delivered) => {
    const input = structuredClone(fixtureInventoryCase.state)
    const content = structuredClone(fixtureContentMini)
    content.outlets[0].shelfCapacityPacks = 90
    content.outlets[0].creditLimitVnd = creditLimitVnd
    input.companies[0].policies.deliveryLimits = []
    input.gtOrders[0].deliveryDay = 7
    input.gtOrders.push({ ...input.gtOrders[0], id: 'second_order' })
    const result = makeResolveWeek({ 'logit-v1': noTrade })(input, [], fixtureInventoryCase.config, content)
    expect(result.report.clusterSku[0].delivered).toBe(delivered)
    expect(result.state.receivables.map(ar => ar.amountVnd)).toEqual([600_000, (delivered - 60) * 10000])
  })

  it('ERROR history-index seed=1 week=1: checks aggregation overflow only for offered SKUs', () => {
    const sale = { outletId: 'gt_factory_01', clusterId: 'factory_gate', skuId: 'noodle_cup', supplierCompanyId: 'company_player', qty: Number.MAX_SAFE_INTEGER, shelfValueVnd: 0 }
    const input = { day: 1, content: fixtureContentMini, shelves: [], recentSales: [sale, sale], openOrders: [], offers: [], rng: createRng(1) }
    const reorder = marketModels['logit-v2'].outletReorderDay
    expect(reorder(input)).toEqual([])
    expect(() => reorder({ ...input, offers: [{ companyId: 'company_player', outletId: sale.outletId, skuId: sale.skuId, wholesalePriceVnd: 10000 }] })).toThrow()
  })
})
