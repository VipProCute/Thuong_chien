import type { Content } from '@tc/contracts'
import { armMedians, medianTable, type Arm, type Experiment } from '../experiment.ts'
import { z } from 'zod'
import { playerCommands } from '../match.ts'
import type { Plans } from '../experiment.ts'

export const plans: Plans = { 'cover-price': params => {
  const { priceIndexBps, coverDays } = z.object({ priceIndexBps: z.number().int(), coverDays: z.number().int().positive() }).parse(params)
  return (state, content, previous) => [
    ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: priceIndexBps }] : []),
    ...playerCommands(state, content, previous, coverDays),
  ]
} }

const creditShelf = (base: Content): Content => ({ ...base, outlets: base.outlets.map(outlet => ({ ...outlet,
  creditLimitVnd: outlet.creditLimitVnd * 5, shelfCapacityPacks: outlet.shelfCapacityPacks * 5,
})) })
function householdsDiv20(base: Content): Content {
  const cohorts = base.cohorts.map(cohort => ({ ...cohort, count: Math.max(1, Math.floor(cohort.count / 20)) }))
  return { ...base, cohorts, regions: base.regions.map(region => ({ ...region,
    households: cohorts.filter(cohort => cohort.regionId === region.id).reduce((sum, cohort) => sum + cohort.count, 0),
  })) }
}
const variants: { id: string; content?: Arm['content']; prices: number[]; model?: string }[] = [
  { id: 'base', prices: [95, 100, 105, 110] },
  { id: 'credit-shelf-x5', content: creditShelf, prices: [95, 100, 105, 110] },
  { id: 'households-div20', prices: [95, 100, 105, 110], content: base => householdsDiv20(base) },
  { id: 'credit-shelf-wh-x5', prices: [95, 110], content: base => ({ ...creditShelf(base),
    startingWarehouseCapacityUnits: base.startingWarehouseCapacityUnits * 5,
  }) },
  // G1 arms: the candidate model on base content and on the spare-stock variant.
  { id: 'v2-base', prices: [95, 100, 105, 110], model: 'logit-v2' },
  { id: 'v2-households-div20', prices: [95, 100, 105, 110], model: 'logit-v2', content: base => householdsDiv20(base) },
]

export function arcElasticity(lowPacks: number, highPacks: number): number {
  return ((highPacks - lowPacks) / ((highPacks + lowPacks) / 2)) / ((110 - 95) / ((110 + 95) / 2))
}

const experiment: Experiment = {
  name: 'price-response', seeds: [1, 2, 3, 4, 5, 6, 7, 8], weeks: 12, plans,
  arms: variants.flatMap(variant => variant.prices.map(price => ({
    id: `${variant.id}-${price}`, content: variant.content, model: variant.model ?? 'logit-v1',
    player: { regionId: 'industrial', categoryId: 'C07' },
    planId: 'cover-price', params: { priceIndexBps: price * 100, coverDays: 14 },
  }))),
  summary: rows => {
    const medians = armMedians(rows)
    return [medianTable(rows), '', 'Variant | Arc elasticity 95→110', ...variants.map(variant => {
      const low = medians.find(row => row.arm === `${variant.id}-95`)
      const high = medians.find(row => row.arm === `${variant.id}-110`)
      return `${variant.id} | ${low && high && low.packsSold + high.packsSold > 0 ? arcElasticity(low.packsSold, high.packsSold).toFixed(4) : 'n/a'}`
    })].join('\n')
  },
}
export default experiment
