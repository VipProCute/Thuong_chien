import type { Content } from '@tc/contracts'
import { armMedians, medianTable, type Arm, type Experiment } from '../experiment.ts'
import { playerCommands } from '../match.ts'

const creditShelf = (base: Content): Content => ({ ...base, outlets: base.outlets.map(outlet => ({ ...outlet,
  creditLimitVnd: outlet.creditLimitVnd * 5, shelfCapacityPacks: outlet.shelfCapacityPacks * 5,
})) })
const variants: { id: string; content?: Arm['content']; prices: number[] }[] = [
  { id: 'base', prices: [95, 100, 105, 110] },
  { id: 'credit-shelf-x5', content: creditShelf, prices: [95, 100, 105, 110] },
  { id: 'households-div20', prices: [95, 100, 105, 110], content: base => {
    const cohorts = base.cohorts.map(cohort => ({ ...cohort, count: Math.max(1, Math.floor(cohort.count / 20)) }))
    return { ...base, cohorts, regions: base.regions.map(region => ({ ...region,
      households: cohorts.filter(cohort => cohort.regionId === region.id).reduce((sum, cohort) => sum + cohort.count, 0),
    })) }
  } },
  { id: 'credit-shelf-wh-x5', prices: [95, 110], content: base => ({ ...creditShelf(base),
    startingWarehouseCapacityUnits: base.startingWarehouseCapacityUnits * 5,
  }) },
]

export function arcElasticity(lowPacks: number, highPacks: number): number {
  return ((highPacks - lowPacks) / ((highPacks + lowPacks) / 2)) / ((110 - 95) / ((110 + 95) / 2))
}

const experiment: Experiment = {
  name: 'price-response', seeds: [1, 2, 3, 4, 5, 6, 7, 8], weeks: 12,
  arms: variants.flatMap(variant => variant.prices.map(price => ({
    id: `${variant.id}-${price}`, content: variant.content,
    player: { regionId: 'industrial', categoryId: 'C07', policy: (state, content, previous) => [
      ...(state.round === 1 ? [{ type: 'SET_PRICE_INDEX' as const, indexBps: price * 100 }] : []),
      ...playerCommands(state, content, previous, 14),
    ] },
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
