import { describe, expect, it, vi } from 'vitest'
import { ContentSchema, DmsStateSchema as SharedDmsStateSchema, fixtureContentMini, fixtureInventoryCase, type Content } from '@tc/contracts'
import {
  advanceDmsExpansions, applyDmsAutoExpansion, applyDmsCommands, DmsCommandSchema, DmsStateSchema,
  getDmsCampaignReach, getDmsCreditHeadroom, getDmsSalesCapacity, getDmsTargetSegment,
  prepareDmsRoundContent, reconcileDmsEntitlements, resolveDmsExclusiveSupplier, resolveDmsPrice, validateDmsCommands, type DmsInput,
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
  it('ERROR round snapshot validates once and enforces deep immutability seed=1 week=2', () => {
    const value = input()
    const parse = vi.spyOn(ContentSchema, 'parse')
    const validate = vi.spyOn(ContentSchema, 'safeParse')
    try {
      const snapshot = prepareDmsRoundContent(value.content)
      expect(snapshot).toEqual(value.content)
      expect(Object.isFrozen(snapshot.outlets[0])).toBe(true)
      expect(() => { snapshot.outlets[0].creditLimitVnd = -1 }).toThrow(TypeError)
      expect(price({ ...value, content: snapshot }).unitPriceVnd).toBe(10_000)
      capacity({ ...value, content: snapshot })
      exclusiveSupplier({ ...value, content: snapshot })
      expect(parse).toHaveBeenCalledTimes(1)
      expect(validate).not.toHaveBeenCalled()
      value.content.outlets[0].creditLimitVnd = -1
      expect(snapshot.outlets[0].creditLimitVnd).toBeGreaterThanOrEqual(0)
      expect(() => prepareDmsRoundContent(value.content)).toThrow()
    } finally {
      parse.mockRestore(); validate.mockRestore()
    }
  })

  it('ERROR cached content rejects in-place invalid mutations like fresh clones seed=1 week=2', () => {
    const value = input()
    expect(price(value).unitPriceVnd).toBe(10_000)
    value.content.outlets[0].creditLimitVnd = -1
    const fresh = structuredClone(value)
    for (const candidate of [value, fresh]) {
      expect(() => price(candidate)).toThrow('creditLimitVnd')
      expect(() => validateDmsCommands(candidate)).toThrow('creditLimitVnd')
      expect(() => exclusiveSupplier(candidate)).toThrow('creditLimitVnd')
    }
    value.content.outlets[0].creditLimitVnd = 0
    expect(price(value)).toEqual(price(structuredClone(value)))
  })

  it.each([undefined, () => 0, Symbol('invalid'), 1n])(
    'ERROR JSON-omitted invalid content cannot reuse validation %s seed=1 week=2', invalid => {
      const value = input()
      price(value)
      Object.assign(value.content.outlets[0], { unexpected: invalid })
      expect(() => price(value)).toThrow('unexpected')
      expect(() => price({ ...value, content: { ...value.content } })).toThrow('unexpected')
    },
  )

  it('ERROR boxed numeric content cannot reuse validation seed=1 week=2', () => {
    const value = input()
    price(value)
    Object.assign(value.content.outlets[0], { creditLimitVnd: new Number(value.content.outlets[0].creditLimitVnd) })
    expect(() => price(value)).toThrow('creditLimitVnd')
    expect(() => price(structuredClone(value))).toThrow('creditLimitVnd')
  })

  it('ERROR unchanged content skips full parsing and valid mutations revalidate seed=1 week=2', () => {
    const value = input()
    value.activeDmsStars = null
    const parse = vi.spyOn(ContentSchema, 'safeParse')
    try {
      expect(price(value).unitPriceVnd).toBe(10_000)
      price(value)
      capacity(value)
      validateDmsCommands(value)
      exclusiveSupplier(value)
      expect(parse).toHaveBeenCalledTimes(1)
      value.content.skus[0].wholesalePriceVnd = 12_000
      expect(price(value).unitPriceVnd).toBe(12_000)
      expect(parse).toHaveBeenCalledTimes(2)
      price(value)
      expect(parse).toHaveBeenCalledTimes(2)
    } finally {
      parse.mockRestore()
    }
  })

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
    { type: 'SET_SEGMENT_PRICE', skuId: 'noodle_cup', priceVnd: 9000, segment: 'BUDGET' },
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

  it('ERROR workforce loss reconciles retained sales routes without creating staff seed=1 week=2', () => {
    let value = input()
    value.commands = [assign]
    value = apply(value)
    value.company.workforce.find(row => row.role === 'sales')!.headcount = 1
    const before = structuredClone(value)
    expect(capacity(value)).toEqual([
      { regionId: 'industrial', headcount: 1, outletsPerDay: 12 },
      { regionId: 'residential', headcount: 0, outletsPerDay: 0 },
    ])
    expect(capacity({ ...value, dms: { ...value.dms, salesAssignments: [...value.dms.salesAssignments].reverse() } }))
      .toEqual([...capacity(value)].reverse())
    const next = apply(value)
    expect(next.dms.salesAssignments.map(row => row.headcount)).toEqual([1, 0])
    expect(capacity(next)).toEqual(capacity(value))
    expect(value).toEqual(before)
    next.company.workforce.find(row => row.role === 'sales')!.headcount = 0
    expect(capacity(next).every(row => row.headcount === 0)).toBe(true)
  })

  it('ERROR workforce loss keeps signed expansion reservations ahead of routine routes seed=1 week=2', () => {
    const value = input()
    value.commands = [assign, expandAway]
    const next = apply(value)
    next.company.workforce.find(row => row.role === 'sales')!.headcount = 1
    const before = structuredClone(next)
    expect(capacity(next).every(row => row.headcount === 0)).toBe(true)
    const reconciled = apply(next)
    expect(reconciled.dms.salesAssignments.map(row => row.headcount)).toEqual([0, 1])
    expect(reconciled.dms.expansions).toEqual(next.dms.expansions)
    expect(capacity({ ...reconciled, activeDmsStars: null })[0].headcount).toBe(0)
    const done = advanceDmsExpansions({ company: reconciled.company, dms: reconciled.dms, day: 14 })
    expect(capacity({ ...reconciled, ...done, day: 14 })[1].headcount).toBe(1)
    expect(done.company.cash).toBe(next.company.cash)
    next.company.workforce.find(row => row.role === 'sales')!.headcount = 0
    expect(capacity(next).every(row => row.headcount === 0)).toBe(true)
    expect(apply(next).dms.expansions).toEqual(before.dms.expansions)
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

function context(value: DmsInput) {
  const { company, dms, content, day, activeDmsStars } = value
  return { company, dms, content, day, activeDmsStars }
}
function twoStarInput(): DmsInput {
  return { ...input(), activeDmsStars: 2, campaignTerms: [
    { id: 'promo', txId: 'promo_tx', kind: 'PROMOTION', regionId: 'industrial', skuId: 'noodle_cup',
      segment: null, costVnd: 101, dailyProspects: 7, durationDays: 7 },
    { id: 'marketing', txId: 'marketing_tx', kind: 'MARKETING', regionId: 'industrial', skuId: 'noodle_cup',
      segment: null, costVnd: 203, dailyProspects: 11, durationDays: 14 },
  ] }
}
const regionPrice = { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 10_103 }
const target = { type: 'SET_TARGET_SEGMENT', segment: 'BUDGET' }
const creditPolicy = { type: 'SET_DMS_CREDIT_POLICY', outletId: 'gt_factory_01', creditLimitVnd: 1000 }
const promo = { type: 'RUN_PROMOTION', campaignId: 'promo', budgetVnd: 101 }
const marketing = { type: 'RUN_MARKETING', campaignId: 'marketing', budgetVnd: 203 }
function reach(value: DmsInput, availableProspects = 100, segment: 'BUDGET' | 'BALANCED' | 'PREMIUM' = 'BALANCED') {
  return getDmsCampaignReach({ ...context(value), skuId: 'noodle_cup', regionId: 'industrial', segment, availableProspects })
}
function credit(value: DmsInput) {
  return { ...context(value), outletId: 'gt_factory_01', creditLimits: null, receivables: [] }
}

describe('DMS 2-star standalone features', () => {
  it('ERROR absent 2-star fields keep legacy serialized slices unchanged seed=1 week=2', () => {
    const value = input()
    const before = JSON.stringify(value)
    expect(JSON.stringify(DmsStateSchema.parse(value.dms))).toBe(JSON.stringify(value.dms))
    const next = applyDmsCommands(value)
    expect(JSON.stringify(next)).toBe(JSON.stringify({ company: value.company, dms: value.dms, chargedCostVnd: 0 }))
    expect(getDmsTargetSegment(context(value))).toBeNull()
    expect(reach(value)).toBe(0)
    expect(getDmsCreditHeadroom(credit(value))).toBe(10_000_000)
    expect(JSON.stringify(value)).toBe(before)
  })

  it.each(['BUDGET', 'BALANCED', 'PREMIUM', null] as const)(
    'ERROR segment %s replaces rather than stacks targeting seed=1 week=2', segment => {
      const value = twoStarInput()
      value.commands = [target, { type: 'SET_TARGET_SEGMENT', segment }]
      const next = apply(value)
      expect(getDmsTargetSegment(context(next))).toBe(segment)
      expect(next.company).toEqual(value.company)
    },
  )

  it.each([2, 3] as const)('ERROR %s-star regional precedence and integer net prices seed=1 week=2', stars => {
    const value = twoStarInput()
    value.activeDmsStars = stars
    value.company.partnerOutletIds.push('gt_home_0')
    value.commands = [{ type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 8001 }, regionPrice,
      { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 333 }]
    const next = apply(value)
    expect(price(next)).toEqual({ source: 'REGION', unitPriceVnd: 9766, discountBps: 333 })
    expect(price(next, 'noodle_cup', 'gt_home_0')).toEqual({ source: 'SKU', unitPriceVnd: 8001, discountBps: 0 })
    expect(price(next, 'noodle_large').source).toBe('GENERIC')
    next.commands = [{ ...regionPrice, priceVnd: 0 }]
    const free = apply(next)
    expect(price(free).unitPriceVnd).toBe(0)
    expect(free.dms.regionPrices).toHaveLength(1)
    next.activeDmsStars = 1
    expect(price(next)).toEqual({ source: 'SKU', unitPriceVnd: 7734, discountBps: 333 })
    next.activeDmsStars = null
    expect(price(next).source).toBe('GENERIC')
    expect(next.dms.regionPrices).toEqual([{ regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 10_103 }])
    const signedOrder = structuredClone(fixtureInventoryCase.state.gtOrders[0])
    expect(resolveDmsPrice({ ...context(next), skuId: 'noodle_cup', outletId: 'gt_factory_01', signedOrder }))
      .toEqual({ source: 'SIGNED', unitPriceVnd: 10_000, discountBps: 0 })
    next.activeDmsStars = 2
    expect(price(next).source).toBe('REGION')
  })

  it.each([regionPrice, target, creditPolicy, promo, marketing])(
    'ERROR 2-star command $type final rights and PREPARE seed=1 week=2', command => {
      const value = twoStarInput()
      value.commands = [command]
      expect(validateDmsCommands(value).accepted).toEqual([command])
      value.activeDmsStars = 1
      expect(validateDmsCommands(value).rejected[0].reason).toContain('2★')
      expect(() => applyDmsCommands(value)).toThrow('2★')
      value.activeDmsStars = null
      expect(validateDmsCommands(value).rejected).toHaveLength(1)
      value.activeDmsStars = 2
      value.phase = 'LOCKED'
      expect(validateDmsCommands(value).rejected[0].reason).toContain('PREPARE')
    },
  )

  it('ERROR campaigns spend once with balanced expenses, no revenue or minted wallets seed=1 week=2', () => {
    const value = twoStarInput()
    value.commands = [promo, marketing]
    const before = structuredClone(value)
    expect(validateDmsCommands(value)).toMatchObject({ rejected: [], reservedCashVnd: 304 })
    const result = applyDmsCommands(value)
    expect(result.chargedCostVnd).toBe(304)
    expect(result.company.cash).toBe(value.company.cash - 304)
    expect(result.entries).toEqual([
      { txId: 'promo_tx', companyId: value.company.id, week: 1, day: 7, cause: 'dms.promotion',
        lines: [{ account: 'marketing', debit: 101, credit: 0 }, { account: 'cash', debit: 0, credit: 101 }] },
      { txId: 'marketing_tx', companyId: value.company.id, week: 1, day: 7, cause: 'dms.marketing',
        lines: [{ account: 'marketing', debit: 203, credit: 0 }, { account: 'cash', debit: 0, credit: 203 }] },
    ])
    for (const entry of result.entries!) {
      expect(entry.lines.reduce((sum, line) => sum + line.debit - line.credit, 0)).toBe(0)
    }
    const next = { ...value, ...result, commands: [] }
    expect(price(next)).toEqual(price(value))
    expect(next.company.policies).toEqual(value.company.policies)
    expect(next.company.workforce).toEqual(value.company.workforce)
    expect(value).toEqual(before)
    expect(applyDmsCommands(value)).toEqual(result)
    expect(applyDmsCommands({ ...context(next), expansionTerms: [], commands: [], reservedCashVnd: 0, phase: 'PREPARE' }).entries).toBeUndefined()
    expect(validateDmsCommands({ ...value, company: result.company, dms: result.dms }).rejected).toHaveLength(2)
  })

  it('ERROR bounded same-pool campaign reach, expiry, targeting and downgrade seed=1 week=2', () => {
    const value = twoStarInput()
    value.commands = [promo, marketing]
    const next = apply(value)
    const before = structuredClone(next)
    expect(reach(next)).toBe(18)
    expect(reach(next, 9)).toBe(9)
    expect(reach(next, 0)).toBe(0)
    expect(getDmsCampaignReach({ ...context(next), skuId: 'noodle_large', regionId: 'industrial', segment: 'BALANCED', availableProspects: 100 })).toBe(0)
    expect(getDmsCampaignReach({ ...context(next), skuId: 'noodle_cup', regionId: 'residential', segment: 'BALANCED', availableProspects: 100 })).toBe(0)
    expect(reach({ ...next, day: 14 })).toBe(11)
    expect(reach({ ...next, day: 21 })).toBe(0)
    expect(reach({ ...next, activeDmsStars: 1 })).toBe(0)
    expect(reach({ ...next, activeDmsStars: null })).toBe(0)
    expect(next).toEqual(before)
    value.campaignTerms![0].segment = 'BUDGET'
    value.commands = [target, promo]
    const targeted = apply(value)
    expect(getDmsTargetSegment(context(targeted))).toBe('BUDGET')
    expect(reach(targeted, 100, 'BUDGET')).toBe(7)
    expect(reach(targeted, 100, 'PREMIUM')).toBe(0)
    expect(getDmsTargetSegment(context({ ...targeted, activeDmsStars: 1 }))).toBeNull()
    targeted.commands = [{ type: 'SET_TARGET_SEGMENT', segment: null }]
    const cleared = apply(targeted)
    expect(getDmsTargetSegment(context(cleared))).toBeNull()
    expect(reach(cleared, 100, 'PREMIUM')).toBe(0)
    expect(reach(cleared, 100, 'BUDGET')).toBe(7)
    value.commands = [promo]
    expect(validateDmsCommands(value).rejected[0].reason).toContain('audience')
  })

  it('ERROR campaigns and expansions share cash reservations without partial application seed=1 week=2', () => {
    const value = twoStarInput()
    value.company.cash = 405
    value.reservedCashVnd = 1
    value.commands = [expandHome, promo, marketing]
    const before = structuredClone(value)
    expect(validateDmsCommands(value)).toMatchObject({ reservedCashVnd: 202, rejected: [{ command: marketing, reason: 'Insufficient unreserved cash' }] })
    expect(() => applyDmsCommands(value)).toThrow('cash')
    expect(value).toEqual(before)
    value.reservedCashVnd = 0
    expect(applyDmsCommands(value).company.cash).toBe(0)
    value.commands = [promo, promo]
    expect(validateDmsCommands(value)).toMatchObject({ reservedCashVnd: 101, rejected: [{ command: promo, reason: 'Campaign already committed or transaction id reused' }] })
  })

  it('ERROR credit limits respect outlet wallets, company exposure and pending orders seed=1 week=2', () => {
    const value = twoStarInput()
    value.content.outlets[0].creditLimitVnd = 2000
    value.commands = [creditPolicy]
    const next = apply(value)
    const receivables = [
      { id: 'own', companyId: value.company.id, outletId: 'gt_factory_01', invoiceId: 'inv1', amountVnd: 600, outstandingVnd: 400, dueDay: 14 },
      { id: 'rival', companyId: 'rival', outletId: 'gt_factory_01', invoiceId: 'inv2', amountVnd: 1300, outstandingVnd: 1300, dueDay: 14 },
      { id: 'elsewhere', companyId: value.company.id, outletId: 'gt_factory_02', invoiceId: 'inv3', amountVnd: 200, outstandingVnd: 200, dueDay: 14 },
    ]
    const query = { ...credit(next), receivables }
    const before = structuredClone(query)
    expect(getDmsCreditHeadroom(query)).toBe(300)
    expect(getDmsCreditHeadroom({ ...query, creditLimits: { receivableLimitVnd: 700, payableLimitVnd: 0 } })).toBe(100)
    expect(getDmsCreditHeadroom({ ...query, reservedCredits: [{ id: 'pending', companyId: value.company.id, outletId: 'gt_factory_01', amountVnd: 250 }] })).toBe(50)
    expect(getDmsCreditHeadroom({ ...query, reservedCredits: [{ id: 'pending', companyId: 'rival', outletId: 'gt_factory_01', amountVnd: 301 }] })).toBe(0)
    next.commands = [{ ...creditPolicy, creditLimitVnd: 100 }]
    const cut = apply(next)
    expect(getDmsCreditHeadroom({ ...credit(cut), receivables })).toBe(0)
    expect(getDmsCreditHeadroom({ ...credit(cut), receivables, activeDmsStars: 1 })).toBe(300)
    expect(getDmsCreditHeadroom({ ...credit(cut), receivables, activeDmsStars: null })).toBe(300)
    expect(getDmsCreditHeadroom({ ...credit(cut), receivables, creditLimits: { receivableLimitVnd: 100, payableLimitVnd: 0 }, activeDmsStars: 1 })).toBe(0)
    expect(cut.dms.creditPolicies).toEqual([{ outletId: 'gt_factory_01', creditLimitVnd: 100 }])
    expect(query).toEqual(before)
    expect(() => getDmsCreditHeadroom({ ...query, reservedCredits: [{ id: 'own', companyId: value.company.id, outletId: 'gt_factory_01', amountVnd: 1 }] })).toThrow('Duplicate')
    expect(() => getDmsCreditHeadroom({ ...query, outletId: 'gt_home_0' })).toThrow('partner')
  })

  it.each([
    { ...regionPrice, regionId: 'missing' }, { ...regionPrice, skuId: 'water' },
    { ...creditPolicy, outletId: 'gt_home_0' }, { ...creditPolicy, creditLimitVnd: 10_000_001 },
    { ...promo, budgetVnd: 100 }, { ...promo, campaignId: 'marketing' }, { ...marketing, campaignId: 'missing' },
  ])('ERROR invalid 2-star scope or quote %j seed=1 week=2', command => {
    const value = twoStarInput()
    value.commands = [command]
    expect(validateDmsCommands(value).accepted).toEqual([])
    expect(() => applyDmsCommands(value)).toThrow('DMS draft rejected')
  })

  it.each([
    { ...regionPrice, priceVnd: 0.5 }, { ...regionPrice, priceVnd: Number.MAX_SAFE_INTEGER + 1 },
    { ...target, segment: 'unknown' }, { ...creditPolicy, creditLimitVnd: -1 },
    { ...creditPolicy, creditLimitVnd: 0.5 }, { ...promo, budgetVnd: -1 },
    { ...marketing, budgetVnd: Number.MAX_SAFE_INTEGER + 1 }, { ...promo, dailyProspects: 1_000_000 },
  ])('ERROR strict 2-star command boundary %j seed=1 week=2', command => {
    expect(DmsCommandSchema.safeParse(command).success).toBe(false)
  })

  it('ERROR zero credit blocks new debt without cash changes or erased policy seed=1 week=2', () => {
    const value = twoStarInput()
    value.commands = [creditPolicy, { ...creditPolicy, creditLimitVnd: 0 }]
    const next = apply(value)
    expect(next.dms.creditPolicies).toHaveLength(1)
    expect(getDmsCreditHeadroom(credit(next))).toBe(0)
    expect(next.company).toEqual(value.company)
    expect(getDmsCreditHeadroom({ ...credit(next), activeDmsStars: 1 })).toBe(10_000_000)
    expect(getDmsCreditHeadroom(credit(next))).toBe(0)
  })

  it('ERROR persisted 2-star scopes and campaign identities fail closed seed=1 week=2', () => {
    const value = twoStarInput()
    value.commands = [promo]
    const next = apply(value)
    const badScope = structuredClone(next)
    badScope.dms.campaigns![0].skuId = 'missing'
    expect(() => reach(badScope)).toThrow('scope')
    const future = structuredClone(next)
    future.dms.campaigns![0].committedDay += 1
    future.dms.campaigns![0].endDay += 1
    expect(() => reach(future)).toThrow('commitment')
    const duplicate = structuredClone(next)
    duplicate.dms.campaigns!.push({ ...duplicate.dms.campaigns![0], id: 'different' })
    expect(DmsStateSchema.safeParse(duplicate.dms).success).toBe(false)
    next.campaignTerms![1].txId = 'promo_tx'
    next.campaignTerms = [next.campaignTerms![1]]
    next.commands = [marketing]
    expect(validateDmsCommands(next).rejected[0].reason).toContain('transaction id')
    const huge = twoStarInput()
    huge.campaignTerms!.forEach(row => { row.dailyProspects = Number.MAX_SAFE_INTEGER })
    huge.commands = [promo, marketing]
    expect(reach(apply(huge), Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER)
  })

  it('ERROR malformed campaign data and credit overflow fail closed seed=1 week=2', () => {
    const value = twoStarInput()
    value.commands = [promo]
    value.campaignTerms![0].dailyProspects = 0.5
    expect(() => applyDmsCommands(value)).toThrow()
    value.campaignTerms![0].dailyProspects = 1
    value.campaignTerms![1].txId = 'promo_tx'
    expect(() => validateDmsCommands(value)).toThrow('Ambiguous')
    value.campaignTerms![1].txId = 'marketing_tx'
    value.campaignTerms![0].durationDays = 10_000
    expect(() => applyDmsCommands(value)).toThrow()
    value.campaignTerms![0].durationDays = 7
    value.campaignTerms![0].skuId = 'water'
    expect(validateDmsCommands(value).rejected[0].reason).toContain('scope')
    value.campaignTerms![0].skuId = 'noodle_cup'
    value.content.regions[0].open = false
    expect(validateDmsCommands(value).rejected).toHaveLength(1)
    value.content.regions[0].open = true
    value.day = 0
    expect(validateDmsCommands(value).rejected[0].reason).toContain('match day')
    const huge = Number.MAX_SAFE_INTEGER
    expect(() => getDmsCreditHeadroom({ ...credit(twoStarInput()), reservedCredits: [
      { id: 'one', companyId: value.company.id, outletId: 'gt_factory_01', amountVnd: huge },
      { id: 'two', companyId: value.company.id, outletId: 'gt_factory_01', amountVnd: 1 },
    ] })).toThrow('overflow')
    expect(() => reach(twoStarInput(), -1)).toThrow()
    const duplicate = twoStarInput()
    duplicate.dms.regionPrices = [regionPrice, regionPrice].map(({ type: _type, ...row }) => row)
    expect(DmsStateSchema.safeParse(duplicate.dms).success).toBe(false)
  })
})

function threeStarInput(): DmsInput {
  return { ...twoStarInput(), activeDmsStars: 3, day: 14, exclusiveTerms: [
    { id: 'exclusive', txId: 'exclusive_tx', outletId: 'gt_factory_01', skuId: 'noodle_cup', costVnd: 307, durationDays: 7 },
  ] }
}
const segmentPrice = { type: 'SET_SEGMENT_PRICE', regionId: 'industrial', skuId: 'noodle_cup', segment: 'BUDGET', priceVnd: 9001 } as const
const autoPrice = { type: 'SET_DMS_AUTO_PRICE', regionId: 'industrial', skuId: 'noodle_cup', enabled: true,
  priceBps: 10_000, minPriceVnd: 8000, maxPriceVnd: 11_000 } as const
const rivalRule = { ...autoPrice, type: 'SET_COMPETITOR_RULE', rivalCompanyId: 'rival', priceBps: 9500 } as const
const autoExpand = { type: 'SET_DMS_AUTO_EXPAND', enabled: true, regionIds: ['industrial', 'residential'], budgetVnd: 304 }
const exclusive = { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: 'exclusive', budgetVnd: 307 }
function quote3(value: DmsInput, extra: Partial<Parameters<typeof resolveDmsPrice>[0]> = {}) {
  return resolveDmsPrice({ ...context(value), skuId: 'noodle_cup', outletId: 'gt_factory_01', signedOrder: null,
    previousPublicReport: { week: 1, prices: [
      { companyId: 'rival', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 10_103 },
      { companyId: value.company.id, regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 10_501 },
    ] }, ...extra })
}
function exclusiveSupplier(value: DmsInput, day = value.day) {
  return resolveDmsExclusiveSupplier({ content: value.content, day, outletId: 'gt_factory_01', skuId: 'noodle_cup',
    contracts: value.dms.exclusives ?? [] })
}

describe('T298 saved DMS scopes after partner loss', () => {
  it('ERROR saved outlet settings and completed expansion survive partner loss seed=1 week=3', () => {
    const value = threeStarInput()
    value.commands = [exclusive,
      { type: 'SET_DISCOUNT', outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 100 },
      { type: 'SET_DMS_CREDIT_POLICY', outletId: 'gt_factory_01', creditLimitVnd: 100 },
      { type: 'EXPAND_OUTLETS', regionId: 'industrial', budgetVnd: 101 }]
    let next = apply(value)
    const completed = advanceDmsExpansions({ company: next.company, dms: next.dms, day: 21 })
    next = { ...next, company: completed.company, dms: completed.dms, day: 21 }
    next.company.partnerOutletIds = []
    const before = structuredClone(next)
    expect(validateDmsCommands(next).rejected).toEqual([])
    expect(apply(next).dms).toEqual(next.dms)
    expect(reconcileDmsEntitlements(context(next))).toEqual(next.dms)
    expect(advanceDmsExpansions({ company: next.company, dms: next.dms, day: next.day }).company.partnerOutletIds).toEqual([])
    expect(exclusiveSupplier(next, 20)).toBe(next.company.id)
    next.commands = [
      { type: 'SET_DISCOUNT', outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 200 },
      { type: 'SET_DMS_CREDIT_POLICY', outletId: 'gt_factory_01', creditLimitVnd: 1 }, exclusive,
    ]
    expect(validateDmsCommands(next).accepted).toEqual([])
    expect(validateDmsCommands(next).rejected.every(row => /partner|scope/.test(row.reason))).toBe(true)
    next.commands = []
    expect(next).toEqual(before)
    next.dms.discounts[0].outletId = 'missing'
    expect(() => validateDmsCommands(next)).toThrow('scope')
  })
})

describe('DMS shared state ordering', () => {
  it('ERROR every transition canonicalizes reversed scopes and nested ids seed=1 week=2', () => {
    const value = threeStarInput()
    value.company.partnerOutletIds.push('gt_home_0')
    value.expansionTerms[0].outletIds = ['gt_factory_03', 'gt_factory_02']
    value.expansionTerms[1].outletIds = ['gt_home_2', 'gt_home_1']
    value.exclusiveTerms!.push({ ...value.exclusiveTerms![0], id: 'another_exclusive', txId: 'another_tx', skuId: 'noodle_large' })
    value.commands = [{ ...assign, assignments: [...assign.assignments].reverse() }, expandHome, expandAway,
      { ...autoExpand, regionIds: [...autoExpand.regionIds].reverse() }, promo, marketing, exclusive,
      { ...exclusive, exclusiveId: 'another_exclusive' }]
    for (const regionId of ['residential', 'industrial']) {
      for (const skuId of ['noodle_large', 'noodle_cup']) {
        value.commands.push({ ...regionPrice, regionId, skuId }, { ...autoPrice, regionId, skuId },
          { ...rivalRule, regionId, skuId }, { ...segmentPrice, regionId, skuId, segment: 'PREMIUM' },
          { ...segmentPrice, regionId, skuId })
      }
    }
    for (const outletId of ['gt_home_0', 'gt_factory_01']) {
      value.commands.push({ ...creditPolicy, outletId },
        { type: 'SET_DISCOUNT', outletId, skuId: 'noodle_cup', discountBps: 100 })
    }
    const before = structuredClone(value)
    const result = applyDmsCommands(value)
    expect(SharedDmsStateSchema.parse(result.dms)).toEqual(result.dms)
    expect(result.dms.autoExpand!.regionIds).toEqual(['industrial', 'residential'])
    expect(result.dms.expansions.map(row => row.id)).toEqual(['away_route', 'home_route'])
    expect(value).toEqual(before)

    const reversed = structuredClone(result.dms)
    for (const field of ['salesAssignments', 'discounts', 'expansions', 'regionPrices', 'creditPolicies',
      'campaigns', 'segmentPrices', 'competitorRules', 'autoPrices', 'exclusives'] as const) reversed[field]!.reverse()
    for (const row of reversed.expansions) row.outletIds.reverse()
    reversed.autoExpand!.regionIds.reverse()
    expect(SharedDmsStateSchema.safeParse(reversed).success).toBe(false)
    const next = { ...value, company: result.company, dms: reversed, commands: [] }
    const snapshot = structuredClone(next)
    const advanced = advanceDmsExpansions({ company: next.company, dms: reversed, day: 21 })
    for (const state of [reconcileDmsEntitlements(context(next)), applyDmsCommands(next).dms,
      applyDmsAutoExpansion(next).dms, advanced.dms]) {
      expect(SharedDmsStateSchema.parse(state)).toEqual(state)
    }
    expect(advanced.company.partnerOutletIds).toEqual([...next.company.partnerOutletIds,
      ...reversed.expansions.flatMap(row => row.outletIds)])
    expect(next).toEqual(snapshot)
  })
})

describe('DMS 3-star standalone features', () => {
  it('ERROR absent opt-ins preserve legacy bytes and never automate seed=1 week=2', () => {
    const value = threeStarInput(), before = JSON.stringify(value)
    expect(JSON.stringify(DmsStateSchema.parse(value.dms))).toBe(JSON.stringify(value.dms))
    expect(applyDmsCommands(value)).toEqual({ company: value.company, dms: value.dms, chargedCostVnd: 0 })
    expect(applyDmsAutoExpansion(value)).toMatchObject({ company: value.company, dms: value.dms, chargedCostVnd: 0, accepted: [], rejected: [] })
    expect(quote3(value)).toEqual(price(value))
    expect(exclusiveSupplier(value)).toBeNull()
    expect(JSON.stringify(value)).toBe(before)
  })

  it('ERROR segment precedence, scopes, replacement and fallback seed=1 week=2', () => {
    const value = threeStarInput()
    value.company.partnerOutletIds.push('gt_home_0')
    value.commands = [{ type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 8001 }, regionPrice,
      { ...segmentPrice, priceVnd: 12_001 }, segmentPrice,
      { type: 'SET_DISCOUNT', skuId: 'noodle_cup', outletId: 'gt_factory_01', discountBps: 333 }]
    const next = apply(value), before = structuredClone(value)
    expect(next.dms.segmentPrices).toHaveLength(1)
    expect(quote3(next, { segment: 'BUDGET' })).toEqual({ source: 'SEGMENT', unitPriceVnd: 8701, discountBps: 333 })
    expect(quote3(next, { segment: 'PREMIUM' }).source).toBe('REGION')
    expect(quote3(next, { segment: 'BUDGET', outletId: 'gt_home_0' }).source).toBe('SKU')
    expect(quote3(next, { segment: 'BUDGET', skuId: 'noodle_large' }).source).toBe('GENERIC')
    for (const [stars, source] of [[2, 'REGION'], [1, 'SKU'], [null, 'GENERIC']] as const) {
      expect(quote3({ ...next, activeDmsStars: stars }, { segment: 'BUDGET' }).source).toBe(source)
    }
    expect(quote3(next, { segment: 'BUDGET', signedOrder: fixtureInventoryCase.state.gtOrders[0] }))
      .toEqual({ source: 'SIGNED', unitPriceVnd: 10_000, discountBps: 0 })
    next.commands = [{ ...segmentPrice, priceVnd: 0 }]
    expect(quote3(apply(next), { segment: 'BUDGET' }).unitPriceVnd).toBe(0)
    expect(value).toEqual(before)
  })

  it('ERROR rival rules only read previous-week public scoped prices seed=1 week=2', () => {
    const next = apply({ ...threeStarInput(), commands: [regionPrice, rivalRule] }), before = structuredClone(threeStarInput())
    expect(quote3(next)).toEqual({ source: 'COMPETITOR', unitPriceVnd: 9597, discountBps: 0 })
    expect(quote3(next, { previousPublicReport: undefined }).source).toBe('REGION')
    expect(quote3(next, { previousPublicReport: { week: 1, prices: [] } }).source).toBe('REGION')
    const row = { companyId: 'rival', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 1 }
    expect(quote3(next, { previousPublicReport: { week: 1, prices: [row] } }).unitPriceVnd).toBe(8000)
    expect(quote3(next, { previousPublicReport: { week: 1, prices: [{ ...row, priceVnd: 1_000_000 }] } }).unitPriceVnd).toBe(11_000)
    for (const wrong of [{ ...row, companyId: 'another' }, { ...row, regionId: 'residential' }, { ...row, skuId: 'noodle_large' }]) {
      expect(quote3(next, { previousPublicReport: { week: 1, prices: [wrong] } }).source).toBe('REGION')
    }
    expect(() => quote3(next, { previousPublicReport: { week: 2, prices: [row] } })).toThrow('previous week')
    expect(() => quote3({ ...next, day: 21 })).toThrow('previous week')
    expect(() => quote3(next, { previousPublicReport: { week: 1, prices: [row, row] } })).toThrow()
    expect(() => quote3(next, { previousPublicReport: { week: 1, prices: [{ ...row, skuId: 'missing' }] } })).toThrow('scope')
    expect(quote3(apply({ ...next, commands: [{ ...rivalRule, enabled: false }] })).source).toBe('REGION')
    expect(next.company).toEqual(before.company)
  })

  it('ERROR auto-price is opt-in, bounded, reversible and below segment overrides seed=1 week=2', () => {
    const value = threeStarInput()
    const next = apply({ ...value, commands: [autoPrice] }), before = structuredClone(next)
    expect(quote3(next)).toEqual({ source: 'AUTO', unitPriceVnd: 10_501, discountBps: 0 })
    expect(quote3(next, { previousPublicReport: undefined }).source).toBe('SKU')
    expect(quote3(next, { previousPublicReport: { week: 1, prices: [] } }).source).toBe('SKU')
    const both = apply({ ...next, commands: [rivalRule] })
    expect(quote3(both)).toEqual({ source: 'AUTO', unitPriceVnd: 9597, discountBps: 0 })
    expect(quote3(apply({ ...both, commands: [segmentPrice] }), { segment: 'BUDGET' }).source).toBe('SEGMENT')
    expect(quote3(apply({ ...next, commands: [{ ...autoPrice, minPriceVnd: 11_111, maxPriceVnd: 11_111 }] })).unitPriceVnd).toBe(11_111)
    expect(quote3(apply({ ...next, commands: [{ ...autoPrice, priceBps: 12_000 }] })).unitPriceVnd).toBe(11_000)
    expect(quote3(apply({ ...next, commands: [{ ...autoPrice, priceBps: 0, minPriceVnd: 0 }] })).unitPriceVnd).toBe(0)
    expect(quote3(apply({ ...next, commands: [{ ...autoPrice, enabled: false }] })).source).toBe('SKU')
    expect(next).toEqual(before)
    expect(apply({ ...value, commands: [autoPrice] })).toEqual(next)
  })

  it.each([segmentPrice, rivalRule, autoPrice, autoExpand, exclusive])(
    'ERROR 3-star final rights and PREPARE for $type seed=1 week=2', command => {
      const value = threeStarInput()
      value.commands = [command]
      expect(validateDmsCommands(value).accepted).toEqual([command])
      for (const stars of [2, 1, null] as const) {
        value.activeDmsStars = stars
        expect(validateDmsCommands(value).rejected).toHaveLength(1)
        expect(() => applyDmsCommands(value)).toThrow('Requires active DMS')
      }
      value.activeDmsStars = 3
      value.phase = 'LOCKED'
      expect(validateDmsCommands(value).rejected[0].reason).toContain('PREPARE')
    },
  )

  it('ERROR downgrade retains settings and obligations but requires automation re-enable seed=1 week=2', () => {
    const next = apply({ ...threeStarInput(), commands: [regionPrice, segmentPrice, rivalRule, autoPrice, autoExpand, exclusive] })
    const before = structuredClone(next), dms = reconcileDmsEntitlements({ ...context(next), activeDmsStars: 2 })
    expect(dms.autoPrices![0].enabled).toBe(false)
    expect(dms.competitorRules![0].enabled).toBe(false)
    expect(dms.autoExpand!.enabled).toBe(false)
    expect(dms.segmentPrices).toEqual(next.dms.segmentPrices)
    expect(dms.exclusives).toEqual(next.dms.exclusives)
    expect(quote3({ ...next, dms, activeDmsStars: 2 }, { segment: 'BUDGET' }).source).toBe('REGION')
    expect(quote3({ ...next, dms }).source).toBe('REGION')
    expect(applyDmsAutoExpansion({ ...next, dms }).chargedCostVnd).toBe(0)
    expect(exclusiveSupplier({ ...next, dms, activeDmsStars: null })).toBe(next.company.id)
    expect(applyDmsCommands({ ...next, activeDmsStars: 2 }).dms).toEqual(dms)
    const enabled = apply({ ...next, dms, commands: [autoPrice] })
    expect(quote3(enabled).source).toBe('AUTO')
    expect(enabled.dms.competitorRules![0].enabled).toBe(false)
    expect(enabled.dms.autoExpand!.enabled).toBe(false)
    expect(next).toEqual(before)
  })

  it('ERROR auto expansion shares one budget, cash, sales and delay with manual commitments seed=1 week=2', () => {
    const value = threeStarInput(), next = apply({ ...value, commands: [assign, autoExpand] }), before = structuredClone(value)
    expect(next.company.cash).toBe(value.company.cash)
    const result = applyDmsAutoExpansion(next)
    expect(result).toMatchObject({ chargedCostVnd: 304, reservedCashVnd: 304, rejected: [] })
    expect(result.accepted).toHaveLength(2)
    expect(result.company.cash).toBe(value.company.cash - 304)
    expect(result.company.partnerOutletIds).toEqual(value.company.partnerOutletIds)
    expect(result.dms.expansions.map(row => row.readyDay)).toEqual([21, 21])
    expect(result.company.workforce).toEqual(value.company.workforce)
    expect(result.company).toEqual({ ...value.company, cash: value.company.cash - result.chargedCostVnd })
    expect(applyDmsAutoExpansion(next)).toEqual(result)
    expect(applyDmsAutoExpansion({ ...next, company: result.company, dms: result.dms }).chargedCostVnd).toBe(0)
    expect(advanceDmsExpansions({ company: result.company, dms: result.dms, day: 21 }).company.partnerOutletIds).toEqual(['gt_factory_01', 'gt_home_0', 'gt_factory_02'])
    const bounded = applyDmsAutoExpansion(apply({ ...next, commands: [{ ...autoExpand, budgetVnd: 303 }] }))
    expect(bounded.chargedCostVnd).toBe(101)
    expect(bounded.rejected[0].reason).toContain('budget')
    const ordered = apply({ ...next, commands: [{ ...autoExpand, regionIds: ['residential', 'industrial'], budgetVnd: 203 }] })
    expect(ordered.dms.autoExpand!.regionIds).toEqual(['industrial', 'residential'])
    expect(applyDmsAutoExpansion(ordered).dms.expansions[0].regionId).toBe('industrial')
    const manual = apply({ ...next, commands: [expandHome] })
    expect(applyDmsAutoExpansion(manual).chargedCostVnd).toBe(203)
    const reserved = applyDmsAutoExpansion({ ...next, company: { ...next.company, cash: 304 }, reservedCashVnd: 1 })
    expect(reserved.chargedCostVnd).toBe(101)
    expect(reserved.rejected[0].reason).toContain('cash')
    expect(applyDmsAutoExpansion({ ...next, company: { ...next.company, cash: 304 } }).company.cash).toBe(0)
    expect(value).toEqual(before)
  })

  it('ERROR automatic expansion budget persists through retries and re-enabling within a week seed=1 week=2', () => {
    const value = apply({ ...threeStarInput(), commands: [{ ...autoExpand, regionIds: ['industrial'], budgetVnd: 101 }] })
    const first = applyDmsAutoExpansion(value)
    expect(first.dms.expansions[0].automated).toBe(true)
    const retry = { ...value, company: first.company, dms: first.dms }
    retry.expansionTerms[0] = { ...retry.expansionTerms[0], id: 'another_route', outletIds: [retry.content.outlets[2].id] }
    const before = structuredClone(retry)
    expect(applyDmsAutoExpansion(retry).chargedCostVnd).toBe(0)
    const enabled = apply({ ...retry, commands: [{ ...autoExpand, regionIds: ['industrial'], budgetVnd: 101 }] })
    expect(applyDmsAutoExpansion(enabled).chargedCostVnd).toBe(0)
    expect(applyDmsAutoExpansion({ ...enabled, day: 15 }).chargedCostVnd).toBe(101)
    expect(retry).toEqual(before)
  })

  it('ERROR persisted 3-star policies have unique scopes seed=1 week=2', () => {
    const value = apply({ ...threeStarInput(), commands: [segmentPrice, autoPrice, rivalRule] })
    for (const field of ['segmentPrices', 'autoPrices', 'competitorRules'] as const) {
      const rows = value.dms[field]!
      expect(DmsStateSchema.safeParse({ ...value.dms, [field]: [...rows, rows[0]] }).success).toBe(false)
    }
  })

  it.each(['sales', 'storage', 'closed', 'missing', 'future-staff', 'locked', 'disabled', 'downgrade'])(
    'ERROR automation cannot bypass expansion constraints %s seed=1 week=2', kind => {
      const value = apply({ ...threeStarInput(), commands: [assign, { ...autoExpand, regionIds: ['residential'] }] })
      if (kind === 'sales') value.dms.salesAssignments = [{ regionId: 'industrial', headcount: 2 }]
      if (kind === 'storage') {
        value.content.outlets[3].storageCapabilities = { ambient: false, chilled: true, frozen: false, fresh: false }
        value.content.outlets[3].storage = 'chilled'
      }
      if (kind === 'closed') value.content.regions[1].open = false
      if (kind === 'missing') value.expansionTerms = []
      if (kind === 'future-staff') value.company.workforce.forEach(row => { row.effectiveDay = 15 })
      if (kind === 'locked') value.phase = 'LOCKED'
      if (kind === 'disabled') value.dms.autoExpand!.enabled = false
      if (kind === 'downgrade') value.activeDmsStars = 2
      const before = structuredClone(value)
      expect(applyDmsAutoExpansion(value).chargedCostVnd).toBe(0)
      expect(value).toEqual(before)
    },
  )

  it('ERROR exclusive fees balance, paid once, scope offers and survive downgrade until expiry seed=1 week=2', () => {
    const value = threeStarInput(), before = structuredClone(value)
    value.commands = [exclusive]
    expect(validateDmsCommands(value)).toMatchObject({ rejected: [], reservedCashVnd: 307 })
    const result = applyDmsCommands(value), next = { ...value, company: result.company, dms: result.dms, commands: [] }
    expect(result.company.cash).toBe(value.company.cash - 307)
    expect(result.entries).toEqual([{
      txId: 'exclusive_tx', companyId: value.company.id, week: 2, day: 7, cause: 'dms.exclusive',
      lines: [{ account: 'marketing', debit: 307, credit: 0 }, { account: 'cash', debit: 0, credit: 307 }],
    }])
    expect(result.entries![0].lines.reduce((sum, row) => sum + row.debit - row.credit, 0)).toBe(0)
    expect(exclusiveSupplier(next)).toBe(value.company.id)
    expect(exclusiveSupplier({ ...next, activeDmsStars: null }, 20)).toBe(value.company.id)
    expect(exclusiveSupplier(next, 21)).toBeNull()
    expect(resolveDmsExclusiveSupplier({ content: next.content, day: 14, outletId: 'gt_factory_02', skuId: 'noodle_cup', contracts: next.dms.exclusives! })).toBeNull()
    expect(resolveDmsExclusiveSupplier({ content: next.content, day: 14, outletId: 'gt_factory_01', skuId: 'noodle_large', contracts: next.dms.exclusives! })).toBeNull()
    expect(quote3(next)).toEqual(quote3(value))
    expect(quote3(next, { signedOrder: fixtureInventoryCase.state.gtOrders[0] }).source).toBe('SIGNED')
    expect(validateDmsCommands({ ...next, commands: [exclusive] }).rejected[0].reason).toContain('already committed')
    expect(result.company).toEqual({ ...value.company, cash: value.company.cash - result.chargedCostVnd })
    expect(value).toEqual({ ...before, commands: [exclusive] })
    expect(applyDmsCommands(value)).toEqual(result)
  })

  it('ERROR competing exclusives reject overlap but allow expiry renewal seed=1 week=2', () => {
    const next = apply({ ...threeStarInput(), commands: [exclusive] })
    const rival = { ...next.dms.exclusives![0], id: 'rival_contract', txId: 'rival_tx', companyId: 'rival' }
    const contender = { ...threeStarInput(), rivalExclusives: [rival], commands: [exclusive] }
    expect(validateDmsCommands(contender).rejected[0].reason).toContain('already exclusive')
    expect(() => applyDmsCommands(contender)).toThrow('already exclusive')
    expect(() => resolveDmsExclusiveSupplier({ content: next.content, day: 14, outletId: 'gt_factory_01', skuId: 'noodle_cup',
      contracts: [rival, ...next.dms.exclusives!] })).toThrow('Overlapping')
    contender.day = 21
    expect(validateDmsCommands(contender).rejected).toEqual([])
    expect(exclusiveSupplier(apply(contender))).toBe(contender.company.id)
    next.day = 21
    next.exclusiveTerms![0] = { ...next.exclusiveTerms![0], id: 'renewed', txId: 'renewed_tx' }
    expect(exclusiveSupplier(apply({ ...next, commands: [{ ...exclusive, exclusiveId: 'renewed' }] }))).toBe(next.company.id)
  })

  it('ERROR exclusive fees share reservations and transaction identities with campaigns seed=1 week=2', () => {
    const value = { ...threeStarInput(), commands: [promo, exclusive], reservedCashVnd: 1 }
    value.company.cash = 408
    const before = structuredClone(value)
    expect(validateDmsCommands(value)).toMatchObject({ reservedCashVnd: 101, rejected: [{ command: exclusive, reason: 'Insufficient unreserved cash' }] })
    expect(() => applyDmsCommands(value)).toThrow('cash')
    expect(value).toEqual(before)
    value.reservedCashVnd = 0
    expect(applyDmsCommands(value).company.cash).toBe(0)
    value.exclusiveTerms![0].txId = 'promo_tx'
    expect(validateDmsCommands(value).rejected[0].reason).toContain('transaction id')
    value.commands = [exclusive, promo]
    expect(validateDmsCommands(value).rejected[0].reason).toContain('transaction id')
  })

  it.each([
    { ...segmentPrice, skuId: 'water' }, { ...segmentPrice, regionId: 'missing' },
    { ...rivalRule, rivalCompanyId: fixtureInventoryCase.state.companies[0].id }, { ...rivalRule, regionId: 'missing' },
    { ...autoPrice, skuId: 'water' }, { ...autoExpand, regionIds: ['missing'] },
    { ...exclusive, exclusiveId: 'missing' }, { ...exclusive, budgetVnd: 306 },
  ])('ERROR invalid 3-star scope or quote %j seed=1 week=2', command => {
    const value = { ...threeStarInput(), commands: [command] }
    expect(validateDmsCommands(value).accepted).toEqual([])
    expect(() => applyDmsCommands(value)).toThrow('DMS draft rejected')
  })

  it.each([
    { ...segmentPrice, priceVnd: 0.5 }, { ...segmentPrice, segment: 'unknown' }, { ...segmentPrice, priceVnd: Number.MAX_SAFE_INTEGER + 1 },
    { ...autoPrice, enabled: 'yes' }, { ...autoPrice, minPriceVnd: 11_001 }, { ...autoPrice, priceBps: -1 },
    { ...autoPrice, priceBps: 0.5 }, { ...rivalRule, priceBps: Number.MAX_SAFE_INTEGER + 1 },
    { ...rivalRule, previousPublicReport: {} }, { ...autoExpand, regionIds: [] }, { ...autoExpand, regionIds: ['industrial', 'industrial'] },
    { ...autoExpand, budgetVnd: -1 }, { ...exclusive, costVnd: 1 }, { ...exclusive, budgetVnd: 0.5 },
  ])('ERROR strict 3-star command input %j seed=1 week=2', command => {
    expect(DmsCommandSchema.safeParse(command).success).toBe(false)
    expect(validateDmsCommands({ ...threeStarInput(), commands: [command] }).rejected[0].reason).toBe('Invalid DMS command')
  })

  it('ERROR malformed scopes, commitments and arithmetic fail closed seed=1 week=2', () => {
    const value = { ...threeStarInput(), commands: [exclusive] }
    value.exclusiveTerms![0].outletId = 'gt_factory_02'
    expect(validateDmsCommands(value).rejected[0].reason).toContain('scope')
    value.exclusiveTerms![0].outletId = 'gt_factory_01'
    value.exclusiveTerms![0].skuId = 'water'
    expect(validateDmsCommands(value).rejected[0].reason).toContain('scope')
    value.exclusiveTerms![0].skuId = 'noodle_cup'
    value.exclusiveTerms![0].durationDays = 10_000
    expect(() => applyDmsCommands(value)).toThrow()
    value.exclusiveTerms![0].durationDays = 7
    value.exclusiveTerms!.push({ ...value.exclusiveTerms![0] })
    expect(() => validateDmsCommands(value)).toThrow('Ambiguous')
    value.exclusiveTerms!.pop()
    value.day = 0
    expect(validateDmsCommands(value).rejected[0].reason).toContain('match day')
    value.day = 14
    const next = apply(value), future = structuredClone(next)
    future.dms.exclusives![0].committedDay += 1
    future.dms.exclusives![0].endDay += 1
    expect(() => exclusiveSupplier(future)).toThrow('commitment')
    const wrongOwner = structuredClone(next)
    wrongOwner.dms.exclusives![0].companyId = 'rival'
    expect(() => applyDmsCommands(wrongOwner)).toThrow('scope')
    next.dms.exclusives!.push({ ...next.dms.exclusives![0] })
    expect(DmsStateSchema.safeParse(next.dms).success).toBe(false)
    const unknown = apply({ ...threeStarInput(), commands: [segmentPrice] })
    unknown.dms.segmentPrices![0].skuId = 'missing'
    expect(() => quote3(unknown)).toThrow('scope')
    const huge = apply({ ...threeStarInput(), commands: [{ ...autoPrice, priceBps: Number.MAX_SAFE_INTEGER }] })
    expect(() => quote3(huge)).toThrow('overflow')
    expect(() => quote3(huge, { previousPublicReport: { week: 1, prices: [
      { companyId: huge.company.id, regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 0.5 },
    ] } })).toThrow()
  })
})
