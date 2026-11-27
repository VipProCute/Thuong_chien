import { describe, expect, it } from 'vitest'
import {
  CommandSchema,
  type Content,
  fixtureContentMini,
  type MatchState,
  type Rng,
} from '@tc/contracts'
import { decideNpcCommands, pickNpcSetup } from '../../src/npc/index.ts'

function createTestRng(seed = 1): Rng {
  let s = seed >>> 0
  return {
    nextU32() {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0
      return s
    },
    nextInt(maxExclusive: number) {
      if (maxExclusive <= 0) throw new Error('maxExclusive must be positive')
      return (this.nextU32() % maxExclusive) >>> 0
    },
  }
}

function buildTestState(overrides?: Partial<MatchState>): MatchState {
  return {
    matchId: 'match_npc_test',
    contentVersion: fixtureContentMini.contentVersion,
    round: 1,
    phase: 'PREPARE',
    phaseDeadline: 1_800_000_030_000,
    version: 0,
    companies: [
      {
        id: 'npc_cost',
        name: 'NPC Cost Leader',
        profile: 'COST_LEADER',
        cash: 500_000_000,
        regionId: 'industrial',
        categoryId: 'C07',
        partnerOutletIds: ['gt_factory_01'],
        warehouseCapacityUnits: 12_000,
        policies: {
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
        id: 'npc_coverage',
        name: 'NPC Coverage Builder',
        profile: 'COVERAGE_BUILDER',
        cash: 500_000_000,
        regionId: 'industrial',
        categoryId: 'C07',
        partnerOutletIds: ['gt_factory_01'],
        warehouseCapacityUnits: 12_000,
        policies: {
          prices: [{ skuId: 'noodle_cup', priceVnd: 10_000 }],
          deliveryLimits: [],
          replenishment: [],
        },
        workforce: [
          { role: 'sales', headcount: 2, weeklyWageVnd: 1_500_000, effectiveDay: 0 },
          { role: 'warehouse', headcount: 2, weeklyWageVnd: 1_200_000, effectiveDay: 0 },
          { role: 'admin', headcount: 1, weeklyWageVnd: 1_000_000, effectiveDay: 0 },
        ],
      },
      {
        id: 'npc_digital',
        name: 'NPC Digital Optimizer',
        profile: 'DIGITAL_OPTIMIZER',
        cash: 500_000_000,
        regionId: 'industrial',
        categoryId: 'C07',
        partnerOutletIds: ['gt_factory_01'],
        warehouseCapacityUnits: 12_000,
        policies: {
          prices: [{ skuId: 'noodle_cup', priceVnd: 10_000 }],
          deliveryLimits: [],
          replenishment: [],
        },
        workforce: [
          { role: 'sales', headcount: 2, weeklyWageVnd: 1_500_000, effectiveDay: 0 },
          { role: 'warehouse', headcount: 2, weeklyWageVnd: 1_200_000, effectiveDay: 0 },
          { role: 'admin', headcount: 1, weeklyWageVnd: 1_000_000, effectiveDay: 0 },
        ],
      },
      {
        id: 'competitor',
        name: 'Competitor Player',
        profile: 'PLAYER',
        cash: 500_000_000,
        regionId: 'industrial',
        categoryId: 'C07',
        partnerOutletIds: ['gt_factory_01'],
        warehouseCapacityUnits: 12_000,
        policies: {
          prices: [{ skuId: 'noodle_cup', priceVnd: 999_999_999 }],
          deliveryLimits: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 999 }],
          replenishment: [{ skuId: 'noodle_cup', minQty: 100, targetQty: 500, maxSpendVnd: 100_000_000 }],
        },
        workforce: [],
      },
    ],
    inventoryLots: [
      {
        id: 'lot_cost',
        skuId: 'noodle_cup',
        owner: { kind: 'COMPANY', companyId: 'npc_cost' },
        location: { kind: 'WAREHOUSE', companyId: 'npc_cost', regionId: 'industrial' },
        supplierCompanyId: null,
        qty: 50,
        unitCostVnd: 7000,
        costRemainderVnd: 0,
        receivedDay: 0,
        expiryDay: 180,
      },
      {
        id: 'lot_cov',
        skuId: 'noodle_cup',
        owner: { kind: 'COMPANY', companyId: 'npc_coverage' },
        location: { kind: 'WAREHOUSE', companyId: 'npc_coverage', regionId: 'industrial' },
        supplierCompanyId: null,
        qty: 30,
        unitCostVnd: 7000,
        costRemainderVnd: 0,
        receivedDay: 0,
        expiryDay: 180,
      },
      {
        id: 'lot_dig',
        skuId: 'noodle_cup',
        owner: { kind: 'COMPANY', companyId: 'npc_digital' },
        location: { kind: 'WAREHOUSE', companyId: 'npc_digital', regionId: 'industrial' },
        supplierCompanyId: null,
        qty: 10,
        unitCostVnd: 7000,
        costRemainderVnd: 0,
        receivedDay: 0,
        expiryDay: 180,
      },
    ],
    purchaseOrders: [],
    gtOrders: [],
    receivables: [],
    payables: [],
    ledgerBalances: [],
    publicSignals: [],
    ...overrides,
  }
}

describe('pickNpcSetup', () => {
  it('chooses open region and category; COST_LEADER prefers industrial + noodles', () => {
    const state = buildTestState()
    const rng = createTestRng(1)

    const setupCost = pickNpcSetup(state, 'npc_cost', fixtureContentMini, rng)
    expect(setupCost.regionId).toBe('industrial')
    expect(setupCost.categoryId).toBe('C07')

    const setupCoverage = pickNpcSetup(state, 'npc_coverage', fixtureContentMini, rng)
    expect(setupCoverage.regionId).toBe('industrial')
    expect(setupCoverage.categoryId).toBe('C07')

    const setupDigital = pickNpcSetup(state, 'npc_digital', fixtureContentMini, rng)
    expect(setupDigital.regionId).toBe('industrial')
    expect(setupDigital.categoryId).toBe('C07')
  })

  it('selects preferred regions when multiple open regions/categories exist', () => {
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
    const rng = createTestRng(10)

    const costSetup = pickNpcSetup(state, 'npc_cost', multiContent, rng)
    expect(costSetup.regionId).toBe('industrial')
    expect(costSetup.categoryId).toBe('C07')

    const covSetup = pickNpcSetup(state, 'npc_coverage', multiContent, rng)
    expect(covSetup.regionId).toBe('residential')
    expect(covSetup.categoryId).toBe('C01')

    const digSetup = pickNpcSetup(state, 'npc_digital', multiContent, rng)
    expect(['industrial', 'residential']).toContain(digSetup.regionId)
    expect(['C01', 'C07']).toContain(digSetup.categoryId)
  })
})

describe('decideNpcCommands', () => {
  const profiles = ['npc_cost', 'npc_coverage', 'npc_digital'] as const

  it('outputs commands that parse with CommandSchema, at most 6 commands, total PO spend <= cash', () => {
    const state = buildTestState()
    const rng = createTestRng(1)

    for (const companyId of profiles) {
      const company = state.companies.find(c => c.id === companyId)!
      const commands = decideNpcCommands(state, companyId, fixtureContentMini, rng)

      expect(commands.length).toBeGreaterThan(0)
      expect(commands.length).toBeLessThanOrEqual(6)

      let totalPoSpend = 0
      for (const cmd of commands) {
        expect(() => CommandSchema.parse(cmd)).not.toThrow()
        if (cmd.type === 'PLACE_PO') {
          totalPoSpend += cmd.qty * 7000
        }
      }

      expect(totalPoSpend).toBeLessThanOrEqual(company.cash)
    }
  })

  it('handles cash shortfalls gracefully (cash=0 -> zero PO spend, valid commands, <= 6 commands)', () => {
    const stateZeroCash = buildTestState({
      companies: buildTestState().companies.map(c => ({ ...c, cash: 0 })),
    })
    const rng = createTestRng(1)

    for (const companyId of profiles) {
      const commands = decideNpcCommands(stateZeroCash, companyId, fixtureContentMini, rng)

      expect(commands.length).toBeLessThanOrEqual(6)
      let totalPoSpend = 0
      for (const cmd of commands) {
        expect(() => CommandSchema.parse(cmd)).not.toThrow()
        if (cmd.type === 'PLACE_PO') {
          totalPoSpend += cmd.qty * 7000
        }
      }
      expect(totalPoSpend).toBe(0)
    }
  })

  it('is deterministic for the same rng seed', () => {
    const state = buildTestState()

    for (const companyId of profiles) {
      const cmdsA = decideNpcCommands(state, companyId, fixtureContentMini, createTestRng(42))
      const cmdsB = decideNpcCommands(state, companyId, fixtureContentMini, createTestRng(42))
      expect(cmdsA).toEqual(cmdsB)
    }
  })

  it('produces different price levels across the three profiles', () => {
    const state = buildTestState()
    const rng = createTestRng(1)

    const costCmds = decideNpcCommands(state, 'npc_cost', fixtureContentMini, rng)
    const covCmds = decideNpcCommands(state, 'npc_coverage', fixtureContentMini, rng)
    const digCmds = decideNpcCommands(state, 'npc_digital', fixtureContentMini, rng)

    const costPrice = costCmds.find(c => c.type === 'SET_PRICE')?.priceVnd!
    const covPrice = covCmds.find(c => c.type === 'SET_PRICE')?.priceVnd!
    const digPrice = digCmds.find(c => c.type === 'SET_PRICE')?.priceVnd!

    expect(costPrice).toBeDefined()
    expect(covPrice).toBeDefined()
    expect(digPrice).toBeDefined()

    // COST_LEADER (9,000) < DIGITAL_OPTIMIZER (10,000) < COVERAGE_BUILDER (11,000)
    expect(costPrice).toBeLessThan(digPrice)
    expect(digPrice).toBeLessThan(covPrice)
  })

  it('never reads another company policies (fairness pillar)', () => {
    const stateBase = buildTestState()
    const rng1 = createTestRng(7)

    const baseCostCommands = decideNpcCommands(stateBase, 'npc_cost', fixtureContentMini, rng1)
    const baseCoverageCommands = decideNpcCommands(stateBase, 'npc_coverage', fixtureContentMini, rng1)
    const baseDigitalCommands = decideNpcCommands(stateBase, 'npc_digital', fixtureContentMini, rng1)

    // Alter competitor's private policies to extreme / absurd numbers
    const stateAbsurdCompetitor = buildTestState({
      companies: stateBase.companies.map(c => {
        if (c.id === 'competitor') {
          return {
            ...c,
            cash: 0,
            policies: {
              prices: [{ skuId: 'noodle_cup', priceVnd: 1 }],
              deliveryLimits: [{ clusterId: 'factory_gate', skuId: 'noodle_cup', maxPacksPerDay: 1 }],
              replenishment: [{ skuId: 'noodle_cup', minQty: 1, targetQty: 1, maxSpendVnd: 1 }],
            },
          }
        }
        return c
      }),
    })

    const rng2 = createTestRng(7)
    const alteredCostCommands = decideNpcCommands(stateAbsurdCompetitor, 'npc_cost', fixtureContentMini, rng2)
    const alteredCoverageCommands = decideNpcCommands(stateAbsurdCompetitor, 'npc_coverage', fixtureContentMini, rng2)
    const alteredDigitalCommands = decideNpcCommands(stateAbsurdCompetitor, 'npc_digital', fixtureContentMini, rng2)

    // Competitor private policy changes must have ZERO effect on NPC decisions
    expect(alteredCostCommands).toEqual(baseCostCommands)
    expect(alteredCoverageCommands).toEqual(baseCoverageCommands)
    expect(alteredDigitalCommands).toEqual(baseDigitalCommands)
  })

  it('adapts to publicSignals while preserving fairness and different price levels', () => {
    const stateWithSignals = buildTestState({
      publicSignals: [
        {
          companyId: 'competitor',
          name: 'Competitor',
          regionId: 'industrial',
          categoryId: 'C07',
          observedPrices: [{ skuId: 'noodle_cup', priceVnd: 9500 }],
          marketShareBps: 5000,
          activeOutletCount: 3,
        },
      ],
    })
    const rng = createTestRng(1)

    const costCmds = decideNpcCommands(stateWithSignals, 'npc_cost', fixtureContentMini, rng)
    const covCmds = decideNpcCommands(stateWithSignals, 'npc_coverage', fixtureContentMini, rng)
    const digCmds = decideNpcCommands(stateWithSignals, 'npc_digital', fixtureContentMini, rng)

    const costPrice = costCmds.find(c => c.type === 'SET_PRICE')?.priceVnd!
    const covPrice = covCmds.find(c => c.type === 'SET_PRICE')?.priceVnd!
    const digPrice = digCmds.find(c => c.type === 'SET_PRICE')?.priceVnd!

    expect(costPrice).toBeLessThan(digPrice)
    expect(digPrice).toBeLessThan(covPrice)

    // Each command is valid
    for (const cmds of [costCmds, covCmds, digCmds]) {
      expect(cmds.length).toBeLessThanOrEqual(6)
      for (const cmd of cmds) {
        expect(() => CommandSchema.parse(cmd)).not.toThrow()
      }
    }
  })
})
