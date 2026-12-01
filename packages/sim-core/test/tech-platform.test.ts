import { describe, expect, it } from 'vitest'
import { TechCompanyStateSchema, TechOwnedProductSchema, type TechEffect, type TechOwnedProduct } from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import {
  applyPlatformEffects, resolvePlatformEffects, type PlatformEffectBases, type PlatformEffectContext,
} from '../src/tech/platform.ts'

const ids = ['vnpt_crm', 'viettel_camera_ai', 'cmc_cloud', 'fpt_ipaas', 'viettel_dms', 'misa_erp']
const bases: PlatformEffectBases = {
  repeatCustomers: 100, retentionBps: 5000, theftLossVnd: 1000,
  digitalInfrastructureCostVnd: 1000, syncLatencyUnits: 1000,
}
function owned(productId: string, stars: TechOwnedProduct['stars']): TechOwnedProduct {
  const product = betaTech.products.find(row => row.id === productId)!
  const price = betaTech.families.find(row => row.id === product.familyId)!.basePriceVnd
  return TechOwnedProductSchema.parse({
    productId, familyId: product.familyId, vendorId: product.vendorId, stars,
    purchasePaymentsVnd: [price, price * 2, price * 3].slice(0, stars),
    equipped: true, lastUpkeepWeek: 9, suspendedFromWeek: null, arrears: [],
  })
}
function context(productIds = ids, stars: TechOwnedProduct['stars'] = 1): PlatformEffectContext {
  const products = productIds.map(id => owned(id, stars))
  return {
    content: structuredClone(betaTech), durationWeeks: 52, historyWeeks: 9,
    applicabilityKeys: ['repeat_customers', 'theft_loss', 'digital_infrastructure', 'data_sync'],
    company: TechCompanyStateSchema.parse({
      companyId: 'c1', capacityLevel: 2, capacityUpgradeWeek: 5,
      everOwnedActiveFamilies: products.filter(row => ['dms', 'erp', 'hrms'].includes(row.familyId)).map(row => row.familyId),
      products,
      shop: {
        week: 10, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
        offers: [1, 2, 3, 4, 5].map(slot => ({
          offerId: `empty-${slot}`, slot, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT',
        })),
      },
    }),
  }
}
function effect(metric: TechEffect['metric'], value: number): TechEffect {
  for (const family of betaTech.families) {
    if (family.kind !== 'PASSIVE') continue
    const row = family.stars[0].effects.find(row => row.metric === metric)
    if (row) return { ...structuredClone(row), value }
  }
  throw new Error('Missing fixture effect')
}
function apply(effects: TechEffect[], overrides: Partial<PlatformEffectBases> = {}) {
  return applyPlatformEffects(effects, { ...bases, ...overrides }, betaTech.rules.caps)
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

describe('platform family selection', () => {
  it.each([
    [1, 5200, 800, 950, 900],
    [2, 5500, 550, 880, 700],
    [3, 6000, 200, 750, 400],
  ] as const)('ERROR exact catalogue vectors replace lower stars=%i week=10', (stars, retention, theft, infra, sync) => {
    const input = context(ids, stars)
    const effects = resolvePlatformEffects(input)
    expect(effects).toHaveLength(4)
    expect(apply(effects)).toEqual({
      retentionBps: retention, theftLossVnd: theft, theftSavingVnd: 1000 - theft,
      digitalInfrastructureCostVnd: infra, infrastructureSavingVnd: 1000 - infra,
      syncLatencyUnits: sync, syncLatencySavedUnits: 1000 - sync,
    })
  })

  it.each(['BENCH', 'SUSPENDED', 'FAMILY_DISABLED', 'VENDOR_DISABLED', 'PRODUCT_DISABLED', 'INAPPLICABLE'])(
    'ERROR inactive licenses produce no effects condition=%s week=10', condition => {
      const input = context(['cmc_cloud'])
      const product = input.company.products[0]!
      if (condition === 'BENCH') product.equipped = false
      if (condition === 'SUSPENDED') product.suspendedFromWeek = 10
      if (condition === 'FAMILY_DISABLED') input.content.families.find(row => row.id === 'cloud')!.enabled = false
      if (condition === 'VENDOR_DISABLED') input.content.vendors.find(row => row.id === 'cmc')!.enabled = false
      if (condition === 'PRODUCT_DISABLED') input.content.products.find(row => row.id === 'cmc_cloud')!.enabled = false
      if (condition === 'INAPPLICABLE') input.applicabilityKeys = []
      expect(resolvePlatformEffects(input)).toEqual([])
    },
  )

  it('ERROR suspension begins on its scheduled boundary, not when arrears are first recorded week=10', () => {
    const input = context(['cmc_cloud'])
    input.company.products[0]!.suspendedFromWeek = 11
    input.company.products[0]!.lastUpkeepWeek = 10
    input.company.products[0]!.arrears = [{ payableId: 'fee-cloud', week: 10, outstandingVnd: 500_000 }]
    expect(resolvePlatformEffects(input)).toHaveLength(1)
    input.company.shop.week = 11
    expect(resolvePlatformEffects(input)).toHaveLength(0)
  })

  it.each([
    { apps: [] }, { apps: ['viettel_dms'] }, { apps: ['viettel_dms', 'viettel_cloud'] },
  ])('ERROR free tools or passive licenses do not meet two paid ACTIVE apps week=10 apps=$apps', ({ apps }) => {
    expect(resolvePlatformEffects(context(['fpt_ipaas', ...apps])).some(row => row.metric === 'sync_latency')).toBe(false)
  })

  it('ERROR iPaaS accepts distinct paid ACTIVE families even from one vendor week=10', () => {
    expect(resolvePlatformEffects(context(['fpt_ipaas', 'viettel_dms', 'viettel_erp']))).toHaveLength(1)
  })

  it.each(['BENCH', 'SUSPENDED', 'DISABLED', 'INAPPLICABLE', 'UNMET_PREREQUISITE'])(
    'ERROR iPaaS excludes inactive paid apps condition=%s week=10', condition => {
      const input = context(['fpt_ipaas', 'viettel_dms', 'misa_erp'])
      const erp = input.company.products.find(row => row.familyId === 'erp')!
      const family = input.content.families.find(row => row.id === 'erp')!
      if (condition === 'BENCH') erp.equipped = false
      if (condition === 'SUSPENDED') erp.suspendedFromWeek = 10
      if (condition === 'DISABLED') input.content.vendors.find(row => row.id === 'misa')!.enabled = false
      if (condition === 'INAPPLICABLE') family.applicability = ['unavailable_workflow']
      if (condition === 'UNMET_PREREQUISITE') family.requires.minHistoryWeeks = 10
      expect(resolvePlatformEffects(input)).toEqual([])
    },
  )

  it('ERROR duplicate same-family vendors cannot count as two ACTIVE apps week=10', () => {
    const input = context(['fpt_ipaas', 'viettel_dms'])
    input.company.products.push(owned('misa_dms', 1))
    expect(() => resolvePlatformEffects(input)).toThrow('Only one product per family')
  })

  it('ERROR family and per-effect prerequisites use only observed history week=10', () => {
    const input = context(['cmc_cloud'])
    const family = input.content.families.find(row => row.id === 'cloud')!
    family.requires.minHistoryWeeks = 4
    input.historyWeeks = 3
    expect(resolvePlatformEffects(input)).toEqual([])
    input.historyWeeks = 4
    expect(resolvePlatformEffects(input)).toHaveLength(1)
    if (family.kind !== 'PASSIVE') throw new Error('Fixture must be passive')
    family.stars[0].effects[0]!.requires = { ...family.requires, equippedFamilyIds: ['dwh'] }
    expect(resolvePlatformEffects(input)).toEqual([])
    input.company.products.push(owned('cmc_dwh', 1))
    input.applicabilityKeys.push('observed_history')
    expect(resolvePlatformEffects(input)).toHaveLength(1)
  })

  it('ERROR prerequisite cycles cannot bootstrap eligible licenses week=10', () => {
    const input = context(['fpt_ipaas', 'viettel_dms', 'misa_erp'])
    input.content.families.find(row => row.id === 'erp')!.requires.equippedFamilyIds = ['ipaas']
    expect(resolvePlatformEffects(input)).toEqual([])
  })

  it('ERROR resolution is order-independent and never mutates capacity, history or ownership week=10', () => {
    const input = freeze(context(ids, 3))
    const before = structuredClone(input)
    const selected = resolvePlatformEffects(input)
    expect(resolvePlatformEffects({ ...input, company: { ...input.company, products: [...input.company.products].reverse() } })).toEqual(selected)
    expect(apply(freeze(selected))).toEqual(apply(structuredClone(selected)))
    expect(input).toEqual(before)
    expect(input.company.capacityLevel).toBe(2)
    expect(input.historyWeeks).toBe(9)
    expect(selected.map(row => row.metric).sort()).toEqual(['infra_cost', 'retention', 'sync_latency', 'theft_loss'])
  })

  it('ERROR rejects future history, invalid duration, unknown ownership and premature stars week=10', () => {
    const input = context()
    expect(() => resolvePlatformEffects({ ...input, historyWeeks: 10 })).toThrow('completed history')
    expect(() => resolvePlatformEffects({ ...input, historyWeeks: 53 })).toThrow()
    const unknown = context(['cmc_cloud'])
    unknown.company.products[0] = { ...unknown.company.products[0]!, productId: 'bkav_cloud', vendorId: 'bkav' }
    expect(() => resolvePlatformEffects(unknown)).toThrow('Unknown owned')
    const early = context(ids, 3)
    early.company.shop.week = 9
    early.company.shop.offers.forEach(row => { row.generatedWeek = 9 })
    expect(() => resolvePlatformEffects(early)).toThrow('Three stars')
    const late = context()
    late.company.shop.week = 13
    late.company.shop.offers.forEach(row => { row.generatedWeek = 13 })
    expect(() => resolvePlatformEffects({ ...late, durationWeeks: 12 })).toThrow('exceeds match duration')
  })
})

describe('eligible platform bases and composition', () => {
  it('ERROR CRM adds percentage points to actual repeat-customer probability, capped at 95 percent', () => {
    const crm = effect('retention', 1000)
    const vng = effect('retention', 700)
    expect(apply([crm, vng]).retentionBps).toBe(6700)
    expect(apply([crm, vng], { retentionBps: 9000 }).retentionBps).toBe(9500)
    expect(apply([crm], { repeatCustomers: 0 }).retentionBps).toBe(5000)
    expect(apply([crm], { retentionBps: 0 }).retentionBps).toBe(1000)
  })

  it('ERROR camera only reduces theft, Cloud only reduces digital infrastructure, sync creates no history', () => {
    const result = apply([effect('theft_loss', 8000), effect('infra_cost', 2500), effect('sync_latency', 6000)])
    expect(result).toEqual({
      retentionBps: 5000, theftLossVnd: 200, theftSavingVnd: 800,
      digitalInfrastructureCostVnd: 750, infrastructureSavingVnd: 250,
      syncLatencyUnits: 400, syncLatencySavedUnits: 600,
    })
    expect(() => applyPlatformEffects([], { ...bases, recurringItFeeVnd: 1 } as PlatformEffectBases, betaTech.rules.caps)).toThrow()
  })

  it('ERROR zero eligible bases yield no savings even with maximum-star effects week=10', () => {
    const input = context(ids, 3)
    expect(apply(resolvePlatformEffects(input), {
      repeatCustomers: 0, theftLossVnd: 0, digitalInfrastructureCostVnd: 0, syncLatencyUnits: 0,
    })).toEqual({
      retentionBps: 5000, theftLossVnd: 0, theftSavingVnd: 0,
      digitalInfrastructureCostVnd: 0, infrastructureSavingVnd: 0, syncLatencyUnits: 0, syncLatencySavedUnits: 0,
    })
  })

  it('ERROR no eligible effects preserve all input bases', () => {
    expect(apply([])).toEqual({
      retentionBps: 5000, theftLossVnd: 1000, theftSavingVnd: 0,
      digitalInfrastructureCostVnd: 1000, infrastructureSavingVnd: 0,
      syncLatencyUnits: 1000, syncLatencySavedUnits: 0,
    })
  })

  it('ERROR reduction composition multiplies remainders, caps once, and floors only the final base', () => {
    const reductions = [effect('infra_cost', 2500), effect('infra_cost', 2000)]
    expect(apply(reductions).digitalInfrastructureCostVnd).toBe(600)
    expect(apply([...reductions, effect('infra_cost', 2000)]).digitalInfrastructureCostVnd).toBe(550)
    expect(apply([effect('theft_loss', 8000), effect('theft_loss', 8000)]).theftLossVnd).toBe(150)
    const tiny = [effect('infra_cost', 1200), effect('infra_cost', 1500)]
    expect(apply(tiny, { digitalInfrastructureCostVnd: 3 }).digitalInfrastructureCostVnd).toBe(2)
    expect(apply([...tiny].reverse(), { digitalInfrastructureCostVnd: 3 })).toEqual(apply(tiny, { digitalInfrastructureCostVnd: 3 }))
  })

  it('ERROR per-effect caps remain binding and sync latency never becomes negative', () => {
    const restricted = { ...effect('infra_cost', 500), cap: 1000 }
    expect(apply([restricted, restricted, restricted]).digitalInfrastructureCostVnd).toBe(900)
    expect(apply([effect('sync_latency', 10_000)], { syncLatencyUnits: 1 }).syncLatencyUnits).toBe(0)
  })

  it('ERROR safe-integer maximum stays exact with BigInt intermediates', () => {
    const max = Number.MAX_SAFE_INTEGER
    const result = apply([effect('infra_cost', 2500), effect('infra_cost', 2000)], { digitalInfrastructureCostVnd: max })
    const remaining = Number(BigInt(max) * 6n / 10n)
    expect(result.digitalInfrastructureCostVnd).toBe(remaining)
    expect(result.infrastructureSavingVnd + remaining).toBe(max)
  })

  it.each([-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, NaN])('ERROR invalid VND and latency reject value=%s', value => {
    expect(() => apply([], { theftLossVnd: value })).toThrow()
    expect(() => apply([], { digitalInfrastructureCostVnd: value })).toThrow()
    expect(() => apply([], { syncLatencyUnits: value })).toThrow()
    expect(() => apply([], { repeatCustomers: value })).toThrow()
  })

  it('ERROR malformed effects, out-of-scope metrics, probabilities and caps reject', () => {
    expect(() => apply([{ ...effect('infra_cost', 500), scope: 'recurring_it' }])).toThrow()
    expect(() => apply([effect('transport_cost', 500)])).toThrow('Unsupported platform')
    expect(() => apply([{ ...effect('retention', 200), operation: 'REDUCE_REMAINDER_BPS' }])).toThrow()
    expect(() => apply([], { retentionBps: 10_001 })).toThrow()
    const invalidCaps = structuredClone(betaTech.rules.caps)
    Reflect.set(invalidCaps, 'costReductionBps', 9999)
    expect(() => applyPlatformEffects([], bases, invalidCaps)).toThrow()
  })
})
