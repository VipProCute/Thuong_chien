import { describe, expect, it } from 'vitest'
import {
  CompanySchema, TechCompanyStateSchema, TechOwnedProductSchema,
  type CompanyChannelState, type TechCompanyState, type TechOwnedProduct,
} from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { betaTech, betaTechS3 } from '../../content/src/beta-tech.ts'
import { techEquipmentCosts } from '../src/tech/equipment.ts'
import { checkForecastPrerequisites, getResearchOwnerView } from '../src/tech/data.ts'
import { applyTechCommand, createTechState, lockTechCompany, techApplicabilityKeys, techEffects, type TechContext } from '../src/tech/lifecycle.ts'

const bare: TechContext = { seed: 11, content: betaTech, durationWeeks: 52 }
function context(): TechContext & { business: NonNullable<TechContext['business']> } {
  const company = CompanySchema.parse({
    id: 'c1', name: 'Company', profile: 'PLAYER', cash: 500_000_000, regionId: 'industrial', categoryId: 'C07',
    partnerOutletIds: anPhuBeta.outlets.filter(outlet => anPhuBeta.clusters.some(cluster => cluster.id === outlet.clusterId && cluster.regionId === 'industrial')).map(row => row.id),
    warehouseCapacityUnits: 12_000, policies: { prices: [], deliveryLimits: [], replenishment: [] },
    workforce: [{ role: 'admin', headcount: 1, weeklyWageVnd: 1_000_000, effectiveDay: 0 }],
  })
  return { ...bare, content: structuredClone(betaTech), business: { company, content: structuredClone(anPhuBeta),
    channels: { companyId: 'c1', retailSites: [], onlineChannels: [] } } }
}
function owned(productId: string, changes: Partial<TechOwnedProduct> = {}): TechOwnedProduct {
  const product = betaTech.products.find(row => row.id === productId)!
  const price = betaTech.families.find(row => row.id === product.familyId)!.basePriceVnd
  return TechOwnedProductSchema.parse({ productId, familyId: product.familyId, vendorId: product.vendorId, stars: 1,
    purchasePaymentsVnd: [price], equipped: true, lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [], ...changes })
}
function company(products: TechOwnedProduct[] = [], week = 10): TechCompanyState {
  return TechCompanyStateSchema.parse({ companyId: 'c1', capacityLevel: 3, capacityUpgradeWeek: 10,
    everOwnedActiveFamilies: [...new Set(products.filter(row => ['dms', 'erp', 'hrms'].includes(row.familyId)).map(row => row.familyId))], products,
    shop: { week, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
      offers: [1, 2, 3, 4, 5].map(slot => ({ offerId: `empty_${slot}`, slot, generatedWeek: week, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) } })
}
function online(kind: 'D2C' | 'MARKETPLACE', status: 'OPEN' | 'BUILDING' | 'CLOSED' = 'OPEN'): CompanyChannelState['onlineChannels'][number] {
  return { companyId: 'c1', kind, status, openedWeek: kind === 'D2C' ? 9 : 10, activationWeek: 10, closedWeek: status === 'CLOSED' ? 10 : null }
}
function research(rounds: number[], throughRound: number): NonNullable<TechContext['research']> {
  return { content: anPhuBeta.research!, state: { matchId: 'match', throughRound,
    companies: [{ companyId: 'c1', throughRound, history: rounds.map(round => ({ companyId: 'c1', round, sectors: [],
      cashVnd: 0, inventoryCostVnd: 0, receivablesVnd: 0, payablesVnd: 0, wagesVnd: 0, profitVnd: 0 })) }] } }
}
const keys = (ctx: TechContext, week = 10) => techApplicabilityKeys(ctx.content, ctx.business, week)
const ids = (ctx: TechContext, state: TechCompanyState) => techEffects(ctx, state).activeProducts.map(row => row.productId)
const trio = () => ['viettel_dms', 'viettel_erp', 'viettel_hrms'].map(id => owned(id))
const fee = (id: string) => betaTech.families.find(row => row.id === id)!.stars[0].weeklyFeeVnd
const trioFee = fee('dms') + fee('erp') + fee('hrms')
const charged = (result: ReturnType<typeof lockTechCompany>) => result.postings.reduce((total, row) => total + row.lines.filter(line => line.account === 'tech_fees').reduce((sum, line) => sum + line.debit, 0), 0)

describe('T240 lifecycle applicability and timing', () => {
  it('ERROR missing-facts seed=11 week=1: no scopes default on, but pre-pick ACTIVE purchases remain available', () => {
    expect(techApplicabilityKeys(betaTech)).toEqual([])
    const start = createTechState(bare, ['c1', 'c2'])
    for (const row of start.companies) {
      expect(row.shop.offers[0].status).toBe('AVAILABLE')
      expect(row.shop.offers.filter(offer => offer.status === 'AVAILABLE').every(offer => ['dms', 'erp', 'hrms'].some(id => offer.productId.endsWith(`_${id}`)))).toBe(true)
    }
    expect(ids(bare, company([owned('viettel_dms'), owned('viettel_wms')]))).toEqual(['viettel_dms'])
    const ctx = context()
    ctx.business.company.regionId = null
    ctx.business.company.categoryId = null
    expect(keys(ctx)).toEqual([])
    expect(applyTechCommand(ctx, start.companies[0], { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true }, 100_000_000).company.products).toHaveLength(1)
  })

  it('ERROR operating-exposure seed=11 week=10: warehouse, supplier and GT scopes come from this business, not the catalogue', () => {
    const ctx = context()
    expect(keys(ctx)).toEqual(expect.arrayContaining(['process_loss', 'warehouse_pick', 'variable_freight', 'supplier_orders', 'repeat_customers', 'sales', 'recurring_it']))
    expect(keys(ctx)).not.toContain('web')
    expect(keys(ctx)).not.toContain('digital_orders')
    const state = company([owned('viettel_wms'), owned('viettel_tms'), owned('vnpt_crm'), owned('viettel_waf')])
    expect(ids(ctx, state)).toEqual(['viettel_wms', 'viettel_tms', 'vnpt_crm'])
    expect(techEffects(ctx, state).slotsUsed).toBe(4)
    ctx.business.company.warehouseCapacityUnits = 0
    ctx.business.company.partnerOutletIds = []
    expect(ids(ctx, state)).toEqual([])
  })

  it('ERROR region-category-gates seed=11 week=10: closed/unknown regions and categories never create business exposure', () => {
    for (const field of ['regionId', 'categoryId'] as const) {
      const ctx = context()
      ctx.business.company[field] = 'missing'
      expect(keys(ctx)).toEqual([])
    }
    const ctx = context()
    ctx.business.content.regions.find(row => row.id === 'industrial')!.open = false
    expect(keys(ctx)).toEqual([])
  })

  it('ERROR online-exposure seed=11 week=10: marketplace never supplies seller web/DC exposure; D2C waits for activation', () => {
    const ctx = context()
    const state = company([owned('viettel_anti_ddos'), owned('viettel_waf'), owned('cmc_cloud')])
    ctx.business.channels!.onlineChannels = [online('MARKETPLACE')]
    expect(ids(ctx, state)).toEqual([])
    ctx.business.channels!.onlineChannels.push(online('D2C', 'BUILDING'))
    expect(ids(ctx, state)).toEqual([])
    ctx.business.channels!.onlineChannels[1] = online('D2C')
    expect(keys(ctx, 9)).not.toContain('web')
    expect(ids(ctx, state)).toEqual(['viettel_anti_ddos', 'viettel_waf', 'cmc_cloud'])
    ctx.business.channels!.onlineChannels[1] = online('D2C', 'CLOSED')
    expect(ids(ctx, state)).toEqual([])
    ctx.business.channels!.onlineChannels[1] = online('D2C')
    ctx.business.company.categoryId = 'C14'
    // An existing website stays exposed after a category switch even when its goods cannot sell online.
    expect(ids(ctx, state)).toEqual(['viettel_anti_ddos', 'viettel_waf', 'cmc_cloud'])
    expect(keys(ctx)).not.toContain('sales')
  })

  it('ERROR retail-exposure seed=11 week=10: open sites need category-compatible handling and an open region', () => {
    const ctx = context()
    ctx.business.company.partnerOutletIds = []
    const site = ctx.business.content.channels!.retailSites[0]
    ctx.business.channels!.retailSites = [{ companyId: 'c1', siteId: site.id, status: 'OPEN', signedWeek: 9, activationWeek: 10,
      closedWeek: null, openingCostVnd: site.openingCostVnd, weeklyRentVnd: site.weeklyRentVnd, weeklyFixedCashCostVnd: site.weeklyFixedCashCostVnd }]
    expect(keys(ctx, 9)).not.toContain('sales')
    expect(keys(ctx)).toContain('sales')
    site.permittedHandling = ['frozen']
    expect(keys(ctx)).not.toContain('sales')
    site.permittedHandling = ['ambient']
    ctx.business.channels!.retailSites[0].status = 'BUILDING'
    expect(keys(ctx)).not.toContain('sales')
  })

  it('ERROR exposure-validation seed=11 week=10: invalid snapshots and other-company facts fail closed', () => {
    const ctx = context()
    ctx.business.channels!.companyId = 'c2'
    expect(() => keys(ctx)).toThrow('another company')
    delete ctx.business.channels
    ctx.business.company.id = 'c2'
    expect(() => techEffects(ctx, company())).toThrow('another company')
    const invalid = context()
    invalid.business.company.warehouseCapacityUnits = -1
    expect(() => keys(invalid)).toThrow()
    expect(() => keys(context(), 1.5)).toThrow()
  })

  it('ERROR previous-lock-effects seed=11 week=11: draft equips do not mutate the frozen prior portfolio', () => {
    const ctx = context()
    const before = company([owned('viettel_wms', { equipped: false })])
    const snapshot = JSON.stringify(before)
    const draft = applyTechCommand(ctx, before, { type: 'EQUIP_TECH', productId: 'viettel_wms', sellReplaced: false }, 5_000_000)
    const locked = lockTechCompany(ctx, draft.company, draft.cashVnd)
    expect(ids(ctx, before)).toEqual([])
    expect(locked.company.shop.week).toBe(11)
    expect(ids(ctx, locked.company)).toEqual(['viettel_wms'])
    expect(JSON.stringify(before)).toBe(snapshot)
  })

  it('ERROR completed-history seed=11 week=17: Forecast uses the same completed owner-visible observations as its output', () => {
    const ctx = context()
    const initial = company([owned('fpt_dwh'), owned('fpt_ai_forecast')], 17)
    expect(ids(ctx, initial)).toEqual(['fpt_dwh'])
    for (const rounds of [[14, 15, 16], [13, 14, 15, 16], [1, 2, 3, 16]]) {
      ctx.research = research(rounds, 16)
      const view = getResearchOwnerView(ctx.research.state, 'c1', 1, ctx.research.content)
      const eligible = checkForecastPrerequisites(view, ctx.research.content).eligible
      expect(ids(ctx, initial).includes('fpt_ai_forecast')).toBe(eligible)
      expect(eligible).toBe(rounds[0] === 13)
    }
    ctx.research = research([13, 14, 15, 16], 16)
    expect(ids(ctx, company([owned('fpt_ai_forecast')], 17))).toEqual([])
    expect(ids(ctx, company([owned('fpt_dwh', { equipped: false }), owned('fpt_ai_forecast')], 17))).toEqual([])
    expect(ids(ctx, company([owned('fpt_dwh', { suspendedFromWeek: 17 }), owned('fpt_ai_forecast')], 17))).toEqual([])
  })

  it('ERROR late-dwh seed=11 week=13: locking DWH in week 12 cannot grant Forecast offers or purchases next week', () => {
    const ctx = context()
    ctx.research = research([], 11)
    ctx.content.profile = 'S3'
    ctx.content.products.forEach(product => { product.enabled = ['fpt_dwh', 'fpt_ai_forecast'].includes(product.id) })
    const locked = lockTechCompany(ctx, company([owned('fpt_dwh')], 12), 100_000_000).company
    expect(locked.shop.week).toBe(13)
    expect(locked.shop.offers.some(offer => offer.status === 'AVAILABLE' && offer.productId === 'fpt_ai_forecast')).toBe(false)
    ctx.research = research([], 12)
    const offered = { ...locked, shop: { ...locked.shop, offers: locked.shop.offers.map(offer => offer.slot === 2
      ? { offerId: 'forecast', slot: 2, generatedWeek: 13, refreshIndex: 0, status: 'AVAILABLE' as const,
        productId: 'fpt_ai_forecast', targetStars: 1 as const, priceVnd: betaTech.families.find(row => row.id === 'ai_forecast')!.basePriceVnd }
      : offer) } }
    const buy = { type: 'BUY_OFFER' as const, offerId: 'forecast', equip: true }
    expect(() => applyTechCommand(ctx, offered, buy, 100_000_000)).toThrow('ineligible')
    ctx.research = research([13, 14, 15], 15)
    expect(ids(ctx, company([owned('fpt_dwh'), owned('fpt_ai_forecast')], 16))).toEqual(['fpt_dwh'])
    ctx.research = research([13, 14, 15, 16], 16)
    const ready = { ...offered, shop: { ...offered.shop, week: 17 } }
    const bought = applyTechCommand(ctx, ready, buy, 100_000_000)
    expect(ids(ctx, bought.company)).toEqual(['fpt_dwh', 'fpt_ai_forecast'])
    expect(bought.cashVnd).toBe(100_000_000 - betaTech.families.find(row => row.id === 'ai_forecast')!.basePriceVnd)
  })

  it('ERROR research-boundary seed=11 week=17: current rows never count, future, foreign and duplicate observations are rejected', () => {
    const ctx = context()
    const state = company([owned('fpt_dwh'), owned('fpt_ai_forecast')], 17)
    ctx.research = research([14, 15, 16, 17], 17)
    expect(ids(ctx, state)).toEqual(['fpt_dwh'])
    ctx.research = research([14, 15, 16, 17], 18)
    expect(() => techEffects(ctx, state)).toThrow('ahead of the shop week')
    ctx.research = research([13, 14, 15, 16], 16)
    ctx.research.state.companies[0].history[0].companyId = 'c2'
    expect(() => techEffects(ctx, state)).toThrow()
    ctx.research = research([13, 14, 15, 15], 16)
    expect(() => techEffects(ctx, state)).toThrow()
  })
})

describe('T240 vendor upkeep', () => {
  it('ERROR discounted-upkeep seed=11 week=10: highest vendor tier applies once to recurring fees, not acquisition payments', () => {
    const ctx = context()
    const start = company([...trio(), owned('viettel_wms'), owned('viettel_tms'), owned('vnpt_crm', { equipped: false })])
    const snapshot = JSON.stringify(start)
    const result = lockTechCompany(ctx, start, 10_000_000)
    const discountedFee = (trioFee + fee('wms') + fee('tms')) * 9 / 10
    expect(charged(result)).toBe(discountedFee)
    expect(result.cashVnd).toBe(10_000_000 - discountedFee)
    expect(result.unpaid).toEqual([])
    expect(result.postings.every(row => row.lines.reduce((sum, line) => sum + line.debit - line.credit, 0) === 0)).toBe(true)
    expect(result.company.products.slice(0, 5).every(row => row.lastUpkeepWeek === 10)).toBe(true)
    expect(result.company.products[5].lastUpkeepWeek).toBe(0)
    expect(JSON.stringify(start)).toBe(snapshot)
  })

  it('ERROR rounding-cap seed=11 week=10: exact fractions round the total once and clamp the cost bucket', () => {
    const ctx = context()
    ctx.content.profile = 'S3'
    for (const family of ctx.content.families) family.stars[0].weeklyFeeVnd = 101
    const viettel = ctx.content.vendors.find(row => row.id === 'viettel')!
    const misa = ctx.content.vendors.find(row => row.id === 'misa')!
    const template = viettel.thresholds[0].effects[0]
    viettel.thresholds = [{ count: 2, enabled: true, effects: [{ ...template, value: 1000 }] }]
    misa.thresholds = [{ count: 2, enabled: true, effects: [{ ...template, value: 1000 }] }]
    const start = company(['viettel_dms', 'viettel_wms', 'misa_erp', 'misa_hrms'].map(id => owned(id)))
    const quote = () => techEquipmentCosts({ content: ctx.content, company: start, durationWeeks: 52, applicabilityKeys: keys(ctx), historyWeeks: 9 }, 0).weeklyFeeVnd
    expect(charged(lockTechCompany(ctx, start, 1000))).toBe(327)
    expect(charged(lockTechCompany(ctx, start, 1000))).toBe(quote())
    viettel.thresholds[0].effects[0].value = 3000
    misa.thresholds[0].effects[0].value = 3000
    expect(charged(lockTechCompany(ctx, start, 1000))).toBe(222)
    expect(charged(lockTechCompany(ctx, start, 1000))).toBe(quote())
    viettel.thresholds[0].effects[0].cap = 1500
    viettel.thresholds[0].effects[0].value = 1000
    misa.thresholds[0].effects[0].value = 1000
    expect(charged(lockTechCompany(ctx, start, 1000))).toBe(343)
  })

  it('ERROR arrears-discount seed=11 week=10: discounted payable is exact, suspension starts next week, billing cannot cascade', () => {
    const ctx = context()
    const result = lockTechCompany(ctx, company(trio()), (fee('dms') + fee('erp')) * 95 / 100)
    const unpaidFee = fee('hrms') * 95 / 100
    expect(result.cashVnd).toBe(0)
    expect(charged(result)).toBe(trioFee * 95 / 100)
    expect(result.unpaid).toEqual([{ payableId: 'tech_upkeep_viettel_hrms_w10', amountVnd: unpaidFee }])
    expect(result.company.products[2]).toMatchObject({ suspendedFromWeek: 11, arrears: [{ outstandingVnd: unpaidFee }] })
    expect(techEffects(ctx, result.company).vendors.find(row => row.vendorId === 'viettel')!.activeThreshold).toBeNull()
    const next = lockTechCompany(ctx, result.company, 10_000_000)
    expect(charged(next)).toBe(fee('dms') + fee('erp'))
    expect(next.company.products[2].arrears).toEqual(result.company.products[2].arrears)
  })

  it('ERROR suspended-bench-inapplicable seed=11 week=10: inactive equipment never supplies a vendor discount', () => {
    const ctx = context()
    const suspended = owned('viettel_hrms', { lastUpkeepWeek: 9, suspendedFromWeek: 10,
      arrears: [{ payableId: 'old_fee', week: 9, outstandingVnd: 400_000 }] })
    expect(charged(lockTechCompany(ctx, company([owned('viettel_dms'), owned('viettel_erp'), suspended]), 10_000_000))).toBe(fee('dms') + fee('erp'))
    expect(charged(lockTechCompany(ctx, company([owned('viettel_dms'), owned('viettel_erp'), owned('viettel_hrms', { equipped: false })]), 10_000_000))).toBe(fee('dms') + fee('erp'))
    expect(charged(lockTechCompany(ctx, company([owned('viettel_dms'), owned('viettel_erp'), owned('viettel_waf')]), 10_000_000))).toBe(fee('dms') + fee('erp') + fee('waf'))
    expect(charged(lockTechCompany(ctx, company([...trio().slice(0, 2), owned('viettel_hrms', { suspendedFromWeek: 10 })]), 10_000_000))).toBe(trioFee * 95 / 100)
  })

  it('ERROR upkeep-boundaries seed=11 week=52: no double billing, no last-week charge, absent facts preserve catalogue billing', () => {
    const ctx = context()
    expect(charged(lockTechCompany(ctx, company(trio().map(row => ({ ...row, lastUpkeepWeek: 10 }))), 10_000_000))).toBe(0)
    expect(charged(lockTechCompany(ctx, company(trio(), 52), 10_000_000))).toBe(0)
    expect(charged(lockTechCompany(bare, company(trio()), 10_000_000))).toBe(trioFee)
    expect(charged(lockTechCompany({ ...bare, content: betaTechS3 }, company(trio()), 10_000_000))).toBe(1_400_000)
  })

  it('ERROR fee-overflow seed=11 week=10: unsafe aggregate upkeep is rejected', () => {
    const ctx = context()
    ctx.content.families.find(row => row.id === 'dms')!.stars[0].weeklyFeeVnd = Number.MAX_SAFE_INTEGER
    expect(() => lockTechCompany(ctx, company(trio()), Number.MAX_SAFE_INTEGER)).toThrow()
  })
})
