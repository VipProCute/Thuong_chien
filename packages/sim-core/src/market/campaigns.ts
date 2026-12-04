import { z } from 'zod'
import { IdSchema, QtySchema, mulDivFloor } from '@tc/contracts'
import { safe, shelvesSnapshot, sum } from './allocation.ts'
import type { SellOutInput } from './types.ts'

const CampaignsSchema = z.array(z.strictObject({
  companyId: IdSchema, regionId: IdSchema, skuId: IdSchema,
  segment: z.enum(['BUDGET', 'BALANCED', 'PREMIUM']).nullable(), dailyProspects: QtySchema,
}))

/** Shared category awareness, applied once before the built-in model's normal demand schedule. */
export function applyCampaignDemand(input: SellOutInput): SellOutInput {
  if (input.campaigns === undefined) return input
  const campaigns = CampaignsSchema.parse(input.campaigns)
  const skus = new Map(input.content.skus.map(row => [row.id, row]))
  const regions = new Set(input.content.regions.map(row => row.id))
  for (const row of campaigns) {
    if (!regions.has(row.regionId) || !skus.has(row.skuId)) throw new RangeError('Unknown market campaign scope')
  }
  const config = input.content.market?.dms
  if (!config || !campaigns.length) return input
  const cap = safe(config.maxCampaignDemandLiftBps)
  if (!cap || cap > 10_000) throw new RangeError('Invalid market campaign cap')
  const segments = new Map(config.cohortSegments.map(row => [row.cohortId, row.segment]))
  const outlets = new Map(input.content.outlets.map(row => [row.id, row]))
  const stocked = new Set(shelvesSnapshot(input.content, input.shelves).filter(row => row.qty > 0)
    .map(row => JSON.stringify([row.supplierCompanyId, row.skuId, outlets.get(row.outletId)!.clusterId])))
  const lifts = new Map<string, number>()
  for (const campaign of campaigns) {
    const eligible = input.content.cohorts.filter(cohort => cohort.regionId === campaign.regionId
      && (campaign.segment === null || segments.get(cohort.id) === campaign.segment)
      && stocked.has(JSON.stringify([campaign.companyId, campaign.skuId, cohort.clusterId])))
    const households = sum(eligible.map(cohort => safe(cohort.count)))
    if (!households) continue
    // BigInt keeps even a safe-integer prospect count exact before saturating at the content cap.
    const rawLift = BigInt(campaign.dailyProspects) * 10_000n / BigInt(households)
    const lift = Number(rawLift > BigInt(cap) ? BigInt(cap) : rawLift)
    if (!lift) continue
    const categoryId = skus.get(campaign.skuId)!.categoryId
    for (const cohort of eligible) {
      const key = `${cohort.id}:${categoryId}`
      lifts.set(key, Math.min(cap, (lifts.get(key) ?? 0) + lift))
    }
  }
  if (!lifts.size) return input
  const modifiers = new Map(input.modifiers)
  for (const [key, lift] of lifts) {
    const previous = modifiers.get(key) ?? { demandBps: 10_000, budgetBps: 10_000, sensitivityBps: 10_000 }
    modifiers.set(key, { ...previous, demandBps: mulDivFloor(previous.demandBps, 10_000 + lift, 10_000) })
  }
  return { ...input, modifiers }
}
