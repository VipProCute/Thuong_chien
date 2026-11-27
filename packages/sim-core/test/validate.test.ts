import { describe, expect, test } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, type Command } from '@tc/contracts'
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
