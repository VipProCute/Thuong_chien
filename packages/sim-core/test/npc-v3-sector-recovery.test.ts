import { describe, expect, it } from 'vitest'
import { ContentSchema, fixtureContentMini, fixtureInventoryCase, type Command } from '@tc/contracts'
import { composeV3 } from '../src/npc/utility-v3-compose.ts'
import { publicSeatContribution } from '../src/npc/utility-v3-setup.ts'
import { npcParams } from '../src/npc/utility-v2.ts'
import { utilityV3 } from '../src/npc/utility-v3.ts'
import { resolveWeek } from '../src/round.ts'
import { createRng } from '../src/rng/index.ts'
import { validateCommands } from '../src/validate.ts'

const id = fixtureInventoryCase.companyId
const pivot: Command = { type: 'SWITCH_SECTOR', targetCategoryId: 'C01' }
const price: Command = { type: 'SET_PRICE_INDEX', indexBps: 10000 }
const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 1000 }
function fixture() {
  const content = ContentSchema.parse({ ...structuredClone(fixtureContentMini),
    categories: [...fixtureContentMini.categories, { ...fixtureContentMini.categories[0], id: 'C01' }],
    skus: [{ ...fixtureContentMini.skus[0], wholesalePriceVnd: 217_300, shelfPriceVnd: 260_000 },
      { ...fixtureContentMini.skus[0], id: 'target', categoryId: 'C01',
      wholesalePriceVnd: 1_000_000, shelfPriceVnd: 1_200_000 }],
    suppliers: [{ ...fixtureContentMini.suppliers[0], offers: [...fixtureContentMini.suppliers[0].offers,
      { ...fixtureContentMini.suppliers[0].offers[0], skuId: 'target' }] }],
    cohorts: fixtureContentMini.cohorts.map(row => ({ ...row, weeklyEnvelopeVnd: { C07: 12000, C01: 12000 },
      weeklyDemandUnits: { C07: 1, C01: 1 } })),
    sector: { profiles: ['C07', 'C01'].map(categoryId => ({ categoryId, storageGroupId: 'ambient',
      outletNetworkId: 'gt', primaryBuyerGroupId: 'households' })), cooldownDays: 14,
      rules: [{ kind: 'NEAR', feeVnd: 12_000_000, preparationDays: 7, recognitionTransferCapBps: 5000 },
        { kind: 'FAR', feeVnd: 24_000_000, preparationDays: 14, recognitionTransferCapBps: 1500 }] },
    sectorSetup: { initialRecognitionBps: 8000, quotes: [{ regionId: 'industrial', targetCategoryId: 'C01',
      refitVnd: 1_000_000, storageVnd: 2_000_000, openingStockVnd: 0, twoWeekOperatingVnd: 0,
      regionalFitBps: 10000, returnRetentionBps: 10000, paybackWeeks: 5 }] },
  })
  const state = structuredClone(fixtureInventoryCase.state)
  state.round = 28
  state.companies[0]!.profile = 'BALANCED'
  state.sectorState = { matchId: state.matchId, day: 189, companies: [{ companyId: id,
    currentCategoryId: 'C07', activeProject: null, lastCompletedDay: null,
    recognition: [{ categoryId: 'C07', recognitionBps: 8000, lastActiveDay: 189, evaluatedDay: 189 }] }] }
  state.scoring = { companies: [], weeks: [24, 25, 26, 27].map(round => ({ round,
    totalMarketSellOutVnd: 0, companies: [{ companyId: id, shelfValueSold: 0,
      netProfitVnd: 1_000_000, mandatoryOpexVnd: 6_400_000, operatingCashFlowVnd: 0, debtServiceDueVnd: 0 }] })) }
  const config = { ...fixtureInventoryCase.config, weeks: 52 as const, events: 'off' as const, stateRules: 'v2' as const }
  return { state, content, config }
}
function decide(view: ReturnType<typeof fixture>, base: Command[] = [price]) {
  return composeV3(view.state, id, view.content, createRng(386), base, view.config)
}

describe('v3 public sector recovery composition', () => {
  it('ERROR public target beats trailing owner profit after all costs seed=386 week=28', () => {
    const view = fixture()
    const before = JSON.stringify(view)
    expect(publicSeatContribution(view.content, 'industrial', 'C01')).toBe(32_308_000)
    const commands = decide(view, [price, po])
    expect(commands).toEqual([price, po, pivot])
    expect(validateCommands(view.state, id, commands, view.content, view.config).rejected).toEqual([])
    expect(JSON.stringify(view)).toBe(before)
    expect(decide(view, [price, po])).toEqual(commands)
  })

  it('ERROR forty percent own realization floors calibration at half without chasing fifty percent raw upside seed=386 week=28', () => {
    const view = fixture()
    view.content.skus[0]!.wholesalePriceVnd = 442_300
    view.content.skus[1]!.wholesalePriceVnd = 567_300
    for (const week of view.state.scoring!.weeks) week.companies[0]!.netProfitVnd = 4_000_000
    expect(publicSeatContribution(view.content, 'industrial', 'C07')).toBe(10_000_000)
    expect(publicSeatContribution(view.content, 'industrial', 'C01')).toBe(15_000_000)
    expect(decide(view)).toEqual([price])
    view.content.skus[1]!.wholesalePriceVnd = 638_550
    expect(publicSeatContribution(view.content, 'industrial', 'C01')).toBe(17_850_000)
    // At 0.5, four × (8.925M − 4M) exactly covers 4M downtime + 15.7M investment; 0.4 cannot recover it.
    expect(decide(view)).toEqual([price])
    view.content.skus[1]!.wholesalePriceVnd++
    expect(decide(view)).toContainEqual(pivot)
    view.content.skus[1]!.wholesalePriceVnd = 667_300
    expect(publicSeatContribution(view.content, 'industrial', 'C01')).toBe(19_000_000)
    expect(decide(view)).toContainEqual(pivot)
  })

  it('ERROR own outperformance never amplifies the public target seed=386 week=28', () => {
    const view = fixture()
    view.content.skus[1]!.wholesalePriceVnd = 317_300
    for (const week of view.state.scoring!.weeks) week.companies[0]!.netProfitVnd = 2_000_000
    expect(publicSeatContribution(view.content, 'industrial', 'C07')).toBe(1_000_000)
    expect(publicSeatContribution(view.content, 'industrial', 'C01')).toBe(5_000_000)
    expect(decide(view)).toEqual([price])
    view.content.skus[1]!.wholesalePriceVnd = 1_000_000
    expect(decide(view)).toContainEqual(pivot)
  })

  it.each([0, -1_000_000, -7_000_000, -8_000_000])(
    'ERROR half calibration preserves recovery upside for nonprofitable owners profit=%s seed=386 week=28', profit => {
      const view = fixture()
      for (const week of view.state.scoring!.weeks) week.companies[0]!.netProfitVnd = profit
      const rng = createRng(386), control = createRng(386)
      const commands = composeV3(view.state, id, view.content, rng, [price], view.config)
      expect(commands).toEqual([price, pivot])
      expect(validateCommands(view.state, id, commands, view.content, view.config).rejected).toEqual([])
      expect(rng.nextU32()).toBe(control.nextU32())
    },
  )

  it.each(['zero', 'negative', 'missing'])(
    'ERROR skips pivots with a %s own public proxy seed=386 week=28', proxy => {
      const view = fixture()
      if (proxy === 'missing') view.content.categories[0]!.storage = 'chilled'
      else view.content.skus[0]!.wholesalePriceVnd = proxy === 'zero' ? 192_300 : 10_000
      expect(publicSeatContribution(view.content, 'industrial', 'C07')).toBe(proxy === 'missing' ? null : proxy === 'zero' ? 0 : -7_292_000)
      expect(decide(view)).toEqual([price])
    },
  )

  it('ERROR positive gain covers fee refit storage and liquidation once and rejects break-even seed=386 week=28', () => {
    const view = fixture()
    view.content.skus[1]!.wholesalePriceVnd = 321_676
    expect(publicSeatContribution(view.content, 'industrial', 'C01')).toBe(5_175_040)
    // Four × 4.175040M improvement − 1M downtime − 15.7M investment = 160 VND surplus, no extra margin.
    expect(decide(view)).toContainEqual(pivot)
    const rule = view.content.sector!.rules[0]!
    rule.feeVnd += 160
    expect(decide(view)).toEqual([price])
    rule.feeVnd -= 160
    const costs = view.content.sectorSetup!.quotes[0]!
    for (const key of ['refitVnd', 'storageVnd'] as const) {
      costs[key] += 160
      expect(decide(view)).toEqual([price])
      costs[key] -= 160
    }
    view.state.inventoryLots[0]!.costRemainderVnd += 160
    expect(decide(view)).toEqual([price])
    view.state.inventoryLots[0]!.costRemainderVnd -= 160
    view.content.skus[1]!.wholesalePriceVnd--
    expect(decide(view)).toEqual([price])
  })

  it('ERROR trailing mean excludes old future and rival profits seed=386 week=28', () => {
    const view = fixture()
    for (const [index, week] of view.state.scoring!.weeks.entries()) week.companies[0]!.netProfitVnd = index ? 40_000_000 : 0
    expect(decide(view)).not.toContainEqual(pivot)
    for (const week of view.state.scoring!.weeks) {
      week.companies[0]!.netProfitVnd = 1_000_000
      week.companies.push({ ...week.companies[0]!, companyId: 'rival', netProfitVnd: 100_000_000 })
    }
    for (const round of [23, 28, 29]) view.state.scoring!.weeks.push({ ...view.state.scoring!.weeks[0]!, round,
      companies: [{ ...view.state.scoring!.weeks[0]!.companies[0]!, netProfitVnd: 100_000_000 }] })
    expect(decide(view)).toContainEqual(pivot)
    view.state.scoring!.weeks = []
    expect(decide(view)).not.toContainEqual(pivot)
  })

  it('ERROR inferior public target and large owner stock loss prevent a switch seed=386 week=28', () => {
    const view = fixture()
    view.content.skus[1]!.wholesalePriceVnd = 10_000
    expect(decide(view)).not.toContainEqual(pivot)
    view.content.skus[1]!.wholesalePriceVnd = 1_000_000
    view.state.inventoryLots[0]!.unitCostVnd = 2_000_000
    expect(decide(view)).not.toContainEqual(pivot)
  })

  it('ERROR sector reservation includes refit/storage after earlier POs seed=386 week=28', () => {
    const view = fixture()
    view.state.companies[0]!.cash = 7_400_000 + 7_000_000 + 15_000_000
    expect(decide(view, [po, pivot])).toEqual([po, pivot])
    view.state.companies[0]!.cash--
    expect(validateCommands(view.state, id, [po, pivot], view.content, view.config).rejected).toEqual([])
    expect(decide(view, [po, pivot])).toEqual([po])
    expect(decide(view, [po])).toEqual([po])
    const hire: Command = { type: 'HIRE', role: 'sales', count: 1 }
    expect(validateCommands(view.state, id, [pivot, hire], view.content, view.config).rejected).toEqual([])
    expect(decide(view, [pivot, hire])).toEqual([pivot])
  })

  it('ERROR missing/duplicate public quotes and missing config fail closed seed=386 week=28', () => {
    const view = fixture()
    delete view.content.sectorSetup
    expect(decide(view, [pivot, price])).toEqual([price])
    expect(composeV3(view.state, id, view.content, createRng(386), [pivot, price])).toEqual([price])
    const duplicate = fixture()
    duplicate.content.sectorSetup!.quotes.push({ ...duplicate.content.sectorSetup!.quotes[0]! })
    expect(() => decide(duplicate, [pivot, price])).toThrow('one pinned day/target quote')
  })

  it('ERROR considers at most once per four weeks and only with twelve remaining seed=386 week=28', () => {
    const view = fixture()
    for (const round of [25, 26, 27]) {
      view.state.round = round
      expect(decide(view)).not.toContainEqual(pivot)
    }
    view.state.round = 40
    view.state.scoring!.weeks.forEach((week, index) => { week.round = 36 + index })
    expect(decide(view)).toContainEqual(pivot)
    view.state.round = 44
    view.state.scoring!.weeks.forEach((week, index) => { week.round = 40 + index })
    expect(decide(view)).not.toContainEqual(pivot)
  })

  it('ERROR cooldown active projects and profile payback remain intact seed=386 week=28', () => {
    const view = fixture()
    const sector = view.state.sectorState!.companies[0]!
    sector.lastCompletedDay = 180
    expect(decide(view)).not.toContainEqual(pivot)
    sector.lastCompletedDay = 176
    expect(decide(view)).toContainEqual(pivot)
    sector.activeProject = { id: 'existing', fromCategoryId: 'C07', toCategoryId: 'C01', kind: 'NEAR',
      committedDay: 190, readyDay: 197, chargedFeeVnd: 12_000_000, initialRecognitionBps: 4000 }
    expect(decide(view)).not.toContainEqual(pivot)
    sector.activeProject = null
    view.content.skus[1]!.wholesalePriceVnd = 750_000
    expect(npcParams('COST_LEADER').paybackWeeks).toBe(5)
    expect(npcParams('COVERAGE_BUILDER').paybackWeeks).toBe(8)
    for (const week of view.state.scoring!.weeks) week.companies[0]!.netProfitVnd = 15_000_000
    view.state.companies[0]!.profile = 'COST_LEADER'
    expect(decide(view)).not.toContainEqual(pivot)
    view.state.companies[0]!.profile = 'COVERAGE_BUILDER'
    expect(decide(view)).toContainEqual(pivot)
  })

  it('ERROR committed pivot procures target stock and completes without changing old lots seed=386 week=29', () => {
    const view = fixture()
    view.state.round = 29
    view.state.sectorState!.day = 196
    view.state.sectorState!.companies[0]!.activeProject = { id: 'existing', fromCategoryId: 'C07', toCategoryId: 'C01', kind: 'NEAR',
      committedDay: 190, readyDay: 197, chargedFeeVnd: 12_000_000, initialRecognitionBps: 4000 }
    const commands = utilityV3.decide(view.state, id, view.content, createRng(386), view.config)
    const purchases = commands.filter(row => row.type === 'PLACE_PO')
    expect(purchases.length).toBeGreaterThan(0)
    expect(purchases.every(row => row.skuId === 'target')).toBe(true)
    const valid = validateCommands(view.state, id, commands, view.content, view.config)
    expect(valid.rejected).toEqual([])
    view.state.companies[0]!.profile = 'PLAYER'
    const result = resolveWeek({ ...view.state, phase: 'LOCKED', phaseDeadline: null }, valid.accepted, view.config, view.content)
    expect(result.state.sectorState!.companies[0]).toMatchObject({ currentCategoryId: 'C01', activeProject: null })
    expect(view.state.inventoryLots[0]!.skuId).toBe('noodle_cup')
  })

  it('ERROR sector estimates never inspect hidden content or rival private metrics seed=386 week=28', () => {
    const view = fixture()
    const expected = decide(view)
    const deny = (object: object, keys: string[]) => keys.forEach(key => Object.defineProperty(object, key,
      { configurable: true, get: () => { throw new Error(`ERROR private-read ${key} seed=386 week=28`) } }))
    deny(view.content, ['cohorts', 'market', 'events', 'eventRules', 'onlineReach'])
    deny(view.state, ['companyHistory', 'marketMemory', 'marketCarry'])
    const rival = { ...view.state.companies[0]!, id: 'rival' }
    deny(rival, ['cash', 'workforce', 'policies', 'partnerOutletIds'])
    view.state.companies.push(rival)
    for (const week of view.state.scoring!.weeks) {
      const metrics = { ...week.companies[0]!, companyId: 'rival' }
      deny(metrics, ['netProfitVnd', 'operatingCashFlowVnd', 'mandatoryOpexVnd'])
      week.companies.push(metrics)
    }
    expect(decide(view)).toEqual(expected)
  })

  it('ERROR no-sector command bytes and RNG are unchanged seed=386 week=28', () => {
    const view = fixture()
    delete view.content.sector
    delete view.content.sectorSetup
    Object.defineProperty(view.state, 'scoring', { get: () => { throw new Error('ERROR unexpected-scoring seed=386 week=28') } })
    const rng = createRng(386), control = createRng(386)
    const base = [price, po]
    expect(JSON.stringify(composeV3(view.state, id, view.content, rng, base, view.config))).toBe(JSON.stringify(base))
    expect(rng.nextU32()).toBe(control.nextU32())
  })
})
