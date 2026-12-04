import type { TechContent, TechEffect, TechOwnedProduct, TechOwnerProjection } from '@tc/contracts'

/** Beta effects need their own scope exposed; S3 keeps its family-only rule so old saves replay unchanged. */
export function vendorEffectEligible(content: TechContent, effect: TechEffect, keys: readonly string[]): boolean {
  return content.profile === 'S3' || keys.includes(effect.scope)
}

/** Highest eligible threshold replaces lower ones; owner projections retain inert effects with the same eligibility decision. */
export function resolveVendorStacks(content: TechContent, activeProducts: TechOwnedProduct[],
  meets: (requires: TechEffect['requires']) => boolean, keys: readonly string[],
  runtime?: { hasEligibleReceivables: boolean; hasMarketing: boolean }): TechOwnerProjection['vendors'] {
  return content.vendors.filter(vendor => vendor.enabled).map(vendor => {
    const count = activeProducts.filter(product => product.vendorId === vendor.id).length
    const threshold = vendor.thresholds.findLast(threshold => threshold.enabled && threshold.count <= count)
    const effects = threshold?.effects.flatMap(effect => {
      const prerequisitesMet = meets(effect.requires)
      const inScope = vendorEffectEligible(content, effect, keys)
      if (!runtime || !['forecast_error', 'receivable_collection_time', 'marketing_efficiency'].includes(effect.metric)) {
        return prerequisitesMet && inScope ? [effect] : []
      }
      const reason = effect.metric === 'forecast_error' && !activeProducts.some(product => product.familyId === 'ai_forecast')
        ? 'FORECAST_INACTIVE' as const : !prerequisitesMet ? 'PREREQUISITES_NOT_MET' as const
          : !inScope ? 'OUT_OF_SCOPE' as const
            : effect.metric === 'receivable_collection_time' && !runtime.hasEligibleReceivables ? 'NO_ELIGIBLE_RECEIVABLES' as const
              : effect.metric === 'marketing_efficiency' && !runtime.hasMarketing ? 'NO_MARKETING' as const : undefined
      return [{ ...effect, applies: reason === undefined, ...(reason ? { reason } : {}) }]
    }) ?? []
    return { vendorId: vendor.id, count, activeThreshold: effects.length ? threshold!.count : null, effects }
  })
}

/**
 * Which enabled thresholds a business could ever reach: enough distinct usable families for the exposure keys,
 * within top capacity, with at least one in-scope effect. shortcut: ignores prerequisites between families, upgrade if a content row needs it.
 */
export function vendorReachability(content: TechContent, keys: readonly string[]): { vendorId: string; count: number; reachable: boolean }[] {
  const maxSlots = Math.max(...content.rules.capacitySlots)
  return content.vendors.filter(vendor => vendor.enabled).flatMap(vendor => {
    const usable = new Set(content.products.filter(product => product.vendorId === vendor.id && product.enabled)
      .map(product => content.families.find(family => family.id === product.familyId)!)
      .filter(family => family.enabled && family.applicability.every(key => keys.includes(key))).map(family => family.id))
    return vendor.thresholds.filter(threshold => threshold.enabled).map(threshold => ({
      vendorId: vendor.id, count: threshold.count,
      reachable: threshold.count <= Math.min(usable.size, maxSlots)
        && threshold.effects.some(effect => vendorEffectEligible(content, effect, keys)),
    }))
  })
}
