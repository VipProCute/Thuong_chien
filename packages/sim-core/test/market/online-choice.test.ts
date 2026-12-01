import { ContentSchema, IdSchema } from '@tc/contracts'
import { describe, expect, it, vi } from 'vitest'
import { chooseDay, key } from '../../src/market/models/choice.ts'
import { logitV3 } from '../../src/market/models/logit-v3.ts'
import type { OnlineOffer, SellOutInput } from '../../src/market/types.ts'
import { lcg, scenario, shelf } from './fixtures.ts'

type Checkout = Parameters<NonNullable<SellOutInput['online']>['admit']>[0]
const packs = (rows: { qty: number }[]) => rows.reduce((sum, row) => sum + row.qty, 0)
const onlineOffer = (overrides: Partial<OnlineOffer> = {}): OnlineOffer => ({ companyId: 'company_a', kind: 'MARKETPLACE',
  skuId: 'noodle_cup', qty: 10_000, priceVnd: 12_000, ...overrides })
function setup(demand = 100, reachBps = 10_000) {
  const content = scenario(demand)
  content.onlineReach = [{ cohortId: content.cohorts[0].id, categoryId: 'C07', occasion: 'PLANNED', reachBps }]
  content.market = { categories: [{ categoryId: 'C07', noBuyWeightBps: 0, supplierBetaBps: 10_000,
    substitution: { sameOutletBps: 0, otherOutletBps: 10_000, deferBps: 0, abandonBps: 0, maxDeferralDays: 2 } }], localSupply: [] }
  return ContentSchema.parse(content)
}
const run = (overrides: Partial<SellOutInput> = {}) => logitV3.sellOutDay({
  day: 1, content: setup(), shelves: [shelf({ qty: 10_000 })], carry: {}, rng: lcg(1), priceMath: 'integer', ...overrides,
})

describe('logit-v3 online choice', () => {
  it('ERROR shared-wallet seed=1 week=1: GT, owned shelves and both online kinds consume one need and wallet', () => {
    const content = setup()
    content.cohorts[0].weeklyWalletVnd = 1_200_000
    content.cohorts[0].weeklyEnvelopeVnd.C07 = 1_200_000
    content.outlets.push({ ...content.outlets[0], id: 'owned_store', position: { x: 200, y: 250 } })
    const checkouts: Checkout[] = []
    const online = { offers: [onlineOffer(), onlineOffer({ kind: 'D2C' })], admit: (checkout: Checkout) => { checkouts.push(checkout); return true } }
    const shelves = [shelf(), shelf({ outletId: 'owned_store' })]
    const before = structuredClone({ content, shelves, offers: online.offers })
    const result = run({ content, shelves, online })
    expect(packs(result.sales)).toBe(50)
    expect(packs(checkouts)).toBe(50)
    expect(checkouts.map(row => row.offer.kind).sort()).toEqual(['D2C', 'MARKETPLACE'])
    expect(result.carry[key('wallet', 0, content.cohorts[0].id)]).toBe(0)
    expect(result.carry[key('envelope', 0, content.cohorts[0].id, 'C07')]).toBe(0)
    expect(result.unmet).toEqual([])
    const ids = checkouts.map(row => IdSchema.parse(row.demandOriginId))
    expect(new Set(ids).size).toBe(ids.length)
    expect(checkouts.every(row => row.cohortId === content.cohorts[0].id)).toBe(true)
    for (let day = 2; day <= 7; day++) {
      const later = run({ content, shelves, online, day, carry: result.carry })
      expect(later.sales).toEqual([])
    }
    expect(checkouts).toHaveLength(2)
    expect({ content, shelves, offers: online.offers }).toEqual(before)
  })

  it.each(['integer', 'float'] as const)('ERROR reach-price-%s seed=1 week=1: planned cohort/category reach and quoted price weight online attraction', priceMath => {
    const bought = (reach: number, priceVnd = 12_000) => {
      const checkouts: Checkout[] = []
      const result = run({ content: setup(1000, reach), priceMath,
        online: { offers: [onlineOffer({ priceVnd })], admit: checkout => { checkouts.push(checkout); return true } } })
      expect(packs(result.sales) + packs(checkouts)).toBe(1000)
      return packs(checkouts)
    }
    expect(bought(2500)).toBe(200)
    expect(bought(10_000)).toBe(500)
    expect(bought(2500, 6000)).toBeGreaterThan(200)
    expect(bought(2500, 24_000)).toBeLessThan(200)
  })

  it.each(['missing', 'zero', 'immediate-only', 'other-cohort', 'other-category'] as const)(
    'ERROR unreachable-%s seed=1 week=1: unreachable offers preserve result and RNG position', mode => {
      const content = setup()
      if (mode === 'missing') delete content.onlineReach
      if (mode === 'zero') content.onlineReach![0].reachBps = 0
      if (mode === 'immediate-only') content.onlineReach = [{ ...content.onlineReach![0], occasion: 'IMMEDIATE_USE', reachBps: 0 }]
      if (mode === 'other-cohort') {
        content.cohorts.push({ ...structuredClone(content.cohorts[0]), id: 'other', weeklyDemandUnits: { C07: 0 } })
        content.onlineReach![0].cohortId = 'other'
      }
      if (mode === 'other-category') {
        content.categories.push({ ...content.categories[0], id: 'C99' })
        content.cohorts.forEach(cohort => { cohort.weeklyDemandUnits.C99 = 0; cohort.weeklyEnvelopeVnd.C99 = 0 })
        content.onlineReach![0].categoryId = 'C99'
      }
      const rng = lcg(1), baselineRng = lcg(1), admit = vi.fn(() => true)
      const baseline = run({ content, rng: baselineRng })
      const result = run({ content, rng, online: { offers: [onlineOffer()], admit } })
      expect(result).toEqual(baseline)
      expect(rng.nextU32()).toBe(baselineRng.nextU32())
      expect(admit).not.toHaveBeenCalled()
    },
  )

  it('ERROR refused-retry seed=1 week=1: a refusal spends nothing and the existing other-point retry serves the whole need', () => {
    const content = setup()
    content.cohorts[0].weeklyEnvelopeVnd.C07 = 1_200_000
    content.cohorts[0].weeklyWalletVnd = 1_200_000
    const admit = vi.fn(() => false)
    const result = run({ content, online: { offers: [onlineOffer()], admit } })
    expect(admit).toHaveBeenCalledTimes(1)
    expect(admit.mock.calls[0]).toBeDefined()
    expect(packs(result.sales)).toBe(100)
    expect(result.carry[key('wallet', 0, content.cohorts[0].id)]).toBe(0)
    expect(result.unmet).toEqual([])
  })

  it('ERROR refusal-sole-retry seed=1 week=1: retry refusal terminates rather than recursing or consuming money', () => {
    const content = setup(), checkouts: Checkout[] = []
    const result = run({ content, shelves: [], online: {
      offers: [onlineOffer(), onlineOffer({ companyId: 'company_b' })],
      admit: checkout => { checkouts.push(checkout); return false },
    } })
    expect(checkouts).toHaveLength(2)
    expect(result.sales).toEqual([])
    expect(packs(result.unmet)).toBe(100)
    expect(result.unmet.every(row => row.branch === 'LOST')).toBe(true)
    expect(result.memory!.deferredNeeds).toEqual([])
    expect(result.carry[key('wallet', 0, content.cohorts[0].id)]).toBe(1_000_000_000)
    expect(new Set(checkouts.map(row => row.demandOriginId)).size).toBe(2)
  })

  it('ERROR shelf-to-online-retry seed=1 week=1: a shelf shortage retries online without adding another need', () => {
    const checkouts: Checkout[] = []
    const result = run({ shelves: [shelf({ qty: 0 })], online: { offers: [onlineOffer({ qty: 100 })],
      admit: checkout => { checkouts.push(checkout); return true } } })
    expect(checkouts).toHaveLength(2)
    expect(packs(checkouts)).toBe(100)
    expect(result.sales).toEqual([])
    expect(result.unmet).toEqual([])
    expect(new Set(checkouts.map(row => row.demandOriginId)).size).toBe(2)
  })

  it('ERROR online-whole-packs seed=1 week=1: both paths consume standard units once and preserve packing remainders', () => {
    const content = setup(), checkouts: Checkout[] = []
    content.skus[0].pack.standardUnits = 3
    const result = run({ content, online: { offers: [onlineOffer()],
      admit: checkout => { checkouts.push(checkout); return true } } })
    expect(packs(checkouts)).toBe(16)
    expect(packs(result.sales)).toBe(16)
    expect(result.carry[key('units', content.cohorts[0].id, 'C07', 'C07')]).toBe(4)
    expect(3 * (packs(checkouts) + packs(result.sales)) + 4).toBe(100)
  })

  it('ERROR online-stock seed=1 week=1: admitted offer residuals are shared across cohorts and bounded by quote quantity', () => {
    const content = setup()
    content.cohorts.push({ ...structuredClone(content.cohorts[0]), id: 'second' })
    content.onlineReach!.push({ ...content.onlineReach![0], cohortId: 'second' })
    const checkouts: Checkout[] = []
    const result = run({ content, shelves: [], online: { offers: [onlineOffer({ qty: 70 })],
      admit: checkout => { checkouts.push(checkout); return true } } })
    expect(checkouts).toHaveLength(1)
    expect(packs(checkouts)).toBe(70)
    expect(packs(result.unmet)).toBe(130)
    expect(result.sales).toEqual([])
  })

  it('ERROR shared-warehouse seed=1 week=1: callback enforces shared stock across kinds and company-specific picking', () => {
    const checkouts: Checkout[] = [], accepted: Checkout[] = []
    let warehouse = 25
    const result = run({ online: { offers: [onlineOffer(), onlineOffer({ kind: 'D2C' }), onlineOffer({ companyId: 'company_b' })],
      admit: checkout => {
        checkouts.push(checkout)
        if (checkout.offer.companyId === 'company_b' || checkout.qty > warehouse) return false
        warehouse -= checkout.qty; accepted.push(checkout); return true
      } } })
    expect(packs(accepted)).toBe(25)
    expect(warehouse).toBe(0)
    expect(packs(result.sales) + packs(accepted) + packs(result.unmet)).toBe(100)
    expect(packs(result.unmet)).toBeGreaterThan(0) // A refused retry is lost, never a third pass.
    expect(checkouts).toHaveLength(4)
    expect(new Set(checkouts.map(row => row.demandOriginId)).size).toBe(4)
  })

  it('ERROR online-order seed=1 week=1: sorted offers replay deterministically with unique schema-compatible origins', () => {
    const content = setup()
    const quotes = [onlineOffer(), onlineOffer({ kind: 'D2C' }), onlineOffer({ companyId: 'company_b' })]
    const simulate = (offers: OnlineOffer[]) => {
      const checkouts: Checkout[] = [], rng = lcg(1)
      const result = run({ content, rng, online: { offers, admit: checkout => { checkouts.push(checkout); return true } } })
      return { checkouts, result, next: rng.nextU32() }
    }
    const first = simulate(quotes)
    expect(simulate([...quotes].reverse())).toEqual(first)
    expect(simulate(JSON.parse(JSON.stringify(quotes)))).toEqual(first)
    expect(first.checkouts.every(row => IdSchema.safeParse(row.demandOriginId).success)).toBe(true)
    const tomorrow: Checkout[] = []
    run({ content, day: 2, online: { offers: quotes, admit: checkout => { tomorrow.push(checkout); return true } } })
    expect(tomorrow.every(row => !first.checkouts.some(previous => previous.demandOriginId === row.demandOriginId))).toBe(true)
  })

  it('ERROR online-transaction seed=1 week=1: the household per-pack cap also applies to online checkout', () => {
    const content = setup(), admit = vi.fn(() => true)
    content.cohorts[0].maxTransactionVnd = 11_999
    const result = run({ content, shelves: [], online: { offers: [onlineOffer()], admit } })
    expect(admit).not.toHaveBeenCalled()
    expect(result.carry[key('wallet', 0, content.cohorts[0].id)]).toBe(1_000_000_000)
    expect(packs(result.unmet)).toBe(100)
  })

  it('ERROR online-pantry seed=1 week=1: pantry buys shelf stock only with the wallet left after online admissions', () => {
    const content = setup(10), checkouts: Checkout[] = []
    content.market!.categories[0].pantry = { maxWeeks: 1, capacityUnitsPerHousehold: 1000, weeklyDecayBps: 0 }
    content.cohorts[0].weeklyEnvelopeVnd.C07 = 90_000
    content.cohorts[0].weeklyWalletVnd = 90_000
    const offers = [onlineOffer({ priceVnd: 6000 })]
    const online = { offers, admit: (checkout: Checkout) => { checkouts.push(checkout); return true } }
    const result = run({ content, endDay: 7, shelves: [shelf({ shelfPriceVnd: 6000 })], online })
    expect(packs(checkouts)).toBe(5)
    expect(packs(result.sales)).toBe(10)
    expect(packs(result.memory!.pantry)).toBe(5)
    expect(result.carry[key('wallet', 0, content.cohorts[0].id)]).toBe(0)
    const onlyOnline = run({ content, endDay: 7, shelves: [], online })
    expect(packs(checkouts)).toBe(15)
    expect(onlyOnline.sales).toEqual([])
    expect(onlyOnline.memory!.pantry).toEqual([])
  })

  it('ERROR invalid-online seed=1 week=1: malformed, duplicate and unknown quotes fail before admission', () => {
    const admit = vi.fn(() => true)
    for (const offer of [onlineOffer({ qty: -1 }), onlineOffer({ qty: 0.5 }), onlineOffer({ priceVnd: Number.MAX_SAFE_INTEGER + 1 }),
      onlineOffer({ companyId: 'bad:id' }), onlineOffer({ skuId: 'unknown' })]) {
      expect(() => run({ online: { offers: [offer], admit } })).toThrow()
    }
    expect(() => run({ online: { offers: [onlineOffer(), onlineOffer()], admit } })).toThrow('Duplicate online market offer')
    expect(admit).not.toHaveBeenCalled()
  })

  it('ERROR shelf-residual seed=1 week=1: choice stock exposes only shelf residuals, not online offers', () => {
    const result = chooseDay({ day: 1, content: setup(), shelves: [shelf({ qty: 100 })], carry: {}, rng: lcg(1),
      online: { offers: [onlineOffer()], admit: () => true } })
    expect(result.stock).toEqual([shelf({ qty: 50 })])
    expect(packs(result.sales)).toBe(50)
  })

  it.each(['integer', 'float'] as const)('ERROR no-online-%s seed=1 week=1: preserves the pre-online result and RNG position', priceMath => {
    const rng = lcg(1)
    const result = logitV3.sellOutDay({ day: 1, content: scenario(100), shelves: [shelf()], carry: {}, rng, priceMath })
    expect({ result, next: rng.nextU32() }).toMatchInlineSnapshot(`
      {
        "next": 217083232,
        "result": {
          "carry": {
            "v3:["envelope",0,"factory_households","C07"]": 998800000,
            "v3:["wallet",0,"factory_households"]": 998800000,
          },
          "memory": {
            "deferredNeeds": [],
            "futureDemandDebits": [],
            "loyalty": [],
            "pantry": [],
          },
          "sales": [
            {
              "clusterId": "factory_gate",
              "outletId": "gt_factory_01",
              "qty": 100,
              "shelfValueVnd": 1200000,
              "skuId": "noodle_cup",
              "supplierCompanyId": "company_a",
            },
          ],
          "unmet": [],
        },
      }
    `)
  })
})
