import { expect, it, vi } from 'vitest'
import { ContentSchema, TechContentSchema, fixtureBetaContent, fixtureBetaMatchState, fixtureMatchConfig, type TechCompanyState, type TechContent } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { betaTech } from '../../content/src/beta-tech.ts'
import { freezeSnapshot } from '../src/immutable-validation.ts'
import { roundCommands } from '../src/run-round.ts'
import { readTechCompany, quoteItCapacityUpgrade, upgradeItCapacity } from '../src/tech/capacity.ts'
import { equipTechInventory, resolveTechEquipment, techEquipmentCosts } from '../src/tech/equipment.ts'
import { purchaseTechInventory, techPurchasePrice } from '../src/tech/inventory.ts'
import { applyTechCommand, createTechState, lockTechCompany, techApplicabilityKeys, techEffects } from '../src/tech/lifecycle.ts'
import { prepareDmsRoundContent } from '../src/tech/dms.ts'
import { resolvePlatformEffects } from '../src/tech/platform.ts'
import { getSupplyPassiveEffects } from '../src/tech/supply.ts'
import { advanceTechShop, createTechShop, quoteDirectActivePurchase, quoteTechShopOffer, reconcileTechShop, rerollTechShop, setTechShopFocus, settleTechShopOffer } from '../src/tech/shop.ts'

const company: TechCompanyState = {
  companyId: 'c1', capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [],
  products: [{ productId: 'viettel_wms', familyId: 'wms', vendorId: 'viettel', stars: 1, equipped: false,
    purchasePaymentsVnd: [1_000_000], lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }],
  shop: { week: 10, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
    offers: [1, 2, 3, 4, 5].map(slot => ({ offerId: `empty_${slot}`, slot, generatedWeek: 10,
      refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) },
}
const keys = [...new Set(betaTech.families.flatMap(row => row.applicability))]
const input = (content: TechContent) => ({ company, content, durationWeeks: 52 as const,
  applicabilityKeys: keys, historyWeeks: 9, productId: 'viettel_dms', cashVnd: 500_000_000, equip: true })
const platformInput = (content: TechContent) => ({ company, content, durationWeeks: 52 as const,
  applicabilityKeys: keys, historyWeeks: 9 })
const shopInput = (content: TechContent) => ({ content, durationWeeks: 52 as const,
  applicabilityKeys: keys, historyWeeks: 9, seed: 1, companyId: company.companyId,
  products: company.products, everOwnedActiveFamilies: company.everOwnedActiveFamilies })

it('ERROR tech catalogue parses once across repeated week consumers seed=1 week=10', () => {
  const content = freezeSnapshot(structuredClone(betaTech))
  const parse = vi.spyOn(TechContentSchema, 'safeParse')
  try {
    for (let call = 0; call < 3; call++) {
      const base = input(content)
      readTechCompany(base)
      quoteItCapacityUpgrade(base)
      upgradeItCapacity(base)
      resolveTechEquipment(base)
      techEquipmentCosts(base, 100)
      equipTechInventory({ ...base, productId: 'viettel_wms', sellReplaced: false })
      techPurchasePrice(base)
      purchaseTechInventory(base)
      createTechShop(shopInput(content), 10)
      reconcileTechShop(shopInput(content), company.shop)
      resolvePlatformEffects(platformInput(content))
      getSupplyPassiveEffects(content, { wms: 1, tms: null, scm: null, rpa: null })
    }
    expect(parse).toHaveBeenCalledTimes(1)
    expect(company.products[0].equipped).toBe(false)
  } finally {
    parse.mockRestore()
  }
})

const consumers: [string, (content: TechContent) => unknown][] = [
  ['readTechCompany', content => readTechCompany(input(content))],
  ['quoteItCapacityUpgrade', content => quoteItCapacityUpgrade(input(content))],
  ['upgradeItCapacity', content => upgradeItCapacity(input(content))],
  ['equipTechInventory', content => equipTechInventory({ ...input(content), productId: 'viettel_wms', sellReplaced: false })],
  ['resolveTechEquipment', content => resolveTechEquipment(input(content))],
  ['techEquipmentCosts', content => techEquipmentCosts(input(content), 0)],
  ['techPurchasePrice', content => techPurchasePrice(input(content))],
  ['purchaseTechInventory', content => purchaseTechInventory(input(content))],
  ['createTechShop', content => createTechShop(shopInput(content), 10)],
  ['advanceTechShop', content => advanceTechShop(shopInput(content), company.shop)],
  ['rerollTechShop', content => rerollTechShop(shopInput(content), company.shop, 500_000_000)],
  ['setTechShopFocus', content => setTechShopFocus(shopInput(content), company.shop, null)],
  ['reconcileTechShop', content => reconcileTechShop(shopInput(content), company.shop)],
  ['quoteTechShopOffer', content => quoteTechShopOffer(shopInput(content), company.shop, 'empty_1')],
  ['settleTechShopOffer', content => settleTechShopOffer(shopInput(content), company.shop, 'empty_1')],
  ['quoteDirectActivePurchase', content => quoteDirectActivePurchase(shopInput(content), company.shop, 'viettel_dms')],
  ['resolvePlatformEffects', content => resolvePlatformEffects(platformInput(content))],
  ['getSupplyPassiveEffects', content => getSupplyPassiveEffects(content, { wms: 1, tms: null, scm: null, rpa: null })],
  ['createTechState', content => createTechState({ seed: 1, content, durationWeeks: 52 }, ['c1'])],
  ['applyTechCommand', content => applyTechCommand({ seed: 1, content, durationWeeks: 52 }, company,
    { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true }, 500_000_000)],
  ['lockTechCompany', content => lockTechCompany({ seed: 1, content, durationWeeks: 52 }, company, 500_000_000)],
  ['techEffects', content => techEffects({ seed: 1, content, durationWeeks: 52 }, company)],
]

it.each(consumers)('ERROR %s rejects mutable, shallow-frozen and immutable invalid catalogues seed=1 week=10', (_, consume) => {
  const mutable = structuredClone(betaTech)
  // Exercise the same object before mutation, including quote/settlement paths whose empty offers reject later.
  try { consume(mutable) } catch (error) { expect(String(error)).toContain('Offer is not available') }
  mutable.rules.rerollCostVnd = -1
  for (const invalid of [mutable, Object.freeze(structuredClone(mutable)), freezeSnapshot(structuredClone(mutable))]) {
    expect(() => consume(invalid)).toThrow('rerollCostVnd')
  }
})

it('ERROR applicability caches only content and rechecks mutable business facts seed=1 week=1', () => {
  const content = prepareDmsRoundContent(anPhuBeta)
  const business = { company: structuredClone(anPhuCompany()), content }
  const before = techApplicabilityKeys(content.tech!, business, 1)
  expect(before).toContain('warehouse_pick')
  business.company.warehouseCapacityUnits = 0
  expect(techApplicabilityKeys(content.tech!, business, 1)).not.toContain('warehouse_pick')
  business.company.cash = -1
  expect(() => techApplicabilityKeys(content.tech!, business, 1)).toThrow('cash')
  business.company.cash = 0
  const mutable = structuredClone(content)
  const changed = { ...business, content: mutable }
  techApplicabilityKeys(content.tech!, changed, 1)
  mutable.skus[0].shelfPriceVnd = -1
  expect(() => techApplicabilityKeys(content.tech!, changed, 1)).toThrow('shelfPriceVnd')
})

it('ERROR roundCommands prepares one private content snapshot and rejects later tampering seed=1 week=1', () => {
  const content = structuredClone(fixtureBetaContent)
  const state = structuredClone(fixtureBetaMatchState)
  delete state.channelsState
  const before = structuredClone({ state, content })
  const config = { ...fixtureMatchConfig, contentVersion: content.contentVersion }
  const parse = vi.spyOn(ContentSchema, 'parse')
  try {
    roundCommands(state, config, content, [])
    expect(parse).toHaveBeenCalledTimes(1)
    expect({ state, content }).toEqual(before)
    expect(Object.isFrozen(content.tech)).toBe(false)
    content.tech!.rules.rerollCostVnd = -1
    expect(() => roundCommands(state, config, content, [])).toThrow('rerollCostVnd')
  } finally {
    parse.mockRestore()
  }
})

function anPhuCompany() {
  return { id: 'c1', name: 'Company', profile: 'PLAYER' as const, cash: 0,
    regionId: 'industrial', categoryId: 'C01', partnerOutletIds: [], warehouseCapacityUnits: 100,
    policies: { priceIndexBps: 10_000, prices: [], deliveryLimits: [], replenishment: [] }, workforce: [] }
}
