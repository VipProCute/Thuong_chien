import { isBalanced } from '@tc/contracts'
import type { MatchChannelState } from '@tc/contracts'
import { describe, expect, it } from 'vitest'
import { activateSites, closeSite, resolveSiteOpenings, weeklySiteCosts } from '../src/channels/sites.ts'
import type { SiteOpeningInput } from '../src/channels/sites.ts'

const rules = {
  gt: { startAvailable: true, receivableDays: 7 },
  ownedStore: { requiredActiveStars: { DMS: 2, ERP: 2, TMS: 2 }, existingCommitmentsSurviveDowngrade: true },
} as const
const site = (id: string, regionId = 'r1') => ({
  id, name: id, regionId, clusterId: 'c', position: { x: 1, y: 1 }, shelfCapacityPacks: 100,
  dailyServiceCapacityPacks: 50, permittedHandling: ['ambient'] as ('ambient')[], openingCostVnd: 60_000_000,
  weeklyRentVnd: 1_000_000, weeklyFixedCashCostVnd: 6_000_000, buildDays: 7 as const,
})
const empty = (companyId: string) => ({
  companyId, retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [],
})
const gate = (companyId: string, changes: Record<string, unknown> = {}): SiteOpeningInput['companies'][number] => ({
  companyId, activeStars: { DMS: 2, ERP: 2, TMS: 2 }, cashVnd: 200_000_000, staffAvailable: 5, staffRequired: 3,
  requiredHandling: ['ambient'], ...changes,
})
const base = (changes: Partial<SiteOpeningInput> = {}): SiteOpeningInput => ({
  seed: 7, week: 3, rules, sites: [site('s1'), site('s2')], openRegionIds: ['r1'],
  state: { companies: [empty('a'), empty('b')] } as MatchChannelState,
  companies: [gate('a'), gate('b')], bids: [], ...changes,
})
const bid = (companyId: string, siteId: string, maxWeeklyRentVnd = 1_000_000) => ({ companyId, siteId, maxWeeklyRentVnd })

describe('retail site openings', () => {
  it('ERROR uncontested site signs at catalogue rent, activates next week, posts balanced capex', () => {
    const r = resolveSiteOpenings(base({ bids: [bid('a', 's1', 5_000_000)] }))
    expect(r.signed).toEqual([{ companyId: 'a', siteId: 's1', weeklyRentVnd: 1_000_000, activationWeek: 4 }])
    expect(r.state.companies[0].retailSites[0]).toMatchObject({ status: 'BUILDING', signedWeek: 3, activationWeek: 4, weeklyFixedCashCostVnd: 6_000_000 })
    expect(r.entries.length).toBe(1)
    expect(r.entries.every(isBalanced)).toBe(true)
    expect(r.entries[0].lines).toContainEqual({ account: 'cash', debit: 0, credit: 60_000_000 })
  })

  it('ERROR gates reject: tech, funds, staff, storage, region, ceiling, unknown', () => {
    const lowTech = gate('a', { activeStars: { DMS: 2, ERP: 1, TMS: 2 } })
    const reasons = (companies: SiteOpeningInput['companies'], bids: SiteOpeningInput['bids'], sites = [site('s1')]) =>
      resolveSiteOpenings(base({ companies, bids, sites })).rejected.map(x => x.reason)
    expect(reasons([lowTech], [bid('a', 's1')])).toEqual(['TECH_GATE'])
    expect(reasons([gate('a', { activeStars: { DMS: null, ERP: 2, TMS: 2 } })], [bid('a', 's1')])).toEqual(['TECH_GATE'])
    expect(reasons([gate('a', { cashVnd: 59_999_999 })], [bid('a', 's1')])).toEqual(['FUNDS'])
    expect(reasons([gate('a', { staffAvailable: 2 })], [bid('a', 's1')])).toEqual(['STAFF'])
    expect(reasons([gate('a', { requiredHandling: ['chilled'] })], [bid('a', 's1')])).toEqual(['STORAGE'])
    expect(reasons([gate('a')], [bid('a', 's1')], [site('s1', 'r9')])).toEqual(['REGION_CLOSED'])
    expect(reasons([gate('a')], [bid('a', 's1', 999_999)])).toEqual(['RENT_ABOVE_CEILING'])
    expect(reasons([gate('a')], [bid('a', 'nope')])).toEqual(['UNKNOWN_SITE'])
  })

  it('ERROR one company cannot reserve more than its cash across several bids', () => {
    const r = resolveSiteOpenings(base({ companies: [gate('a', { cashVnd: 100_000_000 })], bids: [bid('a', 's1'), bid('a', 's2')] }))
    expect(r.signed.map(x => x.siteId)).toEqual(['s1'])
    expect(r.rejected).toEqual([{ companyId: 'a', siteId: 's2', reason: 'FUNDS' }])
  })

  it('ERROR contested site: highest committed rent wins, loser reservation released, fixed cost follows rent', () => {
    const r = resolveSiteOpenings(base({ bids: [bid('a', 's1', 2_000_000), bid('b', 's1', 3_000_000)] }))
    expect(r.signed).toEqual([{ companyId: 'b', siteId: 's1', weeklyRentVnd: 3_000_000, activationWeek: 4 }])
    expect(r.state.companies[1].retailSites[0].weeklyFixedCashCostVnd).toBe(8_000_000)
    expect(r.released).toEqual([{ companyId: 'a', siteId: 's1', amountVnd: 60_000_000 }])
    expect(r.entries.map(e => e.companyId)).toEqual(['b'])
  })

  it('ERROR ties rotate by seed, ignore input order, and both outcomes occur', () => {
    const winner = (seed: number, order: boolean) => resolveSiteOpenings(base({
      seed, bids: order ? [bid('a', 's1', 2e6), bid('b', 's1', 2e6)] : [bid('b', 's1', 2e6), bid('a', 's1', 2e6)],
    })).signed[0].companyId
    const winners = new Set<string>()
    for (let seed = 1; seed <= 20; seed++) {
      expect(winner(seed, true)).toBe(winner(seed, false))
      winners.add(winner(seed, true))
    }
    expect(winners).toEqual(new Set(['a', 'b']))
  })

  it('ERROR a site signed by someone else (or by yourself) cannot be bid again', () => {
    const first = resolveSiteOpenings(base({ bids: [bid('a', 's1')] }))
    const again = resolveSiteOpenings(base({ state: first.state, week: 4, bids: [bid('b', 's1', 9e6), bid('a', 's1')] }))
    expect(again.rejected.map(x => x.reason)).toEqual(['SITE_TAKEN', 'SITE_TAKEN'])
    expect(again.signed).toEqual([])
  })

  it('ERROR inputs are not mutated', () => {
    const input = base({ bids: [bid('a', 's1', 2e6), bid('b', 's1', 2e6)] })
    const copy = JSON.stringify(input)
    resolveSiteOpenings(input)
    expect(JSON.stringify(input)).toBe(copy)
  })

  it('ERROR downgrade keeps signed sites: they activate, charge rent once, and only new openings are gated', () => {
    const signed = resolveSiteOpenings(base({ bids: [bid('a', 's1')] })).state
    const opened = activateSites(signed, 4)
    expect(opened.companies[0].retailSites[0].status).toBe('OPEN')
    expect(activateSites(signed, 3).companies[0].retailSites[0].status).toBe('BUILDING')
    expect(weeklySiteCosts(signed, 4)).toEqual([]) // building sites cost nothing yet
    const costs = weeklySiteCosts(opened, 4)
    expect(costs.length).toBe(1)
    expect(costs[0].lines).toEqual([
      { account: 'rent', debit: 1_000_000, credit: 0 }, { account: 'wages', debit: 5_000_000, credit: 0 },
      { account: 'cash', debit: 0, credit: 6_000_000 },
    ])
    expect(isBalanced(costs[0])).toBe(true)
    const downgraded = resolveSiteOpenings(base({
      state: opened, week: 5, companies: [gate('a', { activeStars: { DMS: 0, ERP: null, TMS: 1 } })], bids: [bid('a', 's2')],
    }))
    expect(downgraded.rejected.map(x => x.reason)).toEqual(['TECH_GATE'])
    expect(downgraded.state.companies[0].retailSites[0].status).toBe('OPEN')
  })

  it('ERROR closing is refused while stock sits on the shelf, otherwise records the closed week', () => {
    const open = activateSites(resolveSiteOpenings(base({ bids: [bid('a', 's1')] })).state, 4)
    const closed = closeSite(open, 'a', 's1', 6)
    expect(closed.companies[0].retailSites[0]).toMatchObject({ status: 'CLOSED', closedWeek: 6 })
    expect(weeklySiteCosts(closed, 7)).toEqual([])
    const lot = {
      id: 'l1', skuId: 'k', owner: { kind: 'COMPANY' as const, companyId: 'a' },
      location: { kind: 'OWNED_SHELF' as const, companyId: 'a', siteId: 's1' }, supplierCompanyId: null,
      qty: 3, unitCostVnd: 10, costRemainderVnd: 0, receivedDay: 1, expiryDay: 50,
    }
    const stocked = { companies: [{ ...open.companies[0], ownedShelfLots: [lot] }, open.companies[1]] }
    expect(() => closeSite(stocked, 'a', 's1', 6)).toThrow('still holds stock')
  })

  it('ERROR rent overflow is rejected', () => {
    expect(() => resolveSiteOpenings(base({ bids: [bid('a', 's1', Number.MAX_SAFE_INTEGER + 1)] }))).toThrow()
  })
})
