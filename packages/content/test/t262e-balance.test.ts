import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { anPhuBeta as beta, betaToMeasure } from '../src/index.ts'

const readDoc = (name: string) => readFileSync(new URL(`../../../docs/content-beta/${name}`, import.meta.url), 'utf8')
const cells = (text: string) => text.split('\n').filter(line => line.startsWith('|')).map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
const number = (cell: string) => Number(cell.replaceAll(',', ''))
const measured = cells(readDoc('coverage-4536254.md')).filter(row => row[1] === 'offered')
const touched = ['C01', 'C10', 'C18', 'C19']
const regions = ['industrial', 'residential', 'central_market', 'new_urban', 'suburban']
const multipliers: Record<string, number[]> = {
  C01: [1, 1, 1, 1, 1.2], C10: [1, .8, 1, .7, 1], C19: [1, 1, 2, .75, 1.25],
}

describe('T262e regional balance candidate (arithmetic is not measured acceptance)', () => {
  it('ERROR T262e: pins regional groups, envelopes and summed wallets without changing other water/oil regions', () => {
    const water = [16, 16, 20, 16, 14.4]
    const oil = [4.4, 4.4, 5.5, 3.85, 6.6]
    const baby = [.1, .15, .2, .15, .1875]
    const budgets: Record<string, number[]> = {
      C01: [50000, 60000, 75000, 60000, 54000],
      C10: [40000, 40000, 50000, 35000, 60000],
      C19: [8000, 12000, 16000, 12000, 15000],
    }
    for (const cohort of beta.cohorts) {
      const r = regions.indexOf(cohort.regionId)
      const groups = { drinking_water: water[r]!, cooking_oil: oil[r]!,
        diaper_s: 6 * baby[r]!, diaper_l: 9.24 * baby[r]!, baby_wipes: 20 * baby[r]! }
      for (const [group, units] of Object.entries(groups)) {
        expect(cohort.weeklyDemandByGroupMilliUnits![group], `ERROR T262e ${cohort.id}/${group}`)
          .toBe(Math.round(units * cohort.count * 1000 + 1e-7))
      }
      for (const [category, values] of Object.entries(budgets)) {
        expect(cohort.weeklyEnvelopeVnd[category], `ERROR T262e envelope ${cohort.id}/${category}`).toBe(values[r])
      }
      expect(cohort.weeklyWalletVnd, `ERROR T262e wallet ${cohort.id}`)
        .toBe(Object.values(cohort.weeklyEnvelopeVnd).reduce((sum, value) => sum + value, 0))
      const fit = [.8, 1, 1, 1, 1.2][r]!
      expect(cohort.weeklyDemandByGroupMilliUnits!.rice_meal, `ERROR T262e rice alias ${cohort.id}`)
        .toBe(Math.round(50 * fit * cohort.count * 1000))
      expect(cohort.weeklyDemandByGroupMilliUnits!.fish_sauce, `ERROR T262e condiment alias ${cohort.id}`)
        .toBe(Math.round(6.5 * fit * cohort.count * 1000))
    }
    expect(betaToMeasure.seatProfitSpreadRegionalDemandEligibilityAndSachetCost).toBe('to measure')
    expect(beta.regions.map(region => region.weeklyRentVnd)).toEqual([2100000, 1750000, 800000, 4400000, 350000])
  })

  it('ERROR T262e: isolates the sachet discount and preserves child-size opening proportions', () => {
    for (const [profile, cost] of [['cheap', 152], ['balanced', 216], ['fast', 280]] as const) {
      const offers = beta.suppliers.find(supplier => supplier.id === `sup_beta_c18_${profile}`)!.offers
      expect(offers[0]!.unitCostVnd, `ERROR T262e sachet ${profile}`).toBe(cost)
      const ratio = { cheap: .72, balanced: .76, fast: .8 }[profile]
      expect(offers.slice(1).map(offer => offer.unitCostVnd), `ERROR T262e bottles ${profile}`)
        .toEqual([112000, 84000].map(price => price * ratio))
    }
    const weights = [20n, 21n, 50n]
    const costs = [79200n, 178200n, 14850n]
    const weightedCost = weights.reduce((sum, weight, i) => sum + weight * costs[i]!, 0n)
    expect(beta.startingInventory.filter(lot => lot.skuId.startsWith('C19-')).map(lot => lot.qty), 'ERROR T262e baby opening')
      .toEqual(weights.map(weight => Number(17280000n * weight / weightedCost)))
  })

  it('ERROR T262e seed=1 week=52: reproduces calibration errors and checks only the arithmetic candidate band', () => {
    const oldRegions = ['central_market', 'industrial', 'new_urban', 'residential', 'suburban']
    const oldRows = cells(readDoc('t262d-balance.md').split('## 6. All 97 per-seat predictions')[1]!.split('## 7.')[0]!)
      .filter(row => touched.includes(row[0]!))
    const errors = touched.map(category => {
      const predictionRow = oldRows.find(row => row[0] === category)!
      const residuals = measured.filter(row => row[0]!.endsWith(category)).map(row => {
        const region = row[0]!.slice(0, -4)
        return number(row[3]!) - number(predictionRow[oldRegions.indexOf(region) + 1]!)
      })
      const bias = residuals.reduce((sum, value) => sum + value, 0) / residuals.length
      const mae = residuals.reduce((sum, value) => sum + Math.abs(value), 0) / residuals.length
      const calibratedMae = residuals.reduce((sum, value) => sum + Math.abs(value - bias), 0) / residuals.length
      expect(residuals, `ERROR T262e calibration ${category} seed=1 week=52`).toHaveLength(5)
      return { category, bias, mae, calibratedMae }
    })
    const predictions = measured.map(row => {
      const [region, category] = row[0]!.split('-') as [string, string]
      const profit = number(row[3]!)
      const fixed = 468 + 52 * beta.regions.find(row => row.id === region)!.weeklyRentVnd / 1e6
      const g = multipliers[category]?.[regions.indexOf(region)] ?? 1
      // Consumer packs/wholesale revenue do not identify SKU mix: this is a sensitivity surrogate only.
      const sachets = Math.max(0, Math.min(number(row[6]!), (112000 * number(row[6]!) - number(row[2]!) * 1e6) / 110400))
      const predicted = category === 'C18' ? profit + .0004 * sachets : (profit + fixed) * g - fixed
      return { seat: row[0]!, profit, predicted }
    })
    expect(predictions, 'ERROR T262e offered set seed=1 week=52').toHaveLength(97)
    const median = predictions.map(row => row.predicted).sort((a, b) => a - b)[48]!
    expect(median, 'ERROR T262e arithmetic median seed=1 week=52').toBe(1036)
    for (const row of predictions) {
      expect(row.predicted, `ERROR T262e candidate lower ${row.seat} seed=1 week=52`).toBeGreaterThanOrEqual(.4 * median)
      expect(row.predicted, `ERROR T262e candidate upper ${row.seat} seed=1 week=52`).toBeLessThanOrEqual(2.5 * median)
      if (!touched.some(category => row.seat.endsWith(category))) {
        expect(row.predicted, `ERROR T262e unchanged prediction ${row.seat} seed=1 week=52`).toBeCloseTo(row.profit, 8)
      }
    }
    const expectedErrors = [[70.88, 166.24, 152.064], [1469.48, 1469.48, 738.864],
      [-462.32, 531.56, 604.304], [299.1, 771.18, 950.64]]
    for (const [i, row] of errors.entries()) {
      for (const [j, value] of [row.bias, row.mae, row.calibratedMae].entries()) {
        expect(value, `ERROR T262e calibration error ${row.category} seed=1 week=52`).toBeCloseTo(expectedErrors[i]![j]!, 6)
      }
    }
    const expected: Record<string, number[]> = {
      C01: [721, 894, 801, 589, 530.4], C10: [2033, 2135.4, 2192, 2136, 1362],
      C18: [722.7, 892.1, 916, 523.4, 732.6], C19: [612, 1910, 563.6, 2146.3, 532.8],
    }
    for (const category of touched) {
      expect(regions.map(region => Math.round(predictions.find(row => row.seat === `${region}-${category}`)!.predicted * 10) / 10),
        `ERROR T262e documented prediction ${category} seed=1 week=52`).toEqual(expected[category])
    }
  })
})
