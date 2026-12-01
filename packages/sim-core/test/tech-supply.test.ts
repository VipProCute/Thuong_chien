import { describe, expect, it } from 'vitest'
import type { TechContent, TechEffect } from '@tc/contracts'
import { betaTech, betaTechS3 } from '../../content/src/beta-tech.ts'
import {
  applySupplyPassiveEffects, getSupplyPassiveEffects,
  type SupplyActiveStars, type SupplyEffectBases,
} from '../src/tech/supply.ts'

const inactive: SupplyActiveStars = { wms: null, tms: null, scm: null, rpa: null }
// Explicit synthetic bases: the catalogue marks these units/economics as to measure.
const bases: SupplyEffectBases = {
  processLossPacks: 10_000, theftLossPacks: 321, expiredLossPacks: 123,
  warehousePickCapacityPacks: 10_000, otherFulfilmentCapacityPacks: 20_000,
  variableFreightVnd: 30_000_000, fixedFreightVnd: 10_000_000, warehouseCostVnd: 7_000_000,
  variableAdminVnd: 2_000_000, fixedWagesVnd: 5_000_000,
  adminWorkloadUnits: 10_000, supplierDelayRiskBps: 2000,
}
function apply(effects: readonly TechEffect[], changes: Partial<SupplyEffectBases> = {}) {
  return applySupplyPassiveEffects({ effects, caps: betaTech.rules.caps, bases: { ...bases, ...changes } })
}
function vector(metric: TechEffect['metric'], value: number, cap?: number): TechEffect {
  const template = [...betaTech.families.flatMap(family => family.kind === 'PASSIVE' ? family.stars[0].effects : []),
    ...betaTech.vendors.flatMap(vendor => vendor.thresholds.flatMap(threshold => threshold.effects))]
    .find(effect => effect.metric === metric)!
  return { ...template, value, cap: cap ?? template.cap }
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

describe('supply passive effects', () => {
  it.each([
    { stars: 1, loss: 1500, pick: 500, freight: 800, delay: 1000, workload: 1000 },
    { stars: 2, loss: 3500, pick: 1200, freight: 2000, delay: 2500, workload: 2500 },
    { stars: 3, loss: 6500, pick: 2500, freight: 3500, delay: 5000, workload: 5000 },
  ] as const)('ERROR exact catalogue arrays replace lower stars stars=$stars', row => {
    const effects = getSupplyPassiveEffects(betaTech, { wms: row.stars, tms: row.stars, scm: row.stars, rpa: row.stars })
    expect(effects.map(effect => [effect.metric, effect.value])).toEqual([
      ['process_loss', row.loss], ['pick_capacity', row.pick], ['transport_cost', row.freight],
      ['supplier_delay_risk', row.delay], ['admin_workload', row.workload],
    ])
    const result = apply(effects)
    expect(result).toEqual({
      ...bases,
      processLossPacks: 10_000 - row.loss,
      warehousePickCapacityPacks: 10_000 + row.pick,
      fulfilmentCapacityPacks: 10_000 + row.pick,
      variableFreightVnd: 30_000_000 * (10_000 - row.freight) / 10_000,
      supplierDelayRiskBps: 2000 * (10_000 - row.delay) / 10_000,
      adminWorkloadUnits: 10_000 - row.workload,
    })
  })

  it('ERROR inactive families preserve bases and disabled content grants no effect', () => {
    expect(getSupplyPassiveEffects(betaTech, inactive)).toEqual([])
    expect(apply([])).toEqual({ ...bases, fulfilmentCapacityPacks: 10_000 })
    const content = structuredClone(betaTech)
    content.families.find(family => family.id === 'wms')!.enabled = false
    expect(getSupplyPassiveEffects(content, { ...inactive, wms: 3 })).toEqual([])
    expect(getSupplyPassiveEffects(betaTechS3, { ...inactive, wms: 1, tms: 1 })).toHaveLength(3)
    expect(() => getSupplyPassiveEffects(betaTechS3, { ...inactive, scm: 1 })).toThrow('Missing passive supply family')
  })

  it('ERROR WMS never changes theft or expiry and TMS never discounts fixed freight or warehouse costs', () => {
    const effects = getSupplyPassiveEffects(betaTech, { ...inactive, wms: 1, tms: 1 })
    const result = apply(effects)
    expect(result.processLossPacks).toBe(8500)
    expect(result.variableFreightVnd).toBe(27_600_000)
    expect(result.fixedFreightVnd).toBe(10_000_000)
    expect(result.warehouseCostVnd).toBe(7_000_000)
    expect(result.theftLossPacks).toBe(321)
    expect(result.expiredLossPacks).toBe(123)
  })

  it('ERROR RPA saves workload only, not variable admin or fixed wages', () => {
    const result = apply(getSupplyPassiveEffects(betaTech, { ...inactive, rpa: 3 }))
    expect(result.adminWorkloadUnits).toBe(5000)
    expect(result.variableAdminVnd).toBe(bases.variableAdminVnd)
    expect(result.fixedWagesVnd).toBe(bases.fixedWagesVnd)
    expect(result.variableFreightVnd).toBe(bases.variableFreightVnd)
  })

  it('ERROR SCM reduces delay risk relatively, never grants ERP features or invents deliveries', () => {
    const effects = getSupplyPassiveEffects(betaTech, { ...inactive, scm: 3 })
    expect(effects).toHaveLength(1)
    expect(effects[0]).toMatchObject({
      metric: 'supplier_delay_risk', scope: 'supplier_orders', operation: 'REDUCE_REMAINDER_BPS', value: 5000,
    })
    expect(apply(effects)).toEqual({ ...bases, supplierDelayRiskBps: 1000, fulfilmentCapacityPacks: 10_000 })
    expect(apply(effects, { supplierDelayRiskBps: 0 }).supplierDelayRiskBps).toBe(0)
    expect(apply(effects, { supplierDelayRiskBps: 10_000 }).supplierDelayRiskBps).toBe(5000)
  })

  it('ERROR same-scope reductions multiply exact remainders and do not leak across scopes', () => {
    const result = apply([
      vector('transport_cost', 800), vector('transport_cost', 2000),
      vector('admin_workload', 2500), vector('admin_workload', 1500),
      vector('admin_cost', 1500), vector('admin_cost', 800),
      vector('theft_loss', 8000), vector('infra_cost', 2500), vector('it_fee', 2000),
    ])
    expect(result.variableFreightVnd).toBe(22_080_000)
    expect(result.adminWorkloadUnits).toBe(6375)
    expect(result.variableAdminVnd).toBe(1_564_000)
    expect(result.processLossPacks).toBe(bases.processLossPacks)
    expect(result.theftLossPacks).toBe(bases.theftLossPacks)
    expect(result.fixedWagesVnd).toBe(bases.fixedWagesVnd)
    expect(result.warehouseCostVnd).toBe(bases.warehouseCostVnd)
  })

  it('ERROR clamps process loss at 75%, variable costs at 45%, and additive capacity at 60%', () => {
    const result = apply([
      vector('process_loss', 6500), vector('process_loss', 6500),
      vector('transport_cost', 3500), vector('transport_cost', 3500),
      vector('admin_cost', 4500), vector('admin_cost', 4500),
      vector('pick_capacity', 2500), vector('pick_capacity', 2500), vector('pick_capacity', 2500),
    ])
    expect(result.processLossPacks).toBe(2500)
    expect(result.variableFreightVnd).toBe(16_500_000)
    expect(result.variableAdminVnd).toBe(1_100_000)
    expect(result.warehousePickCapacityPacks).toBe(16_000)
    expect(result.fulfilmentCapacityPacks).toBe(16_000)
  })

  it('ERROR honours tighter content metric caps and the mathematical risk/workload bound', () => {
    const result = apply([
      vector('transport_cost', 2000, 2500), vector('transport_cost', 2000, 2500),
      vector('pick_capacity', 1000, 1500), vector('pick_capacity', 1000, 1500),
      vector('supplier_delay_risk', 10_000), vector('admin_workload', 10_000),
    ])
    expect(result.variableFreightVnd).toBe(22_500_000)
    expect(result.warehousePickCapacityPacks).toBe(11_500)
    expect(result.supplierDelayRiskBps).toBe(0)
    expect(result.adminWorkloadUnits).toBe(0)
  })

  it.each([0, 8000, 12_000, 20_000])('ERROR picking cannot bypass other bottlenecks otherCapacity=%i', capacity => {
    const effects = getSupplyPassiveEffects(betaTech, { ...inactive, wms: 3 })
    const result = apply(effects, { otherFulfilmentCapacityPacks: capacity })
    expect(result.warehousePickCapacityPacks).toBe(12_500)
    expect(result.fulfilmentCapacityPacks).toBe(Math.min(12_500, capacity))
  })

  it('ERROR zero eligible bases yield no free savings or capacity', () => {
    const zero = Object.fromEntries(Object.keys(bases).map(key => [key, 0])) as SupplyEffectBases
    const effects = getSupplyPassiveEffects(betaTech, { wms: 3, tms: 3, scm: 3, rpa: 3 })
    expect(applySupplyPassiveEffects({ effects, caps: betaTech.rules.caps, bases: zero }))
      .toEqual({ ...zero, fulfilmentCapacityPacks: 0 })
  })

  it('ERROR floors once after exact composition, including fractional VND and packs', () => {
    const effects = [vector('transport_cost', 1), vector('transport_cost', 1)]
    expect(apply(effects, { variableFreightVnd: 1_000_000_000 }).variableFreightVnd).toBe(999_800_010)
    const small = apply(getSupplyPassiveEffects(betaTech, { wms: 1, tms: 1, scm: 1, rpa: 1 }), {
      processLossPacks: 1, variableFreightVnd: 1, adminWorkloadUnits: 1,
      warehousePickCapacityPacks: 1, supplierDelayRiskBps: 1,
    })
    expect(small).toMatchObject({
      processLossPacks: 0, variableFreightVnd: 0, adminWorkloadUnits: 0,
      warehousePickCapacityPacks: 1, supplierDelayRiskBps: 0,
    })
  })

  it('ERROR exact arithmetic supports safe maxima and rejects capacity overflow even with another bottleneck', () => {
    const max = Number.MAX_SAFE_INTEGER
    const result = apply([vector('transport_cost', 800)], { variableFreightVnd: max, warehousePickCapacityPacks: max })
    expect(result.variableFreightVnd).toBe(Number(BigInt(max) * 9200n / 10_000n))
    expect(result.warehousePickCapacityPacks).toBe(max)
    expect(() => apply([vector('pick_capacity', 500)], {
      warehousePickCapacityPacks: max, otherFulfilmentCapacityPacks: 0,
    })).toThrow('Supply arithmetic overflow')
  })

  it('ERROR rejects invalid quantities, money, probabilities, effects and catalogue boundaries', () => {
    for (const bad of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity]) {
      expect(() => apply([], { processLossPacks: bad })).toThrow()
      expect(() => apply([], { variableFreightVnd: bad })).toThrow()
      expect(() => apply([], { warehousePickCapacityPacks: bad })).toThrow()
      expect(() => apply([], { adminWorkloadUnits: bad })).toThrow()
    }
    expect(() => apply([], { supplierDelayRiskBps: 10_001 })).toThrow()
    expect(() => apply([{ ...vector('transport_cost', 800), scope: 'variable_admin' }])).toThrow()
    expect(() => apply([{ ...vector('transport_cost', 800), operation: 'ADD_BPS' }])).toThrow()
    expect(() => apply([vector('transport_cost', 5000)])).toThrow()
    expect(() => getSupplyPassiveEffects(betaTech, { ...inactive, wms: 4 } as unknown as SupplyActiveStars)).toThrow()
    expect(() => getSupplyPassiveEffects({ ...betaTech, families: [] } as TechContent, inactive)).toThrow()
    expect(() => applySupplyPassiveEffects({ effects: [], caps: { ...betaTech.rules.caps, capacityBonusBps: 7000 } as never, bases })).toThrow()
  })

  it('ERROR repeated resolution is deterministic, order independent and never mutates catalogue, stars, effects or bases', () => {
    const catalogue = freeze(structuredClone(betaTech))
    const stars = freeze<SupplyActiveStars>({ wms: 3, tms: 2, scm: 1, rpa: 3 })
    const effects = freeze(getSupplyPassiveEffects(catalogue, stars))
    const input = freeze({ effects, caps: catalogue.rules.caps, bases: structuredClone(bases) })
    const before = JSON.stringify({ catalogue, stars, input })
    const result = applySupplyPassiveEffects(input)
    expect(applySupplyPassiveEffects(input)).toEqual(result)
    expect(applySupplyPassiveEffects({ ...input, effects: [...effects].reverse() })).toEqual(result)
    expect(JSON.stringify({ catalogue, stars, input })).toBe(before)
  })
})
