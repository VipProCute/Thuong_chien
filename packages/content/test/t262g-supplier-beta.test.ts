import { describe, expect, it } from 'vitest'
import { anPhuBeta as beta, betaToMeasure } from '../src/an-phu-beta.ts'
import { anPhuM1 } from '../src/an-phu-m1.ts'
import { logitV3 } from '../../sim-core/src/market/models/logit-v3.ts'
import { createRng } from '../../sim-core/src/rng/index.ts'

const shareRatio = (sellers: number, priceRatio: number, sensitivity: number) => sellers / (1 + (sellers - 1) * priceRatio ** sensitivity)
const arcElasticity = (quantityRatio: number, priceRatio: number) => (quantityRatio - 1) / (quantityRatio + 1) * (priceRatio + 1) / (priceRatio - 1)

function orders(categoryId: string, sellers: number, priceRatio: number, legacyBeta = false, duplicate = false) {
  const sku = beta.skus.find(row => row.categoryId === categoryId)!
  const outlet = beta.outlets.find(row => row.storageCapabilities?.[beta.categories.find(row => row.id === categoryId)!.storage])!
  const content = { ...beta, outlets: beta.outlets.map(row => row.id === outlet.id
    ? { ...row, shelfCapacityPacks: 100_000, creditLimitVnd: 1_000_000_000_000 } : row),
  market: { ...beta.market!, categories: beta.market!.categories.map(row => legacyBeta
    ? { ...row, supplierBetaBps: row.categoryId === 'C01' ? 30_000 : row.categoryId === 'C07' ? 10_000 : 25_000 } : row) } }
  const offers = Array.from({ length: sellers }, (_, i) => ({ companyId: `company_${i}`, outletId: outlet.id, skuId: sku.id,
    wholesalePriceVnd: Math.round(sku.wholesalePriceVnd * (i === 0 ? priceRatio : 1)) }))
  return logitV3.outletReorderDay({ day: 7, content, shelves: [], openOrders: [],
    recentSales: [{ outletId: outlet.id, clusterId: outlet.clusterId, skuId: sku.id, supplierCompanyId: 'company_0', qty: 50_000, shelfValueVnd: 50_000 * sku.shelfPriceVnd }],
    offers: duplicate ? [...offers, offers[0]!] : offers, rng: createRng(1), priceMath: 'integer' })
}

describe('T262g supplier switching candidate (not a measured profit gate)', () => {
  it('ERROR T262g: pins all 20 coefficients, leaves no-buy and M1 unchanged, and registers the assumption', () => {
    expect(beta.market!.categories.map(row => [row.categoryId, row.supplierBetaBps])).toEqual(
      beta.categories.map(row => [row.id, 60_000]))
    expect(beta.market!.categories.map(row => row.noBuyWeightBps)).toEqual(
      beta.categories.map(row => row.id === 'C01' ? 12_000 : row.id === 'C06' ? 10_000 : 2500))
    expect(anPhuM1.market!.categories.map(row => [row.categoryId, row.supplierBetaBps])).toEqual([
      ['C01', 30_000], ['C07', 10_000], ['C06', 25_000], ['C16', 25_000],
    ])
    expect(betaToMeasure.supplierBetaAllCategories).toBe('to measure')
  })

  it.each(beta.categories.map(row => row.id))('ERROR T262g %s seed=1 week=1: matches the order-share formula, ties and monopoly control', categoryId => {
    expect(orders(categoryId, 1, 1.1)).toEqual(orders(categoryId, 1, 1.1, true))
    for (const sellers of [2, 4]) {
      const baseline = orders(categoryId, sellers, 1)
      const needed = baseline.reduce((sum, order) => sum + order.qty, 0)
      expect(Math.max(...baseline.map(row => row.qty)) - Math.min(...baseline.map(row => row.qty))).toBeLessThanOrEqual(1)
      expect(orders(categoryId, sellers, 1, false, true)).toEqual(baseline)
      for (const ratio of [1.05, 1.1]) {
        const repriced = orders(categoryId, sellers, ratio)
        const own = repriced.find(row => row.companyId === 'company_0')!.qty
        expect(repriced.reduce((sum, order) => sum + order.qty, 0)).toBe(needed)
        expect(Math.abs(own - needed / sellers * shareRatio(sellers, ratio, 6))).toBeLessThanOrEqual(1)
      }
    }
  })

  it('ERROR T262g: reproduces the documented share table and conditional 27-percent contribution guard', () => {
    for (const [sensitivity, sellers, loss5, loss10, elasticity10] of [
      [1, 2, 2.4, 4.8, -.51], [1, 4, 3.6, 7.0, -.76],
      [2.5, 2, 6.1, 11.9, -1.32], [2.5, 4, 8.9, 16.8, -1.92],
      [3, 2, 7.3, 14.2, -1.60], [3, 4, 10.6, 19.9, -2.32],
      [6, 2, 14.5, 27.8, -3.40], [6, 4, 20.3, 36.7, -4.71],
    ]) {
      expect(100 * (1 - shareRatio(sellers!, 1.05, sensitivity!))).toBeCloseTo(loss5!, 1)
      const q10 = shareRatio(sellers!, 1.1, sensitivity!)
      expect(100 * (1 - q10)).toBeCloseTo(loss10!, 1)
      expect(arcElasticity(q10, 1.1)).toBeCloseTo(elasticity10!, 2)
    }
    for (const sellers of [2, 4]) {
      const q = shareRatio(sellers, 1.1, 6)
      expect(q * (.27 + .1) / .27).toBeLessThan(1)
      expect(arcElasticity(q, 1.1)).toBeCloseTo(sellers === 2 ? -3.40 : -4.71, 2)
    }
    // Fixed mix/costs only: R20's 4.72B revenue and 715M profit do not identify an actual new match.
    for (const [sellers, profitMillion] of [[1, 1187], [2, 700.8], [4, 546.8]]) {
      const q = shareRatio(sellers!, 1.1, 6)
      const deltaMillion = 4720 * (.37 * q - .27)
      expect(715 + deltaMillion).toBeCloseTo(profitMillion!, 1)
    }
    const qMin = (1 - 3.5 / 21) / (1 + 3.5 / 21)
    const qMax = (1 - 4.5 / 21) / (1 + 4.5 / 21)
    const minTwoSellerBeta = Math.log((2 / qMin - 1)) / Math.log(1.1)
    const maxFourSellerBeta = Math.log((4 / qMax - 1) / 3) / Math.log(1.1)
    expect(minTwoSellerBeta).toBeGreaterThan(maxFourSellerBeta)
  })
})
