import { z } from 'zod'
import {
  BpsSchema, MoneyVndSchema, QtySchema, TechEffectSchema, TechRulesSchema, TechStarsSchema,
  type TechContent, type TechEffect, type TechFamily, type TechOwnedProduct,
} from '@tc/contracts'

import { TechContentInputSchema } from './content.ts'

// Stars are from the authoritative locked-week resolver, after equipment, upkeep, applicability and prerequisites.
export type SupplyActiveStars = Record<Extract<TechFamily['id'], 'wms' | 'tms' | 'scm' | 'rpa'>, TechOwnedProduct['stars'] | null>
const ActiveStarsSchema = z.strictObject({
  wms: TechStarsSchema.nullable(), tms: TechStarsSchema.nullable(),
  scm: TechStarsSchema.nullable(), rpa: TechStarsSchema.nullable(),
})

const EffectsSchema = z.array(TechEffectSchema)
const BasesSchema = z.strictObject({
  processLossPacks: QtySchema, theftLossPacks: QtySchema, expiredLossPacks: QtySchema,
  warehousePickCapacityPacks: QtySchema, otherFulfilmentCapacityPacks: QtySchema,
  variableFreightVnd: MoneyVndSchema, fixedFreightVnd: MoneyVndSchema, warehouseCostVnd: MoneyVndSchema,
  variableAdminVnd: MoneyVndSchema, fixedWagesVnd: MoneyVndSchema,
  adminWorkloadUnits: QtySchema, supplierDelayRiskBps: BpsSchema,
})
export type SupplyEffectBases = z.infer<typeof BasesSchema>
export type SupplyEffectResult = SupplyEffectBases & { fulfilmentCapacityPacks: number }

/** One current star vector per family, never the sum of earlier stars; null means inactive. */
export function getSupplyPassiveEffects(content: TechContent, activeStars: SupplyActiveStars): TechEffect[] {
  const catalogue = TechContentInputSchema.parse(content)
  const stars = ActiveStarsSchema.parse(activeStars)
  return (Object.keys(stars) as (keyof SupplyActiveStars)[]).flatMap(id => {
    const level = stars[id]
    if (level === null) return []
    const family = catalogue.families.find(family => family.id === id)
    if (!family || family.kind !== 'PASSIVE') throw new Error(`Missing passive supply family: ${id}`)
    return family.enabled ? family.stars[level - 1].effects : []
  })
}

function checked(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Supply arithmetic overflow')
  return Number(value)
}

/** Apply once to the day's unmodified bases; effects include only eligible current-star/highest-vendor vectors. */
export function applySupplyPassiveEffects(input: {
  effects: readonly TechEffect[]
  caps: TechContent['rules']['caps']
  bases: SupplyEffectBases
}): SupplyEffectResult {
  const effects = EffectsSchema.parse(input.effects)
  const caps = TechRulesSchema.shape.caps.parse(input.caps)
  const bases = BasesSchema.parse(input.bases)

  function reduce(base: number, metric: TechEffect['metric'], globalCap = 10_000): number {
    const matching = effects.filter(effect => effect.metric === metric)
    const cap = Math.min(globalCap, ...matching.map(effect => effect.cap))
    let numerator = 1n
    let denominator = 1n
    for (const effect of matching) {
      numerator *= 10_000n - BigInt(effect.value)
      denominator *= 10_000n
    }
    // Clamp the exact fraction, then floor once; intermediate bps rounding loses real VND/packs.
    return numerator * 10_000n < BigInt(10_000 - cap) * denominator
      ? checked(BigInt(base) * BigInt(10_000 - cap) / 10_000n)
      : checked(BigInt(base) * numerator / denominator)
  }

  const pickEffects = effects.filter(effect => effect.metric === 'pick_capacity')
  const pickCap = Math.min(caps.capacityBonusBps, ...pickEffects.map(effect => effect.cap))
  const pickBonus = pickEffects.reduce((sum, effect) => sum + BigInt(effect.value), 0n)
  const bonus = pickBonus < BigInt(pickCap) ? pickBonus : BigInt(pickCap)
  const warehousePickCapacityPacks = checked(BigInt(bases.warehousePickCapacityPacks) * (10_000n + bonus) / 10_000n)
  return {
    ...bases,
    processLossPacks: reduce(bases.processLossPacks, 'process_loss', caps.processLossReductionBps),
    warehousePickCapacityPacks,
    fulfilmentCapacityPacks: Math.min(warehousePickCapacityPacks, bases.otherFulfilmentCapacityPacks),
    variableFreightVnd: reduce(bases.variableFreightVnd, 'transport_cost', caps.costReductionBps),
    variableAdminVnd: reduce(bases.variableAdminVnd, 'admin_cost', caps.costReductionBps),
    adminWorkloadUnits: reduce(bases.adminWorkloadUnits, 'admin_workload'),
    // SCM changes risk only; the supplier scheduler must still honour contractual lead time and ordered packs.
    supplierDelayRiskBps: reduce(bases.supplierDelayRiskBps, 'supplier_delay_risk'),
  }
}
