import { describe, expect, test } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, fixtureMatchConfig, type Command, type Content } from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { createTechState, TECH_UPKEEP_SUPPLIER } from '../src/tech/lifecycle.ts'
import { validateCommands } from '../src/validate.ts'

const { state, companyId } = fixtureInventoryCase
const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }
const validate = (commands: Command[]) => validateCommands(state, companyId, commands, fixtureContentMini)

describe('validateCommands', () => {
  test('reserves PO spend in draft order without mutating state', () => {
    const input = structuredClone(state)
    input.companies[0]!.cash = 70_000 + input.companies[0]!.workforce.reduce((s, g) => s + g.headcount * g.weeklyWageVnd, 0)
    const snapshot = structuredClone(input)
    const result = validateCommands(input, companyId, [po, po], fixtureContentMini)
    expect(result.accepted.map(row => row.command)).toEqual([po])
    expect(result.rejected.map(row => row.command)).toEqual([po])
    expect(input).toEqual(snapshot)
  })

  test.each<[number, boolean]>([[500_000, false], [699_999, false], [700_000, true], [770_000, true]])(
    'ERROR signed-arrears cash=%s seed=1 week=2: release arrears before clamping, preserve other reservations', (cash, affordable) => {
      const input = structuredClone(state)
      input.round = 2
      input.companies[0] = { ...input.companies[0], cash, workforce: [] }
      input.purchaseOrders = []
      input.payables = [
        { id: 'arrears', companyId, supplierId: TECH_UPKEEP_SUPPLIER, purchaseOrderId: 'upkeep', amountVnd: 400_000, outstandingVnd: 400_000, dueDay: 8 },
        { id: 'other', companyId, supplierId: 'noodle_supplier', purchaseOrderId: 'other', amountVnd: 300_000, outstandingVnd: 300_000, dueDay: 8 },
      ]
      input.techState = createTechState({ seed: 1, content: betaTech, durationWeeks: 52 }, [companyId])
      const tech = input.techState.companies[0]
      tech.shop.week = 2
      tech.everOwnedActiveFamilies = ['hrms']
      tech.products = [{ productId: 'viettel_hrms', familyId: 'hrms', vendorId: 'viettel', stars: 1,
        equipped: true, purchasePaymentsVnd: [betaTech.families.find(row => row.id === 'hrms')!.basePriceVnd], lastUpkeepWeek: 1, suspendedFromWeek: 2,
        arrears: [{ payableId: 'upkeep', week: 1, outstandingVnd: 400_000 }] }]
      const content: Content = { ...fixtureContentMini, tech: betaTech }
      const config = { ...fixtureMatchConfig, seed: 1, weeks: 52 as const }
      const pay: Command = { type: 'PAY_TECH_ARREARS', productId: 'viettel_hrms' }
      const snapshot = structuredClone(input)
      const result = validateCommands(input, companyId, [pay, po, po], content, config)
      expect(result.accepted.some(row => row.command === pay)).toBe(affordable)
      expect(result.accepted.map(row => row.command)).toEqual(affordable ? (cash === 770_000 ? [pay, po] : [pay]) : [])
      if (!affordable) expect(result.rejected[0].reason).toContain('Insufficient cash')
      expect(input).toEqual(snapshot)
    },
  )

  test.each([[], [14, 15, 16], [13, 14, 15, 16], [1, 2, 3, 16]].map(rounds => ({ rounds })))(
    'ERROR validator-dwh-history rounds=$rounds seed=1 week=17: Forecast purchase requires four owner-visible observations', ({ rounds }) => {
      const input = structuredClone(state)
      input.round = 17
      input.companies[0] = { ...input.companies[0], cash: 100_000_000, workforce: [] }
      input.purchaseOrders = []
      input.payables = []
      input.techState = createTechState({ seed: 1, content: betaTech, durationWeeks: 52 }, [companyId])
      const tech = input.techState.companies[0]
      tech.shop.week = 17
      tech.products = [{ productId: 'fpt_dwh', familyId: 'dwh', vendorId: 'fpt', stars: 1,
        equipped: true, purchasePaymentsVnd: [betaTech.families.find(row => row.id === 'dwh')!.basePriceVnd],
        lastUpkeepWeek: 16, suspendedFromWeek: null, arrears: [] }]
      tech.shop.offers[1] = { offerId: 'forecast', slot: 2, generatedWeek: 17, refreshIndex: 0, status: 'AVAILABLE',
        productId: 'fpt_ai_forecast', targetStars: 1, priceVnd: betaTech.families.find(row => row.id === 'ai_forecast')!.basePriceVnd }
      input.researchState = { matchId: input.matchId, throughRound: 16, companies: [{ companyId, throughRound: 16,
        history: rounds.map(round => ({ companyId, round, sectors: [], cashVnd: 0, inventoryCostVnd: 0,
          receivablesVnd: 0, payablesVnd: 0, wagesVnd: 0, profitVnd: 0 })) }] }
      const content: Content = { ...fixtureContentMini, tech: betaTech,
        research: { historyWeeksByStar: [4, 12, 52], forecastMinHistoryWeeks: 4 } }
      const command: Command = { type: 'BUY_OFFER', offerId: 'forecast', equip: true }
      const result = validateCommands(input, companyId, [command], content, { ...fixtureMatchConfig, weeks: 52 })
      expect(result.accepted).toHaveLength(rounds[0] === 13 ? 1 : 0)
      if (rounds[0] !== 13) expect(result.rejected[0].reason).toContain('ineligible')
    },
  )

  test('reserves wages, due payables and open POs before accepting a PO', () => {
    const cost = 70_000, wages = state.companies[0]!.workforce.reduce((s, g) => s + g.headcount * g.weeklyWageVnd, 0)
    const input = structuredClone(state)
    input.companies[0]!.cash = wages + cost - 1
    const rejected = validateCommands(input, companyId, [po], fixtureContentMini).rejected
    expect(rejected).toHaveLength(1)
    expect(rejected[0]!.reason).toContain('thiếu 1 VND')
    input.companies[0]!.cash = wages + cost
    expect(validateCommands(input, companyId, [po, po], fixtureContentMini).accepted).toHaveLength(1)
    input.payables = [{ id: 'ap', companyId, supplierId: 'noodle_supplier', purchaseOrderId: 'x', amountVnd: 1, outstandingVnd: 1, dueDay: 1 }]
    expect(validateCommands(input, companyId, [po], fixtureContentMini).rejected).toHaveLength(1)
  })

  test('rejects wrong phase and unknown company', () => {
    expect(validateCommands({ ...state, phase: 'LOCKED', phaseDeadline: null }, companyId, [po], fixtureContentMini).rejected).toHaveLength(1)
    expect(validateCommands(state, 'foreign_company', [po], fixtureContentMini).rejected).toHaveLength(1)
  })

  test('checks SKU, supplier offer, MOQ, region and partner cluster', () => {
    const commands: Command[] = [
      { type: 'SET_PRICE', skuId: 'unknown', priceVnd: 1 },
      { ...po, supplierId: 'unknown' },
      { ...po, qty: 9 },
      { type: 'EXPAND_OUTLETS', regionId: 'unknown', budgetVnd: 0 },
      { type: 'SET_GT_DELIVERY_LIMIT', skuId: 'noodle_cup', clusterId: 'unknown', maxPacksPerDay: 1 },
    ]
    expect(validate(commands).rejected).toHaveLength(commands.length)
    const noPartners = structuredClone(state)
    noPartners.companies[0]!.partnerOutletIds = []
    expect(validateCommands(noPartners, companyId, fixtureInventoryCase.commands, fixtureContentMini).rejected).toHaveLength(1)
    const wrongCategory = structuredClone(state)
    wrongCategory.companies[0]!.categoryId = 'other'
    expect(validateCommands(wrongCategory, companyId, [po], fixtureContentMini).rejected).toHaveLength(1)
  })

  test('rejects expansion until outlet acquisition costs are defined', () => {
    expect(validate([{ type: 'EXPAND_OUTLETS', regionId: 'industrial', budgetVnd: 1000 }]).rejected).toHaveLength(1)
  })

  test('ERROR checks cumulative workforce changes and accepts free policies seed=1 week=1', () => {
    const commands: Command[] = [
      { type: 'LAYOFF', role: 'sales', count: 2 },
      { type: 'LAYOFF', role: 'sales', count: 1 },
      { type: 'HIRE', role: 'sales', count: 10_000 },
      { type: 'HIRE', role: 'sales', count: 1 },
      { type: 'SET_PRICE_INDEX', indexBps: 9500 },
      ...fixtureInventoryCase.commands,
    ]
    const result = validate(commands)
    expect(result.rejected.map(row => row.command)).toEqual([commands[1], commands[3]])
    expect(result.accepted).toHaveLength(4)
  })

  test.each<[Command, string]>([
    [{ type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 10_000 }, 'Cần DMS 1★ để đặt giá riêng từng SKU'],
    [{ type: 'SET_WAGE', role: 'sales', weeklyVnd: 1_500_000 }, 'Cần HRMS 1★ để đổi lương'],
    [{ type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 10, targetQty: 100, maxSpendVnd: 1_000_000 }, 'Cần ERP 3★ để tự nhập theo min/target'],
    [{ type: 'EXPAND_OUTLETS', regionId: 'residential', budgetVnd: 1_000_000 }, 'Cần DMS 1★ để mở vùng khác'],
  ])('ERROR gates %j seed=1 week=1', (command, reason) => {
    const content = structuredClone(fixtureContentMini)
    content.regions.push({ ...content.regions[0], id: 'residential' })
    expect(validateCommands(state, companyId, [command], content)).toEqual({ accepted: [], rejected: [{ command, reason }] })
  })

  test('ERROR accepts only delivery limits within outstanding partner requests seed=1 week=1', () => {
    const input = structuredClone(state)
    input.companies[0].partnerOutletIds = ['gt_factory_01', 'gt_factory_02']
    const order = input.gtOrders[0]
    input.gtOrders.push(
      { ...order, id: 'partial', outletId: 'gt_factory_02', qty: 30, remainingQty: 20 },
      { ...order, id: 'rival', companyId: 'rival' },
      { ...order, id: 'other_sku', skuId: 'other' },
      { ...order, id: 'other_cluster', clusterId: 'other' },
      { ...order, id: 'nonpartner', outletId: 'gt_factory_03' },
      { ...order, id: 'fulfilled', remainingQty: 0 },
    )
    const command = fixtureInventoryCase.commands[0]
    for (const maxPacksPerDay of [0, 80]) {
      expect(validateCommands(input, companyId, [{ ...command, maxPacksPerDay }], fixtureContentMini).rejected).toEqual([])
    }
    const aboveCap = { ...command, maxPacksPerDay: 81 }
    expect(validateCommands(input, companyId, [aboveCap], fixtureContentMini).rejected).toEqual([
      { command: aboveCap, reason: 'Cụm đối tác chỉ đề nghị mua tối đa 80 gói' },
    ])
    input.gtOrders = []
    expect(validateCommands(input, companyId, [{ ...command, maxPacksPerDay: 1 }], fixtureContentMini).rejected[0].reason).toContain('0 gói')
    expect(validateCommands(input, companyId, [{ ...command, maxPacksPerDay: 0 }], fixtureContentMini).rejected).toEqual([])
  })

  test.each([9499, 11001, 9999.5])('ERROR rejects price index %s outside contract seed=1 week=1', indexBps => {
    expect(validate([{ type: 'SET_PRICE_INDEX', indexBps }]).rejected).toHaveLength(1)
  })

  test('rejects malformed payloads and overflowing PO values', () => {
    const invalid = { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: -1 } as Command
    expect(validate([invalid]).rejected).toHaveLength(1)
    const content = structuredClone(fixtureContentMini)
    content.suppliers[0]!.offers[0]!.unitCostVnd = Number.MAX_SAFE_INTEGER
    expect(validateCommands(state, companyId, [po], content).rejected).toHaveLength(1)
  })
})
