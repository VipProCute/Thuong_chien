import { expect, it, onTestFailed } from 'vitest'
import { TechOwnedProductSchema, TechVendorStackDtoSchema, fixtureMatchConfig, type MatchState } from '@tc/contracts'
import { anPhuBeta as content } from '../../content/src/an-phu-beta.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { techEffects, type TechContext } from '../src/tech/lifecycle.ts'

const seed = 334, week = 40
function opening(ids: string[]) {
  onTestFailed(({ task }) => console.error(`ERROR ${task.name} seed=${seed} week=${week}`))
  const config = { ...fixtureMatchConfig, seed, weeks: 52 as const, contentVersion: content.contentVersion, stateRules: 'v2' as const }
  const state = startMatch(createInitialState(config, content, [{ id: 'a', name: 'A', profile: 'PLAYER' }]),
    [{ companyId: 'a', regionId: 'industrial', categoryId: 'C07' }], content, 30000)
  state.round = week
  const company = state.techState!.companies[0]!
  company.capacityLevel = 6; company.capacityUpgradeWeek = 36
  company.shop = { ...company.shop, week, offers: [1, 2, 3, 4, 5].map(slot => ({ offerId: `e${slot}`, slot,
    generatedWeek: week, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) }
  company.products = ids.map(productId => {
    const product = content.tech!.products.find(row => row.id === productId)!
    const stars = product.familyId === 'dms' ? 2 : 1
    const price = content.tech!.families.find(row => row.id === product.familyId)!.basePriceVnd
    return TechOwnedProductSchema.parse({ productId, familyId: product.familyId, vendorId: product.vendorId, stars,
      purchasePaymentsVnd: stars === 2 ? [price, price * 2] : [price], equipped: true,
      lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] })
  })
  company.everOwnedActiveFamilies = company.products.flatMap(row => row.familyId === 'dms' || row.familyId === 'erp' || row.familyId === 'hrms' ? [row.familyId] : [])
  return state
}
function resolve(state: MatchState, runtime = true) {
  const ctx: TechContext = { seed, content: content.tech!, durationWeeks: 52,
    business: { company: state.companies[0]!, content } }
  return techEffects(ctx, state.techState!.companies[0]!, runtime ? { ...state, content } : undefined).vendors
}
const effect = (state: MatchState, metric: string) => resolve(state).flatMap(row => row.effects).find(row => row.metric === metric)!

it('V03 ERROR owner projection retains FPT without Forecast as not applying seed=334 week=40', () => {
  const state = opening(['fpt_dms', 'fpt_erp'])
  const before = JSON.stringify(state)
  expect(resolve(state, false).find(row => row.vendorId === 'fpt')).toMatchObject({ activeThreshold: null, effects: [] })
  expect(effect(state, 'forecast_error')).toMatchObject({ applies: false, reason: 'FORECAST_INACTIVE' })
  expect(JSON.stringify(state)).toBe(before)
  expect(resolve(JSON.parse(before))).toEqual(resolve(state))
})

it('V03 ERROR MISA cash-only and foreign receivables do not apply; owner credit does seed=334 week=40', () => {
  const state = opening(['misa_dms', 'misa_erp', 'misa_hrms'])
  const invoice = { id: 'ar', companyId: 'a', outletId: state.companies[0]!.partnerOutletIds[0]!, invoiceId: 'invoice',
    amountVnd: 100, outstandingVnd: 0, dueDay: 280 }
  state.receivables = [invoice, { ...invoice, id: 'foreign', companyId: 'other', outstandingVnd: 100 }]
  expect(effect(state, 'receivable_collection_time')).toMatchObject({ applies: false, reason: 'NO_ELIGIBLE_RECEIVABLES' })
  state.receivables[0]!.outstandingVnd = 100
  expect(effect(state, 'receivable_collection_time')).toMatchObject({ applies: true })
  expect(effect(state, 'receivable_collection_time')).not.toHaveProperty('reason')
})

it('V03 ERROR VNG marketing applies only during an entitled in-sector paid campaign seed=334 week=40', () => {
  const state = opening(['vng_dms', 'vng_crm', 'vng_dwh'])
  expect(effect(state, 'marketing_efficiency')).toMatchObject({ applies: false, reason: 'NO_MARKETING' })
  state.dmsState = { companies: [{ companyId: 'a', salesAssignments: [], discounts: [], expansions: [], campaigns: [{
    id: 'campaign', txId: 'campaign_tx', kind: 'MARKETING', regionId: 'industrial',
    skuId: content.skus.find(row => row.categoryId === 'C07')!.id, segment: null,
    costVnd: 100, durationDays: 7, dailyProspects: 100, committedDay: 274, endDay: 281,
  }] }] }
  expect(effect(state, 'marketing_efficiency')).toMatchObject({ applies: true })
  const before = resolve(state, false)
  state.dmsState.companies[0]!.campaigns![0]!.endDay = 274
  state.dmsState.companies[0]!.campaigns![0]!.committedDay = 267
  expect(effect(state, 'marketing_efficiency')).toMatchObject({ applies: false, reason: 'NO_MARKETING' })
  expect(resolve(state, false)).toEqual(before)
})

it('V03 ERROR additive runtime fields validate without changing legacy effects seed=334 week=40', () => {
  const state = opening(['fpt_dms', 'fpt_erp'])
  const stack = resolve(state).find(row => row.vendorId === 'fpt')!
  expect(TechVendorStackDtoSchema.parse(stack)).toEqual(stack)
  const legacy = { ...stack, effects: stack.effects.map(({ applies, reason, ...row }) => row) }
  expect(TechVendorStackDtoSchema.parse(legacy)).toEqual(legacy)
  for (const patch of [{ applies: false }, { applies: true, reason: 'FORECAST_INACTIVE' }, { applies: false, reason: 'unknown' },
    { applies: 'false', reason: 'FORECAST_INACTIVE' }, { reason: 'FORECAST_INACTIVE' }]) {
    expect(TechVendorStackDtoSchema.safeParse({ ...legacy, effects: [{ ...legacy.effects[0], ...patch }] }).success).toBe(false)
  }
})
