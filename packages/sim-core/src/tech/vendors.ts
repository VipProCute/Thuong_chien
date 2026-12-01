import type { TechContent, TechEffect, TechOwnedProduct, TechOwnerProjection } from '@tc/contracts'

/** Beta effects need their own scope exposed; S3 keeps its family-only rule so old saves replay unchanged. */
export function vendorEffectEligible(content: TechContent, effect: TechEffect, keys: readonly string[]): boolean {
  return content.profile === 'S3' || keys.includes(effect.scope)
}

/** Highest eligible threshold replaces lower ones; ineligible effects drop out, an empty threshold is inactive. */
export function resolveVendorStacks(content: TechContent, activeProducts: TechOwnedProduct[],
  meets: (requires: TechEffect['requires']) => boolean, keys: readonly string[]): TechOwnerProjection['vendors'] {
  return content.vendors.filter(vendor => vendor.enabled).map(vendor => {
    const count = activeProducts.filter(product => product.vendorId === vendor.id).length
    const threshold = vendor.thresholds.findLast(threshold => threshold.enabled && threshold.count <= count)
    const effects = threshold?.effects.filter(effect => meets(effect.requires) && vendorEffectEligible(content, effect, keys)) ?? []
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
