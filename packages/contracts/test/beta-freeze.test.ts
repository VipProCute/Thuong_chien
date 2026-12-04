import { expect, it } from 'vitest'
import { ContentSchema } from '../src/content.ts'
import { CommandSchema, DraftSchema } from '../src/commands.ts'
import { LedgerBalancesSchema, MatchConfigSchema, MatchStateSchema } from '../src/state.ts'
import { AccountSchema, LedgerEntrySchema } from '../src/ledger.ts'
import { OwnerMatchStateSchema, PublicContentSchema } from '../src/api.ts'
import { TechFeatureSchema } from '../src/tech.ts'
import { CompanyFinanceStateSchema, FinanceContentSchema, LoanSchema } from '../src/finance.ts'
import {
  fixtureBetaContent, fixtureBetaMatchState, fixtureContentMini, fixtureContentSeasonsEvents, fixtureInventoryCase, fixtureMatchConfig,
} from '../src/fixtures.ts'
import { loadContent } from '../../content/src/index.ts'

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))
const state = fixtureBetaMatchState
const companyId = 'company_player'

it('ERROR legacy fixtures, an-phu-m1 and legacy command order parse unchanged seed=1 week=1', () => {
  for (const [schema, fixture] of [
    [ContentSchema, fixtureContentMini], [ContentSchema, fixtureContentSeasonsEvents], [ContentSchema, loadContent('an-phu-m1')],
    [MatchConfigSchema, fixtureMatchConfig], [MatchStateSchema, fixtureInventoryCase.state],
  ] as const) expect(schema.parse(clone(fixture))).toEqual(fixture)
  expect(CommandSchema.options.slice(0, 9).map(option => option.shape.type.value)).toEqual([
    'SET_PRICE', 'SET_GT_DELIVERY_LIMIT', 'PLACE_PO', 'SET_REPLENISHMENT', 'EXPAND_OUTLETS', 'HIRE', 'LAYOFF', 'SET_WAGE', 'SET_PRICE_INDEX',
  ])
})

it('ERROR Beta content and match-state fixtures parse with every optional section seed=1 week=1', () => {
  expect(ContentSchema.parse(clone(fixtureBetaContent))).toEqual(fixtureBetaContent)
  expect(MatchStateSchema.parse(clone(state))).toEqual(state)
  expect(state).toMatchObject({ round: 1, phase: 'PREPARE', scoring: { weeks: [] } })
  for (const key of ['tech', 'channels', 'risk', 'sector', 'research', 'finance', 'onlineReach'] as const) expect(fixtureBetaContent[key], key).toBeDefined()
  for (const key of ['techState', 'channelsState', 'riskState', 'sectorState', 'researchState', 'financeState'] as const) expect(state[key], key).toBeDefined()
})

it('ERROR composed content rejects unknown Beta references seed=1 week=1', () => {
  const channels = fixtureBetaContent.channels!
  for (const patch of [
    { channels: { ...channels, retailSites: [{ ...channels.retailSites[0], clusterId: 'nowhere' }] } },
    { channels: { ...channels, retailSites: [{ ...channels.retailSites[0], position: { x: 5000, y: 1 } }] } },
    { channels: { ...channels, onlineSkuEligibility: [{ ...channels.onlineSkuEligibility[0], skuId: 'ghost' }] } },
    { onlineReach: [{ ...fixtureBetaContent.onlineReach![0], cohortId: 'ghost' }] },
    { onlineReach: [...fixtureBetaContent.onlineReach!, ...fixtureBetaContent.onlineReach!] },
    { sector: { ...fixtureBetaContent.sector!, profiles: [{ ...fixtureBetaContent.sector!.profiles[0], categoryId: 'C99' }] } },
    { finance: { ...fixtureBetaContent.finance!, supplierCreditTerms: [{ supplierId: 'ghost', maxPaymentTermDays: 7 }] } },
  ]) expect(ContentSchema.safeParse({ ...fixtureBetaContent, ...patch }).success).toBe(false)
})

it('ERROR composed match state rejects foreign companies and matches seed=1 week=1', () => {
  const foreign = clone(state)
  foreign.financeState!.companies[0].companyId = 'rival'
  foreign.financeState!.companies[0].loans[0].companyId = 'rival'
  expect(MatchStateSchema.safeParse(foreign).success).toBe(false)
  expect(MatchStateSchema.safeParse({ ...state, sectorState: { ...state.sectorState!, matchId: 'other_match' } }).success).toBe(false)
  expect(MatchStateSchema.safeParse({ ...state, researchState: { ...state.researchState!, throughRound: 2, companies: [{ companyId, throughRound: 2, history: [] }] } }).success).toBe(false)
})

it('ERROR every Beta command joins the shared draft union; client economics are rejected seed=1 week=8', () => {
  const commands = [
    { type: 'BUY_OFFER', offerId: 'offer_1', equip: true }, { type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' },
    { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'rival' }, { type: 'SWITCH_SECTOR', targetCategoryId: 'C01' },
    { type: 'BORROW_LOAN', offerId: 'bank_loan', principalVnd: 50_000_000 }, { type: 'REPAY_LOAN', loanId: 'loan_1', principalVnd: 0, interestVnd: 1000 },
    { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: 0, payableLimitVnd: 10_000_000 },
    { type: 'PLACE_CREDIT_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 100, paymentTermDays: 14 },
  ]
  expect(DraftSchema.parse({ round: 8, expectedVersion: 0, idempotencyKey: 'k1', commands }).commands).toEqual(commands)
  for (const invalid of [
    { type: 'BORROW_LOAN', offerId: 'bank_loan', principalVnd: 1, rateBpsPerPeriod: 0 },
    { type: 'REPAY_LOAN', loanId: 'loan_1', principalVnd: 0, interestVnd: 0 },
    { type: 'PLACE_CREDIT_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 100, paymentTermDays: 0 },
    { type: 'SET_CREDIT_LIMITS', receivableLimitVnd: -1, payableLimitVnd: 0 },
  ]) expect(CommandSchema.safeParse(invalid).success, invalid.type).toBe(false)
})

it('ERROR public content carries Beta catalogues but never hidden online reach seed=1 week=1', () => {
  const { cohorts: _c, market: _m, events: _e, eventRules: _r, onlineReach, ...publicData } = fixtureBetaContent
  expect(PublicContentSchema.parse(clone(publicData))).toEqual(publicData)
  expect(PublicContentSchema.safeParse({ ...publicData, onlineReach }).success).toBe(false)
  expect(PublicContentSchema.safeParse({ ...publicData, channels: { ...publicData.channels, onlineReach } }).success).toBe(false)
})

it('ERROR owner state carries only own Beta DTOs; 26-week risk view parses seed=1 week=1', () => {
  const risk = state.riskState!
  const owner = {
    matchId: state.matchId, contentVersion: state.contentVersion, round: 1, phase: 'PREPARE', phaseDeadline: state.phaseDeadline, version: 0,
    company: state.companies[0], competitors: [], inventoryLots: state.inventoryLots, purchaseOrders: [], gtOrders: state.gtOrders,
    receivables: [], payables: [], ledgerBalances: state.ledgerBalances[0], weeks: 26,
    tech: { company: state.techState!.companies[0], vendors: [],
      features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) })) },
    channels: state.channelsState!.companies[0],
    risk: { ...risk.companies[0], matchWeeks: 26, asOfRound: 1, asOfDay: 0, settings: risk.settings, targets: [], estimates: [],
      outgoingCards: [], warnings: [], seasonWindows: risk.seasonWindows, traceNotices: [] },
    sector: { matchId: state.matchId, companyId, day: 0, sector: state.sectorState!.companies[0], quotes: [] },
    research: { matchId: state.matchId, companyId, throughRound: 0, windowWeeks: 0, history: [] },
    finance: state.financeState!.companies[0],
  }
  expect(OwnerMatchStateSchema.parse(clone(owner))).toEqual(owner)
  for (const patch of [
    { finance: { ...owner.finance, companyId: 'rival', loans: [] } },
    { sector: { ...owner.sector, matchId: 'other_match' } },
    { weeks: 52 },
    { channels: { ...owner.channels, onlineOrders: [], hiddenPool: [] } },
  ]) expect(OwnerMatchStateSchema.safeParse({ ...owner, ...patch }).success).toBe(false)
})

it('ERROR interest account: legacy balances unchanged, zero dropped, entries balanced seed=1 week=1', () => {
  const legacy = fixtureInventoryCase.state.ledgerBalances[0]
  expect(AccountSchema.options).toContain('interest')
  expect(LedgerBalancesSchema.parse(legacy)).toEqual(legacy)
  expect(LedgerBalancesSchema.parse({ ...legacy, balances: { ...legacy.balances, interest: 0 } })).toEqual(legacy)
  expect(LedgerBalancesSchema.parse({ ...legacy, balances: { ...legacy.balances, interest: 5 } }).balances.interest).toBe(5)
  expect(LedgerBalancesSchema.safeParse({ ...legacy, balances: { ...legacy.balances, cash: undefined } }).success).toBe(false)
  const entry = { txId: 'tx_interest', companyId, week: 4, day: 7, cause: 'erp.loan_interest',
    lines: [{ account: 'interest', debit: 1000, credit: 0 }, { account: 'payable', debit: 0, credit: 1000 }] }
  expect(LedgerEntrySchema.parse(entry)).toEqual(entry)
})

it('ERROR loan, finance content and company finance invariants seed=1 week=4', () => {
  const finance = state.financeState!.companies[0]
  const loan = finance.loans[0]
  for (const patch of [{ outstandingPrincipalVnd: loan.principalVnd + 1 }, { dueDay: 0 }, { interestRemainder: 10_000 * loan.periodDays }]) {
    expect(LoanSchema.safeParse({ ...loan, ...patch }).success).toBe(false)
  }
  expect(CompanyFinanceStateSchema.safeParse({ ...finance, loans: [loan, loan] }).success).toBe(false)
  const offers = fixtureBetaContent.finance!.loanOffers
  expect(FinanceContentSchema.safeParse({ ...fixtureBetaContent.finance, loanOffers: [...offers, ...offers] }).success).toBe(false)
})
