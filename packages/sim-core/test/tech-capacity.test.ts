import { describe, expect, it } from 'vitest'
import { TechCompanyStateSchema, TechOwnedProductSchema, isBalanced, type TechCompanyState, type TechOwnedProduct } from '@tc/contracts'
import { betaTech, betaTechS3 } from '../../content/src/beta-tech.ts'
import { quoteItCapacityUpgrade, upgradeItCapacity } from '../src/tech/capacity.ts'
import {
  billTechUpkeep, isTechSuspended, payTechArrears, reactivateTechProducts, settleTechArrear,
} from '../src/tech/maintenance.ts'

const content = betaTech
function owned(productId: string, over: Partial<TechOwnedProduct> = {}): TechOwnedProduct {
  const product = content.products.find(row => row.id === productId)!
  const base = content.families.find(row => row.id === product.familyId)!.basePriceVnd
  return TechOwnedProductSchema.parse({
    productId, familyId: product.familyId, vendorId: product.vendorId, equipped: true, stars: 1,
    purchasePaymentsVnd: [base], lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [], ...over,
  })
}
function company(products: TechOwnedProduct[], week: number, level = 1, upgradeWeek = 0): TechCompanyState {
  return TechCompanyStateSchema.parse({
    companyId: 'c1', capacityLevel: level, capacityUpgradeWeek: upgradeWeek,
    everOwnedActiveFamilies: [...new Set(products.map(row => row.familyId).filter((id): id is 'dms' | 'erp' | 'hrms' => ['dms', 'erp', 'hrms'].includes(id)))],
    products,
    shop: { week, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
      offers: [1, 2, 3, 4, 5].map(slot => ({ offerId: `e${slot}`, slot, generatedWeek: week, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) },
  })
}
const base = { content, durationWeeks: 52 as const }
const fee = (productId: string, stars = 1) =>
  content.families.find(row => row.id === productId.split('_').slice(1).join('_'))!.stars[stars - 1]!.weeklyFeeVnd

describe('IT capacity upgrades', () => {
  it('quotes each level with the contract cost and unlock week, null at the top', () => {
    const costs = [50, 90, 150, 230, 350].map(m => m * 1_000_000)
    const weeks = [5, 10, 17, 26, 36]
    for (let level = 1; level <= 5; level++) {
      expect(quoteItCapacityUpgrade({ ...base, company: company([], weeks[level - 1]!, level, level === 1 ? 0 : weeks[level - 2]!) }))
        .toMatchObject({ toLevel: level + 1, costVnd: costs[level - 1], unlockWeek: weeks[level - 1], slots: [6, 8, 10, 12, 15][level - 1] })
    }
    expect(quoteItCapacityUpgrade({ ...base, company: company([], 36, 6, 36) })).toBeNull()
  })
  it('pays once, posts a balanced entry and does not mutate its input', () => {
    const before = company([], 5)
    const frozen = JSON.stringify(before)
    const result = upgradeItCapacity({ ...base, company: before, cashVnd: 60_000_000 })
    expect(JSON.stringify(before)).toBe(frozen)
    expect(result).toMatchObject({ cashVnd: 10_000_000, costVnd: 50_000_000 })
    expect(result.company).toMatchObject({ capacityLevel: 2, capacityUpgradeWeek: 5 })
    expect(isBalanced(result.entry)).toBe(true)
  })
  it('refuses early, same-week repeat, no cash and the maximum level without side effects', () => {
    expect(() => upgradeItCapacity({ ...base, company: company([], 4), cashVnd: 1e9 })).toThrow('not unlocked')
    expect(() => upgradeItCapacity({ ...base, company: company([], 10, 2, 10), cashVnd: 1e9 })).toThrow('once per week')
    expect(() => upgradeItCapacity({ ...base, company: company([], 5), cashVnd: 49_999_999 })).toThrow('Insufficient')
    expect(() => upgradeItCapacity({ ...base, company: company([], 40, 6, 36), cashVnd: 1e9 })).toThrow('maximum')
    expect(() => upgradeItCapacity({ ...base, company: company([], 5), cashVnd: 1.5 })).toThrow()
  })
  it('ERROR infrastructure quote and debit floor once ignore IT fees validate effects and cap seed=11 week=5', () => {
    const infra = betaTech.vendors.find(row => row.id === 'cmc')!.thresholds[0]!.effects[0]!
    const itFee = betaTech.vendors.find(row => row.id === 'viettel')!.thresholds[0]!.effects[0]!
    const input = { ...base, company: company([], 5), effects: [{ ...infra, value: 1 }, { ...infra, value: 1 }, itFee] }
    const costVnd = 49_990_000
    expect(quoteItCapacityUpgrade(input)!.costVnd).toBe(costVnd)
    const result = upgradeItCapacity({ ...input, cashVnd: costVnd })
    expect(result).toMatchObject({ cashVnd: 0, costVnd, entry: { cause: 'IT capacity level 2', lines: [
      { account: 'tech_fees', debit: costVnd, credit: 0 }, { account: 'cash', debit: 0, credit: costVnd },
    ] } })
    expect(() => upgradeItCapacity({ ...input, cashVnd: costVnd - 1 })).toThrow('Insufficient')
    expect(quoteItCapacityUpgrade({ ...input, effects: [{ ...infra, value: 4500 }, { ...infra, value: 4500 }] })!.costVnd).toBe(27_500_000)
    expect(quoteItCapacityUpgrade({ ...input, effects: [itFee] })!.costVnd).toBe(50_000_000)
    expect(() => quoteItCapacityUpgrade({ ...input, effects: [{ ...infra, value: -1 }] })).toThrow()
    expect(() => quoteItCapacityUpgrade({ ...input, effects: [{ ...infra, scope: 'recurring_it' }] })).toThrow()
  })
  it('caps S3 at level 3', () => {
    expect(quoteItCapacityUpgrade({ ...base, content: betaTechS3, company: company([], 30, 3, 17) })).toBeNull()
  })
})

describe('tech upkeep lifecycle', () => {
  const dms = 'viettel_dms'
  const erp = 'fpt_erp'
  it('bills equipped licenses once per week and is idempotent', () => {
    const start = company([owned(dms), owned(erp), owned('vnpt_wms', { equipped: false })], 3)
    const first = billTechUpkeep({ ...base, company: start, cashVnd: 10_000_000 })
    expect(first.cashVnd).toBe(10_000_000 - fee(dms) - fee(erp))
    expect(first.entries).toHaveLength(2)
    expect(first.entries.every(isBalanced)).toBe(true)
    expect(first.company.products.map(row => row.lastUpkeepWeek)).toEqual([3, 3, 0])
    const again = billTechUpkeep({ ...base, company: first.company, cashVnd: first.cashVnd })
    expect(again).toMatchObject({ cashVnd: first.cashVnd, entries: [] })
  })
  it('records one payable on shortfall, suspends next week and never bills the arrear again', () => {
    const start = company([owned(dms), owned(erp)], 3)
    const first = billTechUpkeep({ ...base, company: start, cashVnd: fee(dms) })
    const late = first.company.products.find(row => row.productId === erp)!
    expect(late.arrears).toEqual([{ payableId: `tech_upkeep_${erp}_w3`, week: 3, outstandingVnd: fee(erp) }])
    expect(late.suspendedFromWeek).toBe(4)
    expect(first.cashVnd).toBe(0)
    expect(first.entries.map(row => row.lines.map(line => line.account))).toEqual([['tech_fees', 'cash'], ['tech_fees', 'payable']])
    const next = { ...first.company, shop: { ...first.company.shop, week: 4 } }
    const week4 = billTechUpkeep({ ...base, company: next, cashVnd: 1e9 })
    expect(week4.company.products.find(row => row.productId === erp)).toMatchObject({ lastUpkeepWeek: 3, suspendedFromWeek: 4 })
    expect(isTechSuspended(late, 4)).toBe(true)
    expect(isTechSuspended(late, 3)).toBe(false)
    expect(week4.entries).toHaveLength(1)
    expect(week4.cashVnd).toBe(1e9 - fee(dms))
  })
  it('keeps the suspended license owned and equipped (survival tier), never deleted', () => {
    const first = billTechUpkeep({ ...base, company: company([owned(dms)], 3), cashVnd: 0 })
    expect(first.company.products).toHaveLength(1)
    expect(first.company.products[0]).toMatchObject({ equipped: true, suspendedFromWeek: 4 })
  })
  it('pays all arrears atomically, then reactivates only at lock', () => {
    const missed = billTechUpkeep({ ...base, company: company([owned(dms)], 3), cashVnd: 0 }).company
    const w5 = { ...missed, shop: { ...missed.shop, week: 5 } }
    expect(() => payTechArrears({ ...base, company: w5, cashVnd: fee(dms) - 1, productId: dms })).toThrow('Insufficient')
    const paid = payTechArrears({ ...base, company: w5, cashVnd: fee(dms) + 7, productId: dms })
    expect(paid.cashVnd).toBe(7)
    expect(isBalanced(paid.entries[0]!)).toBe(true)
    expect(paid.entries[0]!.lines.map(line => line.account)).toEqual(['payable', 'cash'])
    expect(paid.company.products[0]).toMatchObject({ arrears: [], suspendedFromWeek: 4 })
    expect(() => payTechArrears({ ...base, company: paid.company, cashVnd: 1e9, productId: dms })).toThrow('no arrears')
    expect(reactivateTechProducts({ ...base, company: paid.company }).products[0]!.suspendedFromWeek).toBeNull()
  })
  it('keeps suspension after a partial ledger repayment and clears the arrear when fully paid', () => {
    const missed = billTechUpkeep({ ...base, company: company([owned(dms)], 3), cashVnd: 0 }).company
    const payableId = missed.products[0]!.arrears[0]!.payableId
    const partial = settleTechArrear({ ...base, company: missed, payableId, paidVnd: 1 })
    expect(partial.products[0]!.arrears[0]!.outstandingVnd).toBe(fee(dms) - 1)
    expect(reactivateTechProducts({ ...base, company: partial }).products[0]!.suspendedFromWeek).toBe(4)
    expect(() => settleTechArrear({ ...base, company: partial, payableId, paidVnd: fee(dms) })).toThrow('exceeds')
    const cleared = settleTechArrear({ ...base, company: partial, payableId, paidVnd: fee(dms) - 1 })
    expect(cleared.products[0]!.arrears).toEqual([])
  })
  it('uses the star fee and an explicit fee override', () => {
    const star2 = owned(dms, { stars: 2, purchasePaymentsVnd: [1, 2] })
    expect(billTechUpkeep({ ...base, company: company([star2], 12), cashVnd: 1e9 }).cashVnd).toBe(1e9 - fee(dms, 2))
    expect(billTechUpkeep({ ...base, company: company([owned(dms)], 3), cashVnd: 100, feesVnd: { [dms]: 40 } }).cashVnd).toBe(60)
  })
})
