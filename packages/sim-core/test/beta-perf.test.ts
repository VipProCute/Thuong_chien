import { expect, it } from 'vitest'
import { loadContent } from '@tc/content'
import { CompanyProfileSchema, fixtureContentMini, fixtureInventoryCase, type WeeklyReport } from '@tc/contracts'
import { BETA_PRESET, matchConfig, playerCommands } from '../../test-harness/src/match.ts'
import { experimentContent } from '../../test-harness/src/experiments/beta-common.ts'
import { createInitialState, resolveWeek, roundCommands, setupPicks, startMatch } from '../src/index.ts'
import { createDmsCreditBook, getDmsCreditHeadroom, prepareDmsPrices, prepareDmsRoundContent, resolveDmsPrice } from '../src/tech/dms.ts'
import { preparePantryStockpiling, stockpilePantry } from '../src/market/models/pantry.ts'
import { scenario } from './market/fixtures.ts'

it('ERROR beta-perf seed=1 week=1..2: eight companies stay within the threefold regression budget', () => {
  const content = experimentContent({ ...loadContent('an-phu-beta'), riskSetup: undefined })
  const config = matchConfig(1, content, BETA_PRESET.model, BETA_PRESET.npc, 'off', 'neutral', 'integer', 'v2', 52)
  let state = createInitialState(config, content, [{ id: 'player', name: 'Player', profile: 'PLAYER' },
    ...CompanyProfileSchema.options.filter(profile => profile !== 'PLAYER').map(profile => ({ id: profile.toLowerCase(), name: profile, profile }))])
  state = startMatch(state, setupPicks(state, config, content, { regionId: 'industrial', categoryId: 'C01' }), content, 30_000)
  const timings: number[] = [], hashes: string[] = []
  let previous: WeeklyReport | undefined
  for (let week = 1; week <= 2; week++) {
    state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: week * 30_000 }
    const start = performance.now()
    const commands = roundCommands(state, config, content, playerCommands(state, content, previous))
    const result = resolveWeek(state, commands, config, content)
    timings.push(performance.now() - start)
    hashes.push(result.stateHash)
    state = result.state
    previous = result.report
  }
  console.log(`Beta eight-company weeks: ${timings.map(ms => `${Math.round(ms)} ms`).join(', ')}`)
  // utility-v3 (T365): ~7.7 s alone on this PC, 13.4 s on Kaggle inside the full suite; 24 s catches a 3x regression.
  expect(timings.reduce((sum, ms) => sum + ms, 0), 'ERROR beta-perf seed=1 week=1..2').toBeLessThan(24_000)
  expect(hashes[0], 'ERROR beta-perf-hash seed=1 week=1').toBe('a6c02294')
  expect(hashes[1], 'ERROR beta-perf-hash seed=1 week=2').toBe('7ecbde2e')
}, 60_000)

it('ERROR beta-pantry-batch seed=1 week=1: sequential purchases match standalone snapshots and conserve future debits', () => {
  const content = scenario(10)
  content.skus[0].expiryDays = 365
  content.skus.push({ ...structuredClone(content.skus[0]), id: 'alternative' })
  content.market = { categories: [{ categoryId: content.categories[0].id, noBuyWeightBps: 0, supplierBetaBps: 10_000,
    pantry: { maxWeeks: 2, capacityUnitsPerHousehold: 1000, weeklyDecayBps: 0 } }], localSupply: [] }
  const memory = { pantry: [], futureDemandDebits: [], deferredNeeds: [], loyalty: [] }
  const reserve = preparePantryStockpiling(content, memory)
  let expected = stockpilePantry({ content, memory, day: 1, endDay: 14, cohortId: content.cohorts[0].id,
    skuId: content.skus[0].id, maxQty: 0, expiryDay: 366, futureNeeds: [] }).memory
  for (const skuId of [content.skus[0].id, 'alternative', content.skus[0].id]) {
    const request = { day: 1, endDay: 14, cohortId: content.cohorts[0].id, skuId, maxQty: 7, expiryDay: 366,
      futureNeeds: [{ cohortId: content.cohorts[0].id, categoryId: content.categories[0].id, day: 2, units: 10 }] }
    const standalone = stockpilePantry({ content, memory: expected, ...request })
    expect(reserve(request)).toEqual(standalone)
    expected = standalone.memory
  }
  expect(expected.futureDemandDebits[0].units).toBe(10)
  expect(memory.pantry).toEqual([])
  expect(() => reserve({ day: 1, endDay: 14, cohortId: content.cohorts[0].id, skuId: content.skus[0].id,
    maxQty: -1, expiryDay: 366, futureNeeds: [] })).toThrow()
})

it('ERROR beta-credit-index seed=1 week=1: sequential reservations match standalone DMS checks without mutating inputs', () => {
  const content = prepareDmsRoundContent(fixtureContentMini)
  const company = structuredClone(fixtureInventoryCase.state.companies[0])
  const rival = { ...structuredClone(company), id: 'rival' }
  const context = { company, content, day: 1, activeDmsStars: 2 as const,
    dms: { companyId: company.id, salesAssignments: [], discounts: [], expansions: [],
      creditPolicies: [{ outletId: company.partnerOutletIds[0], creditLimitVnd: 600_000 }] } }
  const receivables = [{ id: 'ar', companyId: rival.id, outletId: company.partnerOutletIds[0],
    invoiceId: 'invoice', amountVnd: 100_000, outstandingVnd: 80_000, dueDay: 3 }]
  const reservedCredits = [{ id: 'gt', companyId: rival.id, outletId: company.partnerOutletIds[0], amountVnd: 70_000 }]
  const original = structuredClone({ context, receivables, reservedCredits })
  const creditLimits = { receivableLimitVnd: 900_000, payableLimitVnd: 0 }
  const book = createDmsCreditBook({ contexts: [context, { ...context, company: rival, dms: { ...context.dms, companyId: rival.id } }]
    .map(row => ({ ...row, creditLimits })), receivables, reservedCredits })
  for (const [index, outletId] of [company.partnerOutletIds[0], company.partnerOutletIds[1], company.partnerOutletIds[0]].entries()) {
    for (const owner of [context, { ...context, company: rival, dms: { ...context.dms, companyId: rival.id } }]) {
      expect(book.headroom(owner.company.id, outletId)).toBe(getDmsCreditHeadroom({ ...owner, outletId, creditLimits, receivables, reservedCredits }))
    }
    const reservation = { id: `new_${index}`, companyId: company.id, outletId, amountVnd: 200_000 }
    book.reserve(reservation)
    reservedCredits.push(reservation)
  }
  expect(context).toEqual(original.context)
  expect(receivables).toEqual(original.receivables)
  expect(() => book.reserve(original.reservedCredits[0])).toThrow('Duplicate DMS credit exposure')
  expect(() => book.headroom(company.id, 'unknown')).toThrow('known partner outlet')
  expect(() => createDmsCreditBook({ contexts: [{ ...context, creditLimits }],
    receivables: [{ ...receivables[0], outstandingVnd: -1 }], reservedCredits: [] })).toThrow()
})

it('ERROR beta-price-batch seed=1 week=2: batch quotes retain validation, owner/outlet pricing and snapshot isolation', () => {
  const content = prepareDmsRoundContent(fixtureContentMini)
  const company = structuredClone(fixtureInventoryCase.state.companies[0])
  const skuId = content.skus[0].id
  company.policies.prices = [{ skuId, priceVnd: 15_000 }]
  const context = { company, content, day: 8, activeDmsStars: 3 as const,
    dms: { companyId: company.id, salesAssignments: [], expansions: [],
      discounts: [{ outletId: company.partnerOutletIds[0], skuId, discountBps: 1000 }] },
    previousPublicReport: { week: 1, prices: [] } }
  const quote = prepareDmsPrices(context)
  for (const outletId of company.partnerOutletIds) {
    expect(quote(skuId, outletId)).toEqual(resolveDmsPrice({ ...context, skuId, outletId, signedOrder: null }))
  }
  company.policies.prices[0].priceVnd = 20_000
  expect(quote(skuId, company.partnerOutletIds[0]).unitPriceVnd).toBe(13_500)
  expect(() => quote(skuId, 'unknown')).toThrow('known SKU and partner outlet')
  expect(() => prepareDmsPrices({ ...context, previousPublicReport: { week: 2, prices: [] } })).toThrow('previous week')
  expect(() => prepareDmsPrices({ ...context, company: { ...company, cash: -1 } })).toThrow()
})
