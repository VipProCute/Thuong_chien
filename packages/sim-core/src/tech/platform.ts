import { z } from 'zod'
import {
  BpsSchema, IdSchema, MoneyVndSchema, QtySchema, TechCompanyStateSchema,
  TechEffectSchema, TechMatchStateSchema, TechRulesSchema,
  type TechEffect, type TechFamily,
} from '@tc/contracts'

import { TechContentInputSchema } from './content.ts'

const platformFamilies: TechFamily['id'][] = ['crm', 'camera_ai', 'cloud', 'ipaas']
const platformMetrics: TechEffect['metric'][] = ['retention', 'theft_loss', 'infra_cost', 'sync_latency']
const ContextSchema = z.strictObject({
  content: TechContentInputSchema,
  company: TechCompanyStateSchema,
  durationWeeks: TechMatchStateSchema.shape.durationWeeks,
  applicabilityKeys: z.array(IdSchema).max(100),
  historyWeeks: z.number().int().min(0).max(52),
})
export type PlatformEffectContext = z.infer<typeof ContextSchema>

const BasesSchema = z.strictObject({
  repeatCustomers: QtySchema,
  retentionBps: BpsSchema,
  theftLossVnd: MoneyVndSchema,
  digitalInfrastructureCostVnd: MoneyVndSchema,
  syncLatencyUnits: QtySchema,
})
export type PlatformEffectBases = z.infer<typeof BasesSchema>

/** Use the effective locked-week snapshot, never a purchase draft; exposure/history facts come from the engine. */
export function resolvePlatformEffects(input: PlatformEffectContext): TechEffect[] {
  const { content, company, durationWeeks, applicabilityKeys, historyWeeks } = ContextSchema.parse(input)
  TechMatchStateSchema.parse({ profile: content.profile, durationWeeks, companies: [company] })
  if (historyWeeks >= company.shop.week) throw new Error('Platform effects require completed history only')
  for (const owned of company.products) {
    if (!content.products.some(product => product.id === owned.productId)) throw new Error('Unknown owned tech product')
  }
  const candidates = company.products.filter(owned => owned.equipped
    && (owned.suspendedFromWeek === null || owned.suspendedFromWeek > company.shop.week)
    && content.products.some(product => product.id === owned.productId && product.enabled)
    && content.vendors.some(vendor => vendor.id === owned.vendorId && vendor.enabled))
    .map(owned => ({ owned, family: content.families.find(family => family.id === owned.familyId)! }))
    .filter(({ family }) => family.enabled && family.applicability.every(key => applicabilityKeys.includes(key)))
  const active = new Set<TechFamily['id']>()
  const meets = (requires: TechEffect['requires']) => requires.minHistoryWeeks <= historyWeeks
    && requires.equippedFamilyIds.every(id => active.has(id))
    && candidates.filter(({ family }) => family.kind === 'ACTIVE' && active.has(family.id)).length >= requires.minPaidActiveApps
  // Least fixed point prevents prerequisite cycles and inactive paid apps from bootstrapping iPaaS.
  let changed = true
  while (changed) {
    changed = false
    for (const { family } of candidates) {
      if (!active.has(family.id) && meets(family.requires)) {
        active.add(family.id)
        changed = true
      }
    }
  }
  return candidates.filter(({ family }) => active.has(family.id) && platformFamilies.includes(family.id))
    .sort((a, b) => a.family.id < b.family.id ? -1 : a.family.id > b.family.id ? 1 : 0)
    .flatMap(({ family, owned }) => {
      if (family.kind !== 'PASSIVE') throw new Error('Platform family must be passive')
      return family.stars[owned.stars - 1]!.effects.filter(effect => meets(effect.requires)).map(effect => {
        if (!platformMetrics.includes(effect.metric)) throw new Error('Unsupported platform effect metric')
        return effect
      })
    })
}

/** Compose eligible family/vendor vectors once; this primitive does not authorize licenses or prerequisites. */
export function applyPlatformEffects(
  effects: TechEffect[],
  bases: PlatformEffectBases,
  caps: z.infer<typeof TechRulesSchema>['caps'],
) {
  const selected = z.array(TechEffectSchema).max(56).parse(effects)
  const base = BasesSchema.parse(bases)
  const limits = TechRulesSchema.shape.caps.parse(caps)
  if (selected.some(effect => !platformMetrics.includes(effect.metric))) throw new Error('Unsupported platform effect metric')
  const group = (metric: TechEffect['metric']) => selected.filter(effect => effect.metric === metric)
  const remaining = (value: number, metric: TechEffect['metric'], globalCap: number): number => {
    const rows = group(metric)
    let numerator = 1n
    let denominator = 1n
    for (const effect of rows) {
      numerator *= BigInt(10_000 - effect.value)
      denominator *= 10_000n
    }
    const cap = Math.min(globalCap, ...rows.map(effect => effect.cap))
    if ((denominator - numerator) * 10_000n > BigInt(cap) * denominator) {
      numerator = BigInt(10_000 - cap)
      denominator = 10_000n
    }
    // Floor only the final eligible cost/latency, never intermediate discounts or a rounded reduction bps.
    return QtySchema.parse(Number(BigInt(value) * numerator / denominator))
  }
  const retention = group('retention')
  const bonus = retention.reduce((sum, effect) => sum + effect.value, 0)
  const retentionBps = base.repeatCustomers > 0 && bonus > 0
    ? Math.min(base.retentionBps + bonus, limits.retentionBps, ...retention.map(effect => effect.cap))
    : base.retentionBps
  const theftLossVnd = remaining(base.theftLossVnd, 'theft_loss', limits.theftLossReductionBps)
  const digitalInfrastructureCostVnd = remaining(base.digitalInfrastructureCostVnd, 'infra_cost', limits.costReductionBps)
  const syncLatencyUnits = remaining(base.syncLatencyUnits, 'sync_latency', 10_000)
  return {
    retentionBps,
    theftLossVnd, theftSavingVnd: base.theftLossVnd - theftLossVnd,
    digitalInfrastructureCostVnd, infrastructureSavingVnd: base.digitalInfrastructureCostVnd - digitalInfrastructureCostVnd,
    syncLatencyUnits, syncLatencySavedUnits: base.syncLatencyUnits - syncLatencyUnits,
  }
}
