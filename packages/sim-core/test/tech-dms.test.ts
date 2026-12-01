import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, type Content } from '@tc/contracts'
import {
  advanceDmsExpansions, applyDmsCommands, DmsCommandSchema, DmsStateSchema,
  getDmsSalesCapacity, resolveDmsPrice, validateDmsCommands, type DmsInput,
} from '../src/tech/dms.ts'

// Synthetic costs, staffing and delays test mechanics only; none are Beta balance defaults.
function input(): DmsInput {
  const content: Content = structuredClone(fixtureContentMini)
  content.regions.push({ ...content.regions[0], id: 'residential' })
  content.clusters.push({ ...content.clusters[0], id: 'homes', regionId: 'residential' })
  content.outlets.push(...content.outlets.map((row, index) => ({ ...row, id: `gt_home_${index}`, clusterId: 'homes' })))
  content.categories.push({ id: 'C01', name: 'Water', standardUnit: 'litre', storage: 'ambient' })
  content.skus.push({ ...content.skus[0], id: 'noodle_large' }, { ...content.skus[0], id: 'water', categoryId: 'C01' })
  content.cohorts[0].weeklyEnvelopeVnd.C01 = 100
  content.cohorts[0].weeklyDemandUnits.C01 = 1
  content.cohorts.push({ ...structuredClone(content.cohorts[0]), id: 'home_households', regionId: 'residential', clusterId: 'homes' })
  const company = structuredClone(fixtureInventoryCase.state.companies[0])
  company.partnerOutletIds = ['gt_factory_01']
  return {
    company, content, day: 7, activeDmsStars: 1, phase: 'PREPARE', reservedCashVnd: 0, commands: [],
    dms: { companyId: company.id, salesAssignments: [], discounts: [], expansions: [] },
    expansionTerms: [
      { id: 'home_route', regionId: 'industrial', outletIds: ['gt_factory_02'], costVnd: 101, requiredSales: 1, leadTimeDays: 7 },
      { id: 'away_route', regionId: 'residential', outletIds: ['gt_home_0'], costVnd: 203, requiredSales: 1, leadTimeDays: 7 },
    ],
  }
}
function price(value: DmsInput, skuId = 'noodle_cup', outletId = 'gt_factory_01') {
  const { company, dms, content, day, activeDmsStars } = value
  return resolveDmsPrice({ company, dms, content, day, activeDmsStars, skuId, outletId, signedOrder: null })
}
function capacity(value: DmsInput) {
  const { company, dms, content, day, activeDmsStars } = value
  return getDmsSalesCapacity({ company, dms, content, day, activeDmsStars })
}
function apply(value: DmsInput): DmsInput {
  const result = applyDmsCommands(value)
  return { ...value, company: result.company, dms: result.dms, commands: [] }
}
const assign = { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 1 }, { regionId: 'residential', headcount: 1 }] }
const expandHome = { type: 'EXPAND_OUTLETS', regionId: 'industrial', budgetVnd: 101 }
const expandAway = { type: 'EXPAND_OUTLETS', regionId: 'residential', budgetVnd: 203 }

describe('DMS 1-star standalone features', () => {
  it.each([1, 2, 3] as const)('ERROR cumulative %s-star SKU pricing and scoped discount seed=1 week=2', stars => {
    const value = input()
    value.activeDmsStars = stars
    value.commands = [{ type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 10_103 },
      { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 333 }]
    const before = structuredClone(value)
    const validation = validateDmsCommands(value)
    expect(validation).toMatchObject({ accepted: value.commands, rejected: [], reservedCashVnd: 0 })
    const next = apply(value)
    expect(price(next)).toEqual({ source: 'SKU', discountBps: 333, unitPriceVnd: 9766 })
    expect(price(next, 'noodle_large')).toEqual({ source: 'GENERIC', discountBps: 0, unitPriceVnd: 10_000 })
    next.company.partnerOutletIds.push('gt_factory_02')
    expect(price(next, 'noodle_cup', 'gt_factory_02').unitPriceVnd).toBe(10_103)
    expect(next.company.cash).toBe(value.company.cash)
    expect(next.company.workforce).toEqual(value.company.workforce)
    expect(value).toEqual(before)
    expect(apply(value)).toEqual(apply(value))
  })

  it('ERROR downgrade suspends overrides without deleting them seed=1 week=2', () => {
    const value = input()
    value.commands = [{ type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9000 },
      { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 1000 }, assign]
    const next = apply(value)
    const retained = structuredClone(next.dms)
    next.activeDmsStars = null
    next.company.policies.priceIndexBps = 10_123
    expect(price(next)).toEqual({ source: 'GENERIC', discountBps: 0, unitPriceVnd: 10_100 })
    expect(capacity(next)).toEqual([{ regionId: null, headcount: 2, outletsPerDay: 24 }])
    expect(next.dms).toEqual(retained)
    next.activeDmsStars = 1
    expect(price(next).unitPriceVnd).toBe(8100)
    expect(capacity(next)).toEqual([
      { regionId: 'industrial', headcount: 1, outletsPerDay: 12 },
      { regionId: 'residential', headcount: 1, outletsPerDay: 12 },
    ])
  })

  it.each([
    { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9000 },
    { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 1000 }, assign, expandAway,
  ])('ERROR missing entitlement rejects $type seed=1 week=2', command => {
    const value = input()
    value.activeDmsStars = null
    value.commands = [command]
    expect(validateDmsCommands(value).rejected[0].reason).toContain('Requires active DMS 1★')
    expect(() => applyDmsCommands(value)).toThrow('DMS draft rejected')
  })

  it.each([
    { type: 'SET_PRICE', skuId: 'water', priceVnd: 9000 },
    { type: 'SET_PRICE', skuId: 'missing', priceVnd: 9000 },
    { type: 'SET_DISCOUNT', skuId: 'water', outletId: 'gt_factory_01', discountBps: 1000 },
    { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_home_0', discountBps: 1000 },
    { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'unknown', headcount: 1 }] },
    { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 3 }] },
  ])('ERROR scope/headcount rejection $type seed=1 week=2', command => {
    const value = input()
    value.commands = [command]
    expect(validateDmsCommands(value).accepted).toEqual([])
    expect(validateDmsCommands(value).rejected).toHaveLength(1)
  })

  it.each([
    { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: -1 },
    { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: Number.MAX_SAFE_INTEGER + 1 },
    { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 1.5 },
    { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 10_001 },
    { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 0.5 },
    { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 0.5 }] },
    { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 1 }, { regionId: 'industrial', headcount: 1 }] },
    { type: 'SET_REGION_PRICE', skuId: 'noodle_cup', priceVnd: 9000, regionId: 'industrial' },
    { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9000, cash: 100 },
    null,
  ])('ERROR strict input boundary rejects %j seed=1 week=2', command => {
    expect(DmsCommandSchema.safeParse(command).success).toBe(false)
    const value = input()
    value.commands = [command]
    expect(validateDmsCommands(value).rejected[0].reason).toBe('Invalid DMS command')
  })

  it('ERROR signed GT prices never get discounted twice or rewritten seed=1 week=2', () => {
    const value = input()
    value.company.policies.prices[0].priceVnd = 5000
    value.dms.discounts = [{ skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 5000 }]
    const signedOrder = structuredClone(fixtureInventoryCase.state.gtOrders[0])
    const { company, dms, content, day, activeDmsStars } = value
    const quote = { company, dms, content, day, activeDmsStars, skuId: 'noodle_cup', outletId: 'gt_factory_01', signedOrder }
    expect(resolveDmsPrice(quote)).toEqual({ source: 'SIGNED', unitPriceVnd: 10_000, discountBps: 0 })
    expect(resolveDmsPrice({ ...quote, activeDmsStars: null })).toEqual(resolveDmsPrice(quote))
    expect(signedOrder).toEqual(fixtureInventoryCase.state.gtOrders[0])
    expect(() => resolveDmsPrice({ ...quote, signedOrder: { ...signedOrder, companyId: 'rival' } })).toThrow('scope mismatch')
    expect(() => price(value, 'water')).toThrow('sector')
  })

  it.each([0, 10_000])('ERROR discount bound %s has no independent demand/revenue bonus seed=1 week=2', discountBps => {
    const value = input()
    value.commands = [{ type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps }]
    const next = apply(value)
    expect(price(next).unitPriceVnd).toBe(discountBps === 0 ? 10_000 : 0)
    expect(next.company.cash).toBe(value.company.cash)
  })

  it('ERROR replacing policies does not stack previous settings seed=1 week=2', () => {
    const value = input()
    value.commands = [assign, { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 2 }] },
      { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9999 }, { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 8000 },
      { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 1000 },
      { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 0 }]
    const next = apply(value)
    expect(next.company.policies.prices).toEqual([{ skuId: 'noodle_cup', priceVnd: 8000 }])
    expect(next.dms.discounts).toHaveLength(1)
    expect(price(next).unitPriceVnd).toBe(8000)
    expect(capacity(next)).toEqual([{ regionId: 'industrial', headcount: 2, outletsPerDay: 24 }])
  })

  it('ERROR future hires cannot be assigned before their effective day seed=1 week=2', () => {
    const value = input()
    value.company.workforce.push({ ...value.company.workforce[0], effectiveDay: 8, headcount: 1 })
    value.commands = [{ type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 3 }] }]
    expect(validateDmsCommands(value).rejected[0].reason).toContain('headcount')
    expect(capacity(value)[0].outletsPerDay).toBe(24)
    value.day = 8
    expect(validateDmsCommands(value).rejected).toEqual([])
    expect(capacity(apply(value))[0].outletsPerDay).toBe(36)
  })

  it('ERROR expansion is paid once and activates only after the quoted delay seed=1 week=2', () => {
    const value = input()
    value.commands = [assign, expandAway]
    const before = structuredClone(value)
    expect(validateDmsCommands(value).reservedCashVnd).toBe(203)
    const result = applyDmsCommands(value)
    expect(result.company.cash).toBe(value.company.cash - 203)
    expect(result.company.partnerOutletIds).toEqual(value.company.partnerOutletIds)
    expect(result.dms.expansions[0]).toMatchObject({ committedDay: 7, readyDay: 14, completedDay: null })
    const waiting = advanceDmsExpansions({ company: result.company, dms: result.dms, day: 13 })
    expect(waiting).toEqual({ ...result, chargedCostVnd: 0 })
    const completed = advanceDmsExpansions({ company: result.company, dms: result.dms, day: 14 })
    expect(completed.company.partnerOutletIds).toEqual(['gt_factory_01', 'gt_home_0'])
    expect(completed.company.cash).toBe(result.company.cash)
    expect(completed.dms.expansions[0].completedDay).toBe(14)
    expect(advanceDmsExpansions({ company: completed.company, dms: completed.dms, day: 15 })).toEqual(completed)
    expect(completed.company.workforce).toEqual(value.company.workforce)
    expect(value).toEqual(before)
    expect(applyDmsCommands(value)).toEqual(result)
  })

  it('ERROR basic home expansion remains available and signed routes survive downgrade seed=1 week=2', () => {
    const value = input()
    value.activeDmsStars = null
    value.commands = [expandHome]
    expect(validateDmsCommands(value).rejected).toEqual([])
    const home = apply(value)
    expect(home.company.cash).toBe(value.company.cash - 101)
    value.activeDmsStars = 1
    value.commands = [assign, expandAway]
    const away = apply(value)
    away.activeDmsStars = null
    expect(capacity(away)).toEqual([{ regionId: null, headcount: 1, outletsPerDay: 12 }])
    const done = advanceDmsExpansions({ company: away.company, dms: away.dms, day: 14 })
    expect(done.company.partnerOutletIds).toContain('gt_home_0')
    const retry = { ...away, company: done.company, dms: done.dms, day: 14, commands: [expandAway], activeDmsStars: 1 as const }
    expect(validateDmsCommands(retry).rejected[0].reason).toContain('already committed')
  })

  it('ERROR expansion reservations cannot double-spend cash or sales seed=1 week=2', () => {
    const value = input()
    value.company.cash = 304
    value.reservedCashVnd = 1
    value.commands = [assign, expandHome, expandAway]
    const before = structuredClone(value)
    const preview = validateDmsCommands(value)
    expect(preview.reservedCashVnd).toBe(101)
    expect(preview.rejected[0].reason).toContain('cash')
    expect(() => applyDmsCommands(value)).toThrow('DMS draft rejected')
    expect(value).toEqual(before)
    value.reservedCashVnd = 0
    expect(applyDmsCommands(value).company.cash).toBe(0)
    value.expansionTerms[1].requiredSales = 2
    expect(validateDmsCommands(value).rejected[0].reason).toContain('sales')
  })

  it.each(['cost', 'budget', 'missing', 'closed', 'storage', 'wrong-region', 'partner', 'sales', 'duplicate'])(
    'ERROR invalid expansion %s seed=1 week=2', kind => {
      const value = input()
      value.commands = [assign, expandAway]
      if (kind === 'cost') value.company.cash = 202
      if (kind === 'budget') value.commands[1] = { ...expandAway, budgetVnd: 202 }
      if (kind === 'missing') value.expansionTerms = []
      if (kind === 'closed') value.content.regions[1].open = false
      if (kind === 'storage') value.content.outlets[3].storageCapabilities = { ambient: false, chilled: true, frozen: false, fresh: false }, value.content.outlets[3].storage = 'chilled'
      if (kind === 'wrong-region') value.expansionTerms[1].outletIds = ['gt_factory_02']
      if (kind === 'partner') value.expansionTerms[1].outletIds = ['gt_home_0'], value.company.partnerOutletIds.push('gt_home_0')
      if (kind === 'sales') value.commands = [expandAway]
      if (kind === 'duplicate') value.commands.push(expandAway)
      expect(validateDmsCommands(value).rejected.length).toBeGreaterThan(0)
      expect(() => applyDmsCommands(value)).toThrow('DMS draft rejected')
    },
  )

  it('ERROR expansion workforce is reserved until completion seed=1 week=2', () => {
    const value = input()
    value.commands = [assign, expandAway]
    const next = apply(value)
    expect(capacity(next)).toEqual([{ regionId: 'industrial', headcount: 1, outletsPerDay: 12 },
      { regionId: 'residential', headcount: 0, outletsPerDay: 0 }])
    next.commands = [{ type: 'SET_SALES_ASSIGNMENT', assignments: [] }]
    expect(validateDmsCommands(next).rejected[0].reason).toContain('committed')
    const done = advanceDmsExpansions({ company: next.company, dms: next.dms, day: 14 })
    expect(capacity({ ...next, ...done, day: 14 })[1].outletsPerDay).toBe(12)
  })

  it.each(['LOCKED', 'RESOLVING', 'REPORT', 'FINISHED', 'SETUP'] as const)(
    'ERROR %s rejects new commands seed=1 week=2', phase => {
      const value = input()
      value.phase = phase
      value.commands = [expandHome]
      expect(validateDmsCommands(value).rejected[0].reason).toContain('PREPARE')
    },
  )

  it('ERROR empty drafts, draft undo and final entitlement recheck seed=1 week=2', () => {
    const value = input()
    expect(applyDmsCommands(value)).toEqual({ company: value.company, dms: value.dms, chargedCostVnd: 0 })
    value.commands = [assign, expandAway]
    validateDmsCommands(value)
    value.commands = []
    expect(applyDmsCommands(value).company.cash).toBe(value.company.cash)
    value.commands = [{ type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9000 }]
    expect(validateDmsCommands(value).rejected).toEqual([])
    value.activeDmsStars = null
    expect(() => applyDmsCommands(value)).toThrow('Requires active DMS 1★')
  })

  it('ERROR unsafe arithmetic and malformed context fail closed seed=1 week=2', () => {
    const value = input()
    value.company.policies.prices = []
    value.content.skus[0].wholesalePriceVnd = Number.MAX_SAFE_INTEGER
    value.company.policies.priceIndexBps = 11_000
    expect(() => price(value)).toThrow('overflow')
    const huge = input()
    huge.content.roles[0].dailyCapacity = Number.MAX_SAFE_INTEGER
    expect(() => capacity(huge)).toThrow('overflow')
    const mismatched = input()
    mismatched.dms.companyId = 'rival'
    expect(() => validateDmsCommands(mismatched)).toThrow('belong')
    const reserved = input()
    reserved.reservedCashVnd = reserved.company.cash + 1
    expect(() => validateDmsCommands(reserved)).toThrow('Reserved cash')
    const late = input()
    late.commands = [expandHome]
    late.expansionTerms[0].leadTimeDays = 10_000
    expect(() => applyDmsCommands(late)).toThrow()
    expect(late.company.cash).toBe(500_000_000)
    const duplicate = input()
    duplicate.dms.discounts = [{ outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 1 },
      { outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 2 }]
    expect(DmsStateSchema.safeParse(duplicate.dms).success).toBe(false)
  })
})
