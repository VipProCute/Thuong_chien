import { describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureMatchConfig } from '@tc/contracts'
import { anPhuBeta } from '../../content/src/an-phu-beta.ts'
import { publicSeatContribution } from '../src/index.ts'
import { pickNpcSetup } from '../src/npc/index.ts'
import { createRng } from '../src/rng/index.ts'
import { createInitialState } from '../src/setup.ts'

const players = [{ id: 'npc', name: 'NPC', profile: 'BALANCED' as const }]
const config = { ...fixtureMatchConfig, contentVersion: anPhuBeta.contentVersion, npcModel: 'utility-v3' }

describe('public-seat score', () => {
  it('ERROR R19 urban C15 vs C12 public scores with the expiry guard and actual opening payroll (T262d content) seed=1 week=0', () => {
    const c15 = publicSeatContribution(anPhuBeta, 'new_urban', 'C15')!
    const c12 = publicSeatContribution(anPhuBeta, 'new_urban', 'C12')!
    // R19 gross: leaves 13.04M × 3/7, tomatoes 22M, oranges 19.96M; payroll 9M, rent 4.4M (T262d).
    expect(c15).toBeCloseTo(34_148_571.42857143, 5)
    expect(c12).toBeCloseTo(33_868_406.34920634, 5)
    // T262d raised C12 costs and urban rent; after T312 C15 is no longer a trap (coverage f08d08e: C15 1.29–1.62B), so the order flips.
    expect(c15).toBeGreaterThan(c12)
    const content = { ...anPhuBeta,
      regions: anPhuBeta.regions.map(region => ({ ...region, open: region.id === 'new_urban' })),
      categories: anPhuBeta.categories.filter(category => ['C12', 'C15'].includes(category.id)),
    }
    const state = createInitialState(config, anPhuBeta, players)
    expect(pickNpcSetup(state, 'npc', content, createRng(1), 'utility-v3'))
      .toEqual({ regionId: 'new_urban', categoryId: 'C15' })
  })

  it.each([7, 10, 180])('ERROR a %i-day SKU retains its undiscounted contribution seed=1 week=0', expiryDays => {
    const content = structuredClone(fixtureContentMini)
    content.skus[0]!.expiryDays = expiryDays
    expect(publicSeatContribution(content, 'industrial', 'C07')).toBe(40 * 2700 - 6_400_000 - 1_000_000)
  })

  it.each([2700, 0, -1000])('ERROR each positive SKU is discounted separately without softening spread=%i seed=1 week=0', spread => {
    const content = structuredClone(fixtureContentMini)
    content.skus[0]!.expiryDays = 3
    content.skus.push({ ...content.skus[0]!, id: 'second', expiryDays: 1, wholesalePriceVnd: 7000 + 300 + spread })
    content.suppliers[0]!.offers.push({ ...content.suppliers[0]!.offers[0]!, skuId: 'second' })
    const secondGross = 40 * spread * (spread > 0 ? 1 / 7 : 1)
    expect(publicSeatContribution(content, 'industrial', 'C07'))
      .toBeCloseTo(40 * 2700 * 3 / 7 + secondGross - 6_400_000 - 1_000_000, 6)
  })

  it('ERROR payroll matches the actual starter workforce rather than regional new-hire rates seed=1 week=0', () => {
    const content = structuredClone(anPhuBeta)
    const state = createInitialState(config, content, players)
    const payroll = state.companies[0]!.workforce.reduce((sum, group) => sum + group.headcount * group.weeklyWageVnd, 0)
    expect(payroll).toBe(9_000_000)
    const score = publicSeatContribution(content, 'new_urban', 'C15')!
    content.startingWorkforce = { sales: 0, warehouse: 0, admin: 0 }
    expect(publicSeatContribution(content, 'new_urban', 'C15')! - score).toBeCloseTo(payroll, 6)
    content.startingWorkforce = { ...anPhuBeta.startingWorkforce }
    content.regions.find(region => region.id === 'new_urban')!.baseWeeklyWageVndByRole = {
      sales: 99_000_000, warehouse: 98_000_000, admin: 97_000_000,
    }
    expect(publicSeatContribution(content, 'new_urban', 'C15')).toBe(score)
    content.roles.find(role => role.role === 'sales')!.baseWeeklyWageVnd += 100_000
    expect(publicSeatContribution(content, 'new_urban', 'C15')).toBe(score - 200_000)
  })

  it('ERROR identical public facts produce the same score with poisoned hidden fields seed=1 week=0', () => {
    const content = structuredClone(anPhuBeta)
    const before = structuredClone(content)
    const expected = publicSeatContribution(content, 'new_urban', 'C15')
    expect(content).toEqual(before)
    for (const key of ['cohorts', 'market', 'onlineReach', 'events', 'eventRules']) {
      Object.defineProperty(content, key, { get: () => { throw new Error(`ERROR hidden ${key} seed=1 week=0`) } })
    }
    expect(publicSeatContribution(content, 'new_urban', 'C15')).toBe(expected)
  })
})
