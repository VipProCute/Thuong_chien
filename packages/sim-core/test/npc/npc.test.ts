import { describe, expect, it } from 'vitest'
import {
  CommandSchema,
  type Content,
  fixtureContentMini,
  type MatchState,
  MAX_COMMAND_QTY,
  MatchStateSchema,
} from '@tc/contracts'
import { decideNpcCommands, pickNpcSetup } from '../../src/npc/index.ts'
import { createRng } from '../../src/rng/index.ts'
import { availableCash, validateCommands } from '../../src/validate.ts'
import { createInitialState, startMatch } from '../../src/setup.ts'
import { resolveWeek } from '../../src/round.ts'
import { seedFor } from '../../src/rng/index.ts'
import { anPhuM1 } from '@tc/content'

const profiles = ['npc_cost', 'npc_coverage', 'npc_digital'] as const

// cash is set so that this much is spendable after wages and payables are reserved
const setSpendable = (state: MatchState, company: MatchState['companies'][number], cash: number) => { company.cash = cash - Number(availableCash(state, { ...company, cash: 0 })) }

function buildTestState(overrides?: Partial<MatchState>): MatchState {
  return {
    matchId: 'match_npc_test',
    recentSales: [],
    contentVersion: fixtureContentMini.contentVersion,
    round: 1,
    phase: 'PREPARE',
    phaseDeadline: 1_800_000_030_000,
    version: 0,
    companies: [
      {
        id: 'npc_cost', name: 'NPC Cost Leader', profile: 'COST_LEADER', cash: 500_000_000,
        regionId: 'industrial', categoryId: 'C07', partnerOutletIds: ['gt_factory_01'], warehouseCapacityUnits: 12_000,
        policies: {
          priceIndexBps: 10000,
          prices: [{ skuId: 'noodle_cup', priceVnd: 10_000 }],
          deliveryLimits: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 50 }],
          replenishment: [],
        },
        workforce: [
          { role: 'sales', headcount: 2, weeklyWageVnd: 1_500_000, effectiveDay: 0 },
          { role: 'warehouse', headcount: 2, weeklyWageVnd: 1_200_000, effectiveDay: 0 },
          { role: 'admin', headcount: 1, weeklyWageVnd: 1_000_000, effectiveDay: 0 },
        ],
      },
      {
        id: 'npc_coverage', name: 'NPC Coverage Builder', profile: 'COVERAGE_BUILDER', cash: 500_000_000,
        regionId: 'industrial', categoryId: 'C07', partnerOutletIds: ['gt_factory_01'], warehouseCapacityUnits: 12_000,
        policies: { priceIndexBps: 10000, prices: [], deliveryLimits: [], replenishment: [] },
        workforce: [{ role: 'sales', headcount: 2, weeklyWageVnd: 1_500_000, effectiveDay: 0 }],
      },
      {
        id: 'npc_digital', name: 'NPC Digital Optimizer', profile: 'DIGITAL_OPTIMIZER', cash: 500_000_000,
        regionId: 'industrial', categoryId: 'C07', partnerOutletIds: ['gt_factory_01'], warehouseCapacityUnits: 12_000,
        policies: { priceIndexBps: 10000, prices: [], deliveryLimits: [], replenishment: [] },
        workforce: [{ role: 'warehouse', headcount: 2, weeklyWageVnd: 1_200_000, effectiveDay: 0 }],
      },
      {
        id: 'competitor', name: 'Competitor Player', profile: 'PLAYER', cash: 500_000_000,
        regionId: 'industrial', categoryId: 'C07', partnerOutletIds: ['gt_factory_01'], warehouseCapacityUnits: 12_000,
        policies: {
          priceIndexBps: 11000,
          prices: [{ skuId: 'noodle_cup', priceVnd: 999_999_999 }],
          deliveryLimits: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 999 }],
          replenishment: [{ skuId: 'noodle_cup', minQty: 100, targetQty: 500, maxSpendVnd: 100_000_000 }],
        },
        workforce: [],
      },
    ],
    inventoryLots: profiles.map((companyId, i) => ({
      id: `lot_${companyId}`, skuId: 'noodle_cup', owner: { kind: 'COMPANY', companyId },
      location: { kind: 'WAREHOUSE', companyId, regionId: 'industrial' }, supplierCompanyId: null,
      qty: [50, 30, 10][i], unitCostVnd: 7000, costRemainderVnd: 0, receivedDay: 0, expiryDay: 180,
    })),
    purchaseOrders: [],
    gtOrders: profiles.map(companyId => ({
      id: `order_${companyId}`, companyId, outletId: 'gt_factory_01', clusterId: 'factory_gate',
      skuId: 'noodle_cup', qty: 60, remainingQty: 60, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000,
      orderedDay: 0, deliveryDay: 1, receivableDays: 14,
    })),
    receivables: [], payables: [], ledgerBalances: [], publicSignals: [],
    ...overrides,
  }
}

describe('pickNpcSetup', () => {
  it('ERROR chooses open region/category and cost leader prefers industrial/noodles seed=1 week=0', () => {
    const state = buildTestState()
    for (const companyId of profiles) {
      expect(pickNpcSetup(state, companyId, fixtureContentMini, createRng(1)))
        .toEqual({ regionId: 'industrial', categoryId: 'C07' })
    }
  })

  it('ERROR selects preferred regions among open regions/categories seed=10 week=0', () => {
    const multiContent: Content = {
      ...fixtureContentMini,
      regions: [
        { id: 'industrial', name: 'Khu Công Nghiệp', open: true, households: 40, outletCount: 3, weeklyRentVnd: 1_000_000 },
        { id: 'residential', name: 'Khu Dân Cư', open: true, households: 60, outletCount: 5, weeklyRentVnd: 1_200_000 },
        { id: 'locked_region', name: 'Khu Ngoại Ô', open: false, households: 20, outletCount: 2, weeklyRentVnd: 500_000 },
      ],
      categories: [
        { id: 'C01', name: 'Nước đóng chai', standardUnit: 'lít', storage: 'ambient' },
        { id: 'C07', name: 'Mì ly', standardUnit: 'suất ăn', storage: 'ambient' },
      ],
    }
    const state = buildTestState()
    expect(pickNpcSetup(state, 'npc_cost', multiContent, createRng(10)))
      .toEqual({ regionId: 'industrial', categoryId: 'C07' })
    expect(pickNpcSetup(state, 'npc_coverage', multiContent, createRng(10)))
      .toEqual({ regionId: 'residential', categoryId: 'C01' })
    const digital = pickNpcSetup(state, 'npc_digital', multiContent, createRng(10))
    expect(['industrial', 'residential']).toContain(digital.regionId)
    expect(['C01', 'C07']).toContain(digital.categoryId)
    expect(pickNpcSetup(state, 'npc_digital', multiContent, createRng(10))).toEqual(digital)
  })
})

describe('decideNpcCommands', () => {
  it.each(Array.from({ length: 200 }, (_, i) => [i + 1, i % 12 + 1]))(
    'ERROR no gated commands, schema/validator acceptance and determinism seed=%i week=%i',
    (seed, week) => {
      const state = buildTestState({ round: week })
      const content = structuredClone(fixtureContentMini)
      content.clusters.push({ id: 'unpartnered', regionId: 'industrial', name: 'No partners' })
      const snapshot = structuredClone(state)
      expect(MatchStateSchema.safeParse(state).success).toBe(true)

      for (const companyId of profiles) {
        const commands = decideNpcCommands(state, companyId, content, createRng(seed))
        expect(commands.length, companyId).toBeGreaterThan(0)
        expect(commands.length, companyId).toBeLessThanOrEqual(6)
        expect(commands, companyId).toEqual(decideNpcCommands(state, companyId, content, createRng(seed)))
        let poSpend = 0
        for (const command of commands) {
          expect(CommandSchema.safeParse(command).success, companyId).toBe(true)
          expect(['SET_PRICE', 'SET_WAGE', 'SET_REPLENISHMENT', 'EXPAND_OUTLETS'], companyId).not.toContain(command.type)
          if (command.type === 'PLACE_PO') poSpend += command.qty * 7000
        }
        expect(poSpend, companyId).toBeLessThanOrEqual(state.companies.find(c => c.id === companyId)!.cash)
        const result = validateCommands(state, companyId, commands, content)
        expect(result.rejected, companyId).toEqual([])
        expect(result.accepted.map(row => row.command), companyId).toEqual(commands)
        const price = commands.find(c => c.type === 'SET_PRICE_INDEX')!
        expect(price, companyId).toBeDefined()
        expect(price.indexBps, companyId).toBeGreaterThanOrEqual(companyId === 'npc_cost' ? 9500 : companyId === 'npc_coverage' ? 10000 : 9800)
        expect(price.indexBps, companyId).toBeLessThanOrEqual(companyId === 'npc_cost' ? 9700 : companyId === 'npc_coverage' ? 10000 : 10300)
      }
      expect(state).toEqual(snapshot)
    },
  )

  it.each([
    [0, 9500, 9800],
    [9500, 9500, 9800],
    [9700, 9600, 9800],
    [9900, 9700, 9900],
    [10300, 9700, 10300],
    [Number.MAX_SAFE_INTEGER, 9700, 10300],
  ])('ERROR public price=%i clamps cost=%i and digital=%i seed=1 week=1', (priceVnd, costIndex, digitalIndex) => {
    const state = buildTestState({
      publicSignals: [{
        companyId: 'competitor', name: 'Competitor', regionId: 'industrial', categoryId: 'C07',
        observedPrices: [{ skuId: 'noodle_cup', priceVnd }, { skuId: 'noodle_cup', priceVnd }],
        marketShareBps: 5000, activeOutletCount: 3,
      }],
    })
    for (const [i, companyId] of profiles.entries()) {
      const commands = decideNpcCommands(state, companyId, fixtureContentMini, createRng(1))
      expect(commands.find(c => c.type === 'SET_PRICE_INDEX')).toEqual({
        type: 'SET_PRICE_INDEX', indexBps: [costIndex, 10000, digitalIndex][i],
      })
      expect(validateCommands(state, companyId, commands, fixtureContentMini).rejected).toEqual([])
    }
  })

  it('ERROR zero reference wholesale still produces bounded price indices seed=1 week=1', () => {
    const state = buildTestState()
    const content = structuredClone(fixtureContentMini)
    content.skus[0].wholesalePriceVnd = 0
    for (const [i, companyId] of profiles.entries()) {
      const commands = decideNpcCommands(state, companyId, content, createRng(1))
      expect(commands.find(c => c.type === 'SET_PRICE_INDEX')).toEqual({ type: 'SET_PRICE_INDEX', indexBps: [9500, 10000, 10000][i] })
      expect(validateCommands(state, companyId, commands, content).rejected).toEqual([])
    }
  })

  it('ERROR digital averages public prices and ignores own/other-SKU signals seed=1 week=1', () => {
    const state = buildTestState()
    const signal = {
      companyId: 'competitor', name: 'Competitor', regionId: 'industrial', categoryId: 'C07',
      observedPrices: [{ skuId: 'noodle_cup', priceVnd: 9800 }, { skuId: 'noodle_cup', priceVnd: 10200 }],
      marketShareBps: 5000, activeOutletCount: 3,
    }
    state.publicSignals = [signal, {
      ...signal, companyId: 'npc_digital', observedPrices: [{ skuId: 'noodle_cup', priceVnd: 1 }],
    }, { ...signal, observedPrices: [{ skuId: 'another_sku', priceVnd: 1 }] }]
    expect(decideNpcCommands(state, 'npc_digital', fixtureContentMini, createRng(1))
      .find(c => c.type === 'SET_PRICE_INDEX')).toEqual({ type: 'SET_PRICE_INDEX', indexBps: 10000 })
  })

  it.each(profiles)('ERROR %s ignores rival private policies, cash, inventory and orders seed=7 week=1', companyId => {
    const state = buildTestState()
    const altered = structuredClone(state)
    const competitor = altered.companies.find(c => c.id === 'competitor')!
    competitor.cash = 0
    competitor.partnerOutletIds = []
    competitor.policies = {
      priceIndexBps: 9500,
      prices: [{ skuId: 'noodle_cup', priceVnd: 1 }], deliveryLimits: [], replenishment: [],
    }
    altered.inventoryLots.push({
      ...altered.inventoryLots[0], id: 'rival_lot', qty: 999_999,
      owner: { kind: 'COMPANY', companyId: 'competitor' },
      location: { kind: 'WAREHOUSE', companyId: 'competitor', regionId: 'industrial' },
    })
    altered.purchaseOrders.push({
      id: 'rival_po', companyId: 'competitor', supplierId: 'noodle_supplier', skuId: 'noodle_cup',
      qty: 999_999, unitCostVnd: 7000, placedDay: 0, etaDay: 2, payableId: null,
    })
    altered.gtOrders.push({ ...altered.gtOrders[0], id: 'rival_gt', companyId: 'competitor', qty: 999_999, remainingQty: 999_999 })
    expect(decideNpcCommands(altered, companyId, fixtureContentMini, createRng(7)))
      .toEqual(decideNpcCommands(state, companyId, fixtureContentMini, createRng(7)))
  })

  it.each(profiles.flatMap(companyId => [0, 1, 34, 35, 50, 100, 101].map(qty => [companyId, qty] as const)))(
    'ERROR %s caps delivery at remaining requested packs=%i seed=1 week=1', (companyId, remainingQty) => {
      const state = buildTestState()
      state.gtOrders = [{ ...state.gtOrders[0], companyId, qty: 200, remainingQty }]
      const commands = decideNpcCommands(state, companyId, fixtureContentMini, createRng(1))
      const desiredLimit = companyId === 'npc_cost' ? 100 : companyId === 'npc_coverage' ? 50 : 35
      expect(commands.find(c => c.type === 'SET_GT_DELIVERY_LIMIT')).toEqual({
        type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup',
        maxPacksPerDay: Math.min(desiredLimit, remainingQty),
      })
      expect(validateCommands(state, companyId, commands, fixtureContentMini).rejected).toEqual([])
    },
  )

  it.each(profiles)('ERROR %s sums only own cluster/SKU orders at existing partner outlets seed=1 week=1', companyId => {
    const state = buildTestState()
    const company = state.companies.find(c => c.id === companyId)!
    company.partnerOutletIds.push('gt_factory_02', 'deleted_outlet')
    const order = { ...state.gtOrders[0], companyId, qty: 200, remainingQty: 7 }
    state.gtOrders = [
      order,
      { ...order, id: 'second_partner', outletId: 'gt_factory_02', remainingQty: 11 },
      { ...order, id: 'other_company', companyId: 'competitor', remainingQty: 200 },
      { ...order, id: 'other_sku', skuId: 'other_sku', remainingQty: 200 },
      { ...order, id: 'other_cluster', clusterId: 'other_cluster', remainingQty: 200 },
      { ...order, id: 'unpartnered', outletId: 'gt_factory_03', remainingQty: 200 },
      { ...order, id: 'deleted', outletId: 'deleted_outlet', remainingQty: 200 },
    ]
    const commands = decideNpcCommands(state, companyId, fixtureContentMini, createRng(1))
    expect(commands.find(c => c.type === 'SET_GT_DELIVERY_LIMIT')).toEqual({
      type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 18,
    })
    expect(validateCommands(state, companyId, commands, fixtureContentMini).rejected).toEqual([])
  })

  it.each([0, 1, 42, 0xffff_ffff])('ERROR selects only partnered clusters deterministically seed=%i week=1', seed => {
    const content = structuredClone(fixtureContentMini)
    content.clusters = [
      { id: 'unpartnered', regionId: 'industrial', name: 'No partners' },
      ...content.clusters,
      { id: 'second_cluster', regionId: 'industrial', name: 'Second cluster' },
    ]
    content.outlets[1].clusterId = 'second_cluster'
    const state = buildTestState()
    for (const company of state.companies) company.partnerOutletIds.push('gt_factory_02')
    state.gtOrders.push(...state.gtOrders.map(order => ({
      ...order, id: `second_${order.id}`, outletId: 'gt_factory_02', clusterId: 'second_cluster', remainingQty: 9,
    })))
    for (const companyId of profiles) {
      const commands = decideNpcCommands(state, companyId, content, createRng(seed))
      const delivery = commands.find(c => c.type === 'SET_GT_DELIVERY_LIMIT')!
      expect(['factory_gate', 'second_cluster']).toContain(delivery.clusterId)
      expect(delivery.maxPacksPerDay).toBe(delivery.clusterId === 'second_cluster' ? 9
        : companyId === 'npc_cost' ? 60 : companyId === 'npc_coverage' ? 50 : 35)
      expect(commands).toEqual(decideNpcCommands(state, companyId, content, createRng(seed)))
      expect(validateCommands(state, companyId, commands, content).rejected).toEqual([])
    }
  })

  it.each([[[]], [['deleted_outlet']]])('ERROR skips delivery with no existing partners %j seed=1 week=1', partnerOutletIds => {
    const state = buildTestState()
    for (const company of state.companies) company.partnerOutletIds = partnerOutletIds
    for (const companyId of profiles) {
      const commands = decideNpcCommands(state, companyId, fixtureContentMini, createRng(1))
      expect(commands.some(c => c.type === 'SET_GT_DELIVERY_LIMIT')).toBe(false)
      expect(validateCommands(state, companyId, commands, fixtureContentMini).rejected).toEqual([])
    }
  })

  it('ERROR empty orders allow only a zero delivery limit seed=1 week=1', () => {
    const state = buildTestState({ gtOrders: [] })
    for (const companyId of profiles) {
      const commands = decideNpcCommands(state, companyId, fixtureContentMini, createRng(1))
      expect(commands.find(c => c.type === 'SET_GT_DELIVERY_LIMIT')?.maxPacksPerDay).toBe(0)
      expect(validateCommands(state, companyId, commands, fixtureContentMini).rejected).toEqual([])
    }
  })

  it.each([0, 69_999, 70_000])('ERROR cash=%i respects affordability and MOQ seed=1 week=1', cash => {
    const state = buildTestState()
    for (const company of state.companies) setSpendable(state, company, cash)
    for (const companyId of profiles) {
      const commands = decideNpcCommands(state, companyId, fixtureContentMini, createRng(1))
      const po = commands.find(c => c.type === 'PLACE_PO')
      if (cash < 70_000) expect(po).toBeUndefined()
      else expect(po?.qty).toBe(10)
      expect(commands.some(c => c.type === 'HIRE')).toBe(false)
      expect(validateCommands(state, companyId, commands, fixtureContentMini).rejected).toEqual([])
    }
  })

  it.each([0, MAX_COMMAND_QTY, MAX_COMMAND_QTY + 1])('ERROR supplier MOQ=%i respects command quantity bounds seed=1 week=1', moq => {
    const state = buildTestState()
    const content = structuredClone(fixtureContentMini)
    content.suppliers[0].offers[0].unitCostVnd = 0
    content.suppliers[0].offers[0].moq = Math.max(1, moq)
    for (const [i, companyId] of profiles.entries()) {
      const commands = decideNpcCommands(state, companyId, content, createRng(1))
      const po = commands.find(c => c.type === 'PLACE_PO')
      // MOQ above the 12_000-unit warehouse can never be stored, so no PO
      if (moq >= MAX_COMMAND_QTY) expect(po).toBeUndefined()
      else expect(po?.qty).toBe(moq === 0 ? [43, 13, 20][i] : moq)
      expect(validateCommands(state, companyId, commands, content).rejected).toEqual([])
    }
  })

  it('ERROR every profile orders in week 1 and cover targets differ cost > coverage > digital seed=1 week=1', () => {
    const state = buildTestState()
    state.inventoryLots = []
    const qty = profiles.map(id => decideNpcCommands(state, id, fixtureContentMini, createRng(1)).find(c => c.type === 'PLACE_PO')?.qty ?? 0)
    // empty stock: weekly floor 3 outlets * 10 = 30 packs, cover 13 / 10 / 7 days (56 / 43 / 30 rounded up to MOQ 10)
    expect(qty).toEqual([60, 50, 30])
    expect(qty[0]).toBeGreaterThan(qty[1])
    expect(qty[1]).toBeGreaterThan(qty[2])
  })

  it('ERROR own stock plus incoming POs suppress redundant purchases seed=1 week=1', () => {
    const state = buildTestState()
    state.purchaseOrders = profiles.map(companyId => ({
      id: `incoming_${companyId}`, companyId, supplierId: 'noodle_supplier', skuId: 'noodle_cup',
      qty: 100, unitCostVnd: 7000, placedDay: 0, etaDay: 2, payableId: null,
    }))
    for (const companyId of profiles) {
      expect(decideNpcCommands(state, companyId, fixtureContentMini, createRng(1)).some(c => c.type === 'PLACE_PO')).toBe(false)
    }
  })

  it('ERROR coverage reserves PO spend before hiring and respects existing sales count seed=1 week=1', () => {
    const state = buildTestState()
    const company = state.companies.find(c => c.id === 'npc_coverage')!
    setSpendable(state, company, 10_000_000)
    expect(decideNpcCommands(state, company.id, fixtureContentMini, createRng(1)).some(c => c.type === 'HIRE')).toBe(false)
    setSpendable(state, company, 10_420_000)
    expect(decideNpcCommands(state, company.id, fixtureContentMini, createRng(1))).toContainEqual({ type: 'HIRE', role: 'sales', count: 1 })
    company.workforce.push({ role: 'sales', headcount: 2, weeklyWageVnd: 1_500_000, effectiveDay: 0 })
    expect(decideNpcCommands(state, company.id, fixtureContentMini, createRng(1)).some(c => c.type === 'HIRE')).toBe(false)
  })

  it('ERROR no supplier still permits valid price/delivery decisions seed=1 week=1', () => {
    const content = { ...fixtureContentMini, suppliers: [] }
    const state = buildTestState()
    for (const companyId of profiles) {
      const commands = decideNpcCommands(state, companyId, content, createRng(1))
      expect(commands.some(c => c.type === 'PLACE_PO')).toBe(false)
      expect(validateCommands(state, companyId, commands, content).rejected).toEqual([])
    }
  })

  it('ERROR missing/player company or unconfigured category/region emits nothing seed=1 week=1', () => {
    const state = buildTestState()
    expect(decideNpcCommands(state, 'missing', fixtureContentMini, createRng(1))).toEqual([])
    expect(decideNpcCommands(state, 'competitor', fixtureContentMini, createRng(1))).toEqual([])
    for (const categoryId of [null, 'unknown_category']) {
      state.companies[0].categoryId = categoryId
      expect(decideNpcCommands(state, 'npc_cost', fixtureContentMini, createRng(1))).toEqual([])
    }
    state.companies[0].categoryId = 'C07'
    state.companies[0].regionId = null
    expect(decideNpcCommands(state, 'npc_cost', fixtureContentMini, createRng(1))).toEqual([])
  })

  it('ERROR every NPC command passes validateCommands on An Phú content, 50 seeds x 3 weeks', () => {
    const content = anPhuM1
    const rejected: string[] = []
    for (let seed = 1; seed <= 50; seed++) {
      const config = { matchId: 'npc', seed, contentVersion: content.contentVersion, weeks: 12 as const, prepareSeconds: 30 as const, mode: 'STANDARD_PVE' as const }
      let state = createInitialState(config, content, [
        { id: 'player', name: 'P', profile: 'PLAYER' }, { id: 'cost_leader', name: 'C', profile: 'COST_LEADER' },
        { id: 'coverage_builder', name: 'V', profile: 'COVERAGE_BUILDER' }, { id: 'digital_optimizer', name: 'D', profile: 'DIGITAL_OPTIMIZER' },
      ])
      state = startMatch(state, state.companies.map(c => ({ companyId: c.id,
        ...(c.profile === 'PLAYER' ? { regionId: 'industrial', categoryId: 'C07' } : pickNpcSetup(state, c.id, content, createRng(seedFor(seed, `npc-setup:${c.id}`, 0)))) })), content, 30_000)
      for (let week = 1; week <= 3; week++) {
        state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
        const accepted = state.companies.filter(c => c.profile !== 'PLAYER').flatMap(c => {
          const result = validateCommands(state, c.id, decideNpcCommands(state, c.id, content, createRng(seedFor(seed, `npc:${c.id}`, week))), content)
          rejected.push(...result.rejected.map(r => `ERROR ${c.id} seed=${seed} week=${week} ${r.reason}`))
          return result.accepted
        })
        state = resolveWeek(state, accepted, config, content).state
      }
    }
    expect(rejected).toEqual([])
  }, 30_000) // 150 real weeks; the 5 s default fails under parallel load
})
