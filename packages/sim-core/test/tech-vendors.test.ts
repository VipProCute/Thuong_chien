import { describe, expect, it } from 'vitest'
import { TechCompanyStateSchema, TechOwnedProductSchema, type TechOwnedProduct } from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { resolveTechEquipment } from '../src/tech/equipment.ts'
import { vendorReachability } from '../src/tech/vendors.ts'

const allKeys = [...new Set(betaTech.families.flatMap(family => family.stars.flatMap(star =>
  'effects' in star ? star.effects.map(effect => effect.scope) : [])))]
  .concat(['variable_admin', 'recurring_it', 'sales', 'digital_infrastructure', 'ordinary_infra_incidents',
    'controllable_collection_delay', 'facility_investment', 'countered_cyber_loss', 'marketing_prospects', 'prospective_outlets'])
function owned(productId: string): TechOwnedProduct {
  const product = betaTech.products.find(row => row.id === productId)!
  const base = betaTech.families.find(family => family.id === product.familyId)!.basePriceVnd
  return TechOwnedProductSchema.parse({ productId, familyId: product.familyId, vendorId: product.vendorId, equipped: true,
    stars: 1, purchasePaymentsVnd: [base], lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] })
}
function resolve(ids: string[], applicabilityKeys = allKeys, historyWeeks = 9) {
  const products = ids.map(owned)
  const company = TechCompanyStateSchema.parse({
    companyId: 'c1', capacityLevel: 6, capacityUpgradeWeek: 36, products,
    everOwnedActiveFamilies: [...new Set(products.map(p => p.familyId).filter(id => ['dms', 'erp', 'hrms'].includes(id)))],
    shop: { week: 40, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
      offers: [1, 2, 3, 4, 5].map(slot => ({ offerId: `e${slot}`, slot, generatedWeek: 40, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) },
  })
  return resolveTechEquipment({ company, content: betaTech, durationWeeks: 52, applicabilityKeys, historyWeeks }).vendors
}
const stack = (vendors: ReturnType<typeof resolve>, id: string) => vendors.find(vendor => vendor.vendorId === id)!

describe('beta vendor thresholds', () => {
  it('ERROR V01 every one of the 28 thresholds is reachable with the full exposure set', () => {
    const rows = vendorReachability(betaTech, allKeys)
    expect(rows).toHaveLength(28)
    expect(rows.filter(row => !row.reachable)).toEqual([])
  })

  it('ERROR V02 Bkav 5 without web exposure is recomputed, never an irrelevant stack', () => {
    const ids = ['bkav_edr', 'bkav_backup_dr', 'bkav_waf', 'bkav_anti_ddos', 'bkav_soc_siem']
    expect(stack(resolve(ids), 'bkav')).toMatchObject({ count: 5, activeThreshold: 5 })
    const noWeb = allKeys.filter(key => !['web', 'digital_orders'].includes(key))
    expect(stack(resolve(ids, noWeb), 'bkav')).toMatchObject({ count: 3, activeThreshold: 3 })
    expect(vendorReachability(betaTech, noWeb).find(row => row.vendorId === 'bkav' && row.count === 5)?.reachable).toBe(false)
  })

  it('ERROR V03 conditional effects stay inactive: FPT without Forecast, VNG without marketing scope', () => {
    const fpt = resolve(['fpt_dms', 'fpt_erp'])
    expect(stack(fpt, 'fpt')).toMatchObject({ count: 2, activeThreshold: null, effects: [] })
    const vng = ['vng_crm', 'vng_dms', 'vng_dwh']
    const keys = allKeys.filter(key => key !== 'marketing_prospects')
    expect(stack(resolve(vng, keys), 'vng').effects.map(e => e.metric)).toEqual(['retention'])
  })

  it('ERROR highest threshold replaces lower ones and out-of-scope effects drop out', () => {
    const ids = ['viettel_dms', 'viettel_erp', 'viettel_hrms', 'viettel_wms', 'viettel_tms']
    expect(stack(resolve(ids), 'viettel')).toMatchObject({ activeThreshold: 5, effects: [{ value: 1000 }, { value: 300 }] })
    const noAdmin = allKeys.filter(key => key !== 'variable_admin')
    expect(stack(resolve(ids, noAdmin), 'viettel').effects).toMatchObject([{ metric: 'it_fee', value: 1000 }])
  })
})
