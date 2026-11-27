import { describe, expect, test } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, type Command } from '@tc/contracts'
import { validateCommands } from '../src/validate.js'

const { state, companyId } = fixtureInventoryCase
const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 10 }
const validate = (commands: Command[]) => validateCommands(state, companyId, commands, fixtureContentMini)

describe('validateCommands', () => {
  test('reserves PO spend in draft order without mutating state', () => {
    const input = structuredClone(state)
    input.companies[0]!.cash = 70_000
    const snapshot = structuredClone(input)
    const result = validateCommands(input, companyId, [po, po], fixtureContentMini)
    expect(result.accepted.map(row => row.command)).toEqual([po])
    expect(result.rejected.map(row => row.command)).toEqual([po])
    expect(input).toEqual(snapshot)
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

  test('checks cumulative workforce changes and accepts wage and policies', () => {
    const commands: Command[] = [
      { type: 'LAYOFF', role: 'sales', count: 2 },
      { type: 'LAYOFF', role: 'sales', count: 1 },
      { type: 'HIRE', role: 'sales', count: 10_000 },
      { type: 'HIRE', role: 'sales', count: 1 },
      { type: 'SET_WAGE', role: 'sales', weeklyVnd: 0 },
      { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 0 },
      { type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 1, targetQty: 2, maxSpendVnd: 0 },
      ...fixtureInventoryCase.commands,
    ]
    const result = validate(commands)
    expect(result.rejected.map(row => row.command)).toEqual([commands[1], commands[3]])
    expect(result.accepted).toHaveLength(6)
  })

  test('rejects malformed payloads and overflowing PO values', () => {
    const invalid = { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: -1 } as Command
    expect(validate([invalid]).rejected).toHaveLength(1)
    const content = structuredClone(fixtureContentMini)
    content.suppliers[0]!.offers[0]!.unitCostVnd = Number.MAX_SAFE_INTEGER
    expect(validateCommands(state, companyId, [po], content).rejected).toHaveLength(1)
  })
})
