import { describe, expect, it } from 'vitest'
import {
  ContentSchema, TechCompanyStateSchema, fixtureContentMini, fixtureMatchConfig,
  type Command, type TechOwnedProduct,
} from '@tc/contracts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { validateCommands } from '../src/validate.ts'
import { equipTechInventory, resolveTechEquipment, techEquipmentCosts } from '../src/tech/equipment.ts'
import { upgradeItCapacity } from '../src/tech/capacity.ts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'

const content = ContentSchema.parse({ ...fixtureContentMini, tech: betaTech })
const config = { ...fixtureMatchConfig, seed: 248, weeks: 12 as const, stateRules: 'v2' as const }
function owned(productId: string, stars: 1 | 2 | 3 = 1, equipped = true): TechOwnedProduct {
  const product = betaTech.products.find(row => row.id === productId)!
  const price = betaTech.families.find(row => row.id === product.familyId)!.basePriceVnd
  return { productId, familyId: product.familyId, vendorId: product.vendorId, stars, equipped,
    purchasePaymentsVnd: [price, price * 2, price * 3].slice(0, stars),
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }
}
function opening(products: TechOwnedProduct[] = []) {
  const state = startMatch(createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' }]),
    [{ companyId: 'player', regionId: 'industrial', categoryId: 'C07' }], content, 30_000)
  state.round = 10
  const tech = state.techState!.companies[0]
  tech.products = products
  tech.everOwnedActiveFamilies = [...new Set(products.flatMap(row =>
    row.familyId === 'dms' || row.familyId === 'erp' || row.familyId === 'hrms' ? [row.familyId] : []))]
  tech.shop.week = 10
  tech.shop.offers = tech.shop.offers.map(({ offerId, slot }) => ({ offerId, slot, generatedWeek: 10,
    refreshIndex: 0, status: 'EMPTY', reason: 'INVALIDATED' }))
  return state
}
const price: Command = { type: 'SET_PRICE', skuId: 'noodle_cup', priceVnd: 9000 }

describe('S04', () => {
  it('S04 ERROR DMS2 retains free and lower-star commands but rejects every DMS3 action seed=248 week=10', () => {
    const state = opening([owned('viettel_dms', 2)])
    const lower: Command[] = [
      { type: 'SET_PRICE_INDEX', indexBps: 9500 }, price,
      { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 1 }] },
      { type: 'SET_DISCOUNT', outletId: 'gt_factory_01', skuId: 'noodle_cup', discountBps: 100 },
      { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 9100 },
      { type: 'SET_DMS_CREDIT_POLICY', outletId: 'gt_factory_01', creditLimitVnd: 100_000 },
    ]
    expect(validateCommands(state, 'player', lower, content, config).rejected).toEqual([])
    const higher: Command[] = [
      { type: 'SET_SEGMENT_PRICE', regionId: 'industrial', skuId: 'noodle_cup', segment: 'BUDGET', priceVnd: 9000 },
      { type: 'SET_COMPETITOR_RULE', regionId: 'industrial', skuId: 'noodle_cup', rivalCompanyId: 'rival', enabled: true,
        priceBps: 10_000, minPriceVnd: 8000, maxPriceVnd: 11_000 },
      { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: 'exclusive', budgetVnd: 100 },
      { type: 'SET_DMS_AUTO_PRICE', regionId: 'industrial', skuId: 'noodle_cup', enabled: true,
        priceBps: 10_000, minPriceVnd: 8000, maxPriceVnd: 11_000 },
      { type: 'SET_DMS_AUTO_EXPAND', enabled: true, regionIds: ['industrial'], budgetVnd: 100 },
    ]
    const checked = validateCommands(state, 'player', higher, content, config)
    expect(checked.accepted).toEqual([])
    expect(checked.rejected.map(row => row.command)).toEqual(higher)
    expect(checked.rejected.every(row => row.reason.includes('DMS 3★'))).toBe(true)
  })

  it('S04 ERROR enable DMS2 targeting and paid campaign reach in authoritative commands seed=248 week=10', () => {
    const data = ContentSchema.parse({ ...content, market: { ...content.market, dms: {
      maxCampaignDemandLiftBps: 2000,
      outletSegments: content.outlets.map(row => ({ outletId: row.id, segment: 'BUDGET' })),
      cohortSegments: content.cohorts.map(row => ({ cohortId: row.id, segment: 'BUDGET' })),
    } }, operations: { dms: { expansionTerms: [], exclusiveTerms: [], campaignTerms: [
      { id: 'promotion', txId: 'promotion_tx', kind: 'PROMOTION', regionId: 'industrial', skuId: 'noodle_cup',
        segment: 'BUDGET', costVnd: 100_000, dailyProspects: 100, durationDays: 7 },
      { id: 'marketing', txId: 'marketing_tx', kind: 'MARKETING', regionId: 'industrial', skuId: 'noodle_cup',
        segment: 'BUDGET', costVnd: 200_000, dailyProspects: 200, durationDays: 14 },
    ] } } })
    const state = opening([owned('viettel_dms', 2)])
    const commands: Command[] = [{ type: 'SET_TARGET_SEGMENT', segment: 'BUDGET' },
      { type: 'RUN_PROMOTION', campaignId: 'promotion', budgetVnd: 100_000 },
      { type: 'RUN_MARKETING', campaignId: 'marketing', budgetVnd: 200_000 }]
    const checked = validateCommands(state, 'player', commands, data, config)
    expect(checked.rejected).toEqual([])
    const result = makeResolveWeek(marketModels)({ ...state, phase: 'LOCKED', phaseDeadline: null }, checked.accepted, config, data)
    expect(result.state.dmsState!.companies[0].targetSegment).toBe('BUDGET')
    expect(result.state.dmsState!.companies[0].campaigns).toHaveLength(2)
    expect(result.ledger.filter(row => row.cause === 'dms.promotion' || row.cause === 'dms.marketing')
      .flatMap(row => row.lines).filter(row => row.account === 'cash').reduce((sum, row) => sum + row.credit, 0)).toBe(300_000)
    const segment: Command = { type: 'SET_SEGMENT_PRICE', regionId: 'industrial', skuId: 'noodle_cup', segment: 'BUDGET', priceVnd: 8000 }
    expect(validateCommands(state, 'player', [segment], data, config).rejected[0].reason).toContain('DMS 3★')
    const inactive = opening([owned('viettel_dms', 1)])
    expect(validateCommands(inactive, 'player', commands, data, config).rejected.every(row => row.reason.includes('DMS 2★'))).toBe(true)
  })
})

describe('S08', () => {
  it.each([1, 2, 3] as const)('S08 ERROR all 17 passive families grant no paid active controls at stars=%i seed=248 week=10', stars => {
    const passive = betaTech.families.filter(row => row.kind === 'PASSIVE')
    expect(passive).toHaveLength(17)
    const commands: Command[] = [price,
      { type: 'SET_REGION_PRICE', regionId: 'industrial', skuId: 'noodle_cup', priceVnd: 9100 },
      { type: 'SET_WAGE', role: 'sales', weeklyVnd: 1_500_000 },
      { type: 'SET_REPLENISHMENT', skuId: 'noodle_cup', minQty: 100, targetQty: 200, maxSpendVnd: 1_400_000 },
    ]
    for (const family of passive) {
      const product = betaTech.products.find(row => row.familyId === family.id)!
      const state = opening([owned(product.id, stars)])
      const before = structuredClone(state)
      const checked = validateCommands(state, 'player', commands, content, config)
      expect(checked.accepted, `ERROR S08 ${family.id} seed=248 week=10`).toEqual([])
      expect(checked.rejected.map(row => row.command)).toEqual(commands)
      expect(checked.rejected.map(row => row.reason)).toEqual([
        'Cần DMS 1★ để đặt giá riêng từng SKU', 'Lệnh DMS bị từ chối: Requires active DMS 1★',
        'Cần HRMS 1★ để đổi lương', 'Cần ERP 3★ để tự nhập theo min/target',
      ])
      expect(techEquipmentCosts({ company: state.techState!.companies[0], content: betaTech, durationWeeks: 12,
        applicabilityKeys: [], historyWeeks: 0 }, 0).grossWeeklyFeeVnd).toBe(family.stars[stars - 1]!.weeklyFeeVnd)
      expect(state).toEqual(before)
    }
  })
})

describe('S15', () => {
  it.each([1, 2, 3] as const)('S15 ERROR Cloud%i occupies a slot and cannot bootstrap a fifth license seed=248 week=10', stars => {
    const state = opening([owned('viettel_dms'), owned('viettel_erp'), owned('viettel_hrms'),
      owned('cmc_cloud', stars), owned('vnpt_wms', 1, false)])
    const company = state.techState!.companies[0]
    const before = structuredClone(company)
    const input = { company, content: betaTech, durationWeeks: 12 as const }
    const effects = resolveTechEquipment({ ...input, applicabilityKeys: ['digital_infrastructure'], historyWeeks: 0 })
    expect(effects).toMatchObject({ slotsUsed: 4, slotsTotal: 4 })
    expect(effects.activeProducts.map(row => row.productId)).toContain('cmc_cloud')
    expect(() => equipTechInventory({ ...input, productId: 'vnpt_wms', sellReplaced: false, cashVnd: 100_000_000 }))
      .toThrow('IT capacity exceeded')
    const upgraded = upgradeItCapacity({ ...input, cashVnd: 100_000_000 })
    expect(upgraded).toMatchObject({ costVnd: 50_000_000, cashVnd: 50_000_000, company: { capacityLevel: 2 } })
    const equipped = equipTechInventory({ ...input, company: upgraded.company, productId: 'vnpt_wms',
      sellReplaced: false, cashVnd: upgraded.cashVnd })
    expect(equipped.products.filter(row => row.equipped)).toHaveLength(5)
    expect(TechCompanyStateSchema.parse({ ...upgraded.company, products: equipped.products }).capacityLevel).toBe(2)
    expect(company).toEqual(before)
  })
})

describe('S16', () => {
  // decisions.md:21 overrides same-draft rights: locked equipment takes effect the following week.
  it.each([false, true])('S16 ERROR locked equipment changes next-week rights but preserves signed GT unequipFirst=%s seed=248 week=12', unequipFirst => {
    // Suppress unrelated outlet reorders while retaining the shared round and signed-order fulfilment.
    const resolve = makeResolveWeek({ 'logit-v1': { ...marketModels['logit-v1'], outletReorderDay: () => [] } })
    const play = (state: ReturnType<typeof opening>, round: number, commands: Command[]) => {
      const ready = { ...state, round, phase: 'PREPARE' as const, phaseDeadline: 30_000 }
      const checked = validateCommands(ready, 'player', commands, content, config)
      expect(checked.rejected, `ERROR S16 seed=248 week=${round}`).toEqual([])
      return resolve({ ...ready, phase: 'LOCKED', phaseDeadline: null }, checked.accepted, config, content)
    }
    const initial = opening()
    initial.gtOrders = []
    const buy: Command = { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true }
    const draft = validateCommands(initial, 'player', [buy, price], content, config)
    expect(draft.accepted.map(row => row.command)).toEqual([buy])
    expect(draft.rejected.map(row => row.command)).toEqual([price])
    const bought = play(initial, 10, [buy])
    const signed = { id: 'signed', companyId: 'player', outletId: 'gt_factory_01', clusterId: 'factory_gate',
      skuId: 'noodle_cup', qty: 5, remainingQty: 5, wholesalePriceVnd: 10_000, shelfPriceVnd: 12_000,
      orderedDay: 70, deliveryDay: 78, receivableDays: 14 }
    bought.state.gtOrders = [signed]
    const unequip: Command = { type: 'UNEQUIP_TECH', productId: 'viettel_dms' }
    const commands = unequipFirst ? [unequip, price] : [price, unequip]
    const locked = play(bought.state, 11, [...commands, { type: 'SET_PRICE_INDEX', indexBps: 9500 }])
    expect(locked.state.techState!.companies[0].products[0].equipped).toBe(false)
    expect(locked.state.publicSignals[0].observedPrices[0].priceVnd).toBe(9000)
    expect(locked.state.gtOrders).toContainEqual(signed)
    const inactive = { ...locked.state, round: 12, phase: 'PREPARE' as const, phaseDeadline: 30_000 }
    expect(validateCommands(inactive, 'player', [price], content, config).rejected.map(row => row.command)).toEqual([price])
    const delivered = play(inactive, 12, [])
    expect(delivered.state.publicSignals[0].observedPrices[0].priceVnd).toBe(9500)
    expect(delivered.state.companies[0].policies.prices).toContainEqual({ skuId: 'noodle_cup', priceVnd: 9000 })
    expect(delivered.state.gtOrders).toEqual([])
    const revenue = delivered.ledger.filter(row => row.companyId === 'player').flatMap(row => row.lines)
      .filter(line => line.account === 'revenue').reduce((sum, line) => sum + line.credit - line.debit, 0)
    expect(revenue).toBe(50_000)
  })
})
