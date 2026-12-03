import { expect, it } from 'vitest'
import { z } from 'zod'
import {
  CompanyResearchStateSchema, CompanySectorStateSchema, ResearchContentSchema, ResearchHistoryRowSchema,
  ResearchMatchStateSchema, ResearchOwnerViewSchema, ResearchSectorSalesSchema, SectorCommandSchemas,
  SectorContentSchema, SectorMatchStateSchema, SectorOwnerViewSchema, SectorProfileSchema,
  SectorRecognitionSchema, SectorSwitchProjectSchema, SectorSwitchQuoteSchema, SectorSwitchRuleSchema,
  SwitchSectorCommandSchema,
  type CompanySectorState, type ResearchHistoryRow, type SectorContent, type SectorSwitchQuote,
} from '../src/sector.ts'
import { InventoryLotSchema, PayableSchema, PurchaseOrderSchema, ReceivableSchema, WorkforceGroupSchema } from '../src/state.ts'

const profile = { categoryId: 'C01', storageGroupId: 'ambient', outletNetworkId: 'gt', primaryBuyerGroupId: 'households' }
const nearRule = { kind: 'NEAR', feeVnd: 12_000_000, preparationDays: 7, recognitionTransferCapBps: 5000 } as const
const farRule = { kind: 'FAR', feeVnd: 24_000_000, preparationDays: 14, recognitionTransferCapBps: 1500 } as const
const content: SectorContent = { profiles: [profile], rules: [nearRule, farRule], cooldownDays: 14 }
const researchContent = { historyWeeksByStar: [4, 12, 52], forecastMinHistoryWeeks: 4 }
const recognition = { categoryId: 'C01', recognitionBps: 8000, lastActiveDay: 21, evaluatedDay: 21 }
const project = {
  id: 'pivot_1', fromCategoryId: 'C01', toCategoryId: 'C02', kind: 'NEAR',
  committedDay: 21, readyDay: 28, chargedFeeVnd: 12_000_000, initialRecognitionBps: 4000,
} as const
const company: CompanySectorState = {
  companyId: 'player', currentCategoryId: 'C01', activeProject: project, lastCompletedDay: 7,
  recognition: [recognition],
}
const match = { matchId: 'match_1', day: 21, companies: [company] }
const quote: SectorSwitchQuote = {
  fromCategoryId: 'C01', toCategoryId: 'C02', kind: 'NEAR', switchFeeVnd: 12_000_000,
  refitVnd: 0, storageVnd: 0, openingStockVnd: 10_000_000, twoWeekOperatingVnd: 2_000_000,
  twoWeekCashRequiredVnd: 24_000_000, readyDay: 28, blockers: ['PROJECT_IN_PROGRESS'],
}
const owner = { matchId: 'match_1', companyId: 'player', day: 21, sector: company, quotes: [quote] }
const sectorSales = { categoryId: 'C01', packsSold: 10, revenueVnd: 100_000, contributionVnd: -2000 }
const row: ResearchHistoryRow = {
  companyId: 'player', round: 1, sectors: [sectorSales], cashVnd: 500_000_000,
  inventoryCostVnd: 50_000, receivablesVnd: 100_000, payablesVnd: 40_000, wagesVnd: 10_000, profitVnd: -12_000,
}
const history = (weeks: number) => Array.from({ length: weeks }, (_, i) => ({ ...row, round: i + 1 }))
const researchState = { companyId: 'player', throughRound: 52, history: history(52) }
const researchMatch = { matchId: 'match_1', throughRound: 52, companies: [researchState] }
const researchOwner = { matchId: 'match_1', ...researchState, windowWeeks: 52 }
const command = { type: 'SWITCH_SECTOR', targetCategoryId: 'C02' }

const fixtures: [string, z.ZodType, unknown][] = [
  ['profile', SectorProfileSchema, profile], ['rule', SectorSwitchRuleSchema, nearRule],
  ['content', SectorContentSchema, content], ['research content', ResearchContentSchema, researchContent],
  ['recognition', SectorRecognitionSchema, recognition], ['project', SectorSwitchProjectSchema, project],
  ['company', CompanySectorStateSchema, company], ['match', SectorMatchStateSchema, match],
  ['command', SwitchSectorCommandSchema, command], ['quote', SectorSwitchQuoteSchema, quote],
  ['owner', SectorOwnerViewSchema, owner], ['sector sales', ResearchSectorSalesSchema, sectorSales],
  ['history row', ResearchHistoryRowSchema, row], ['company research', CompanyResearchStateSchema, researchState],
  ['match research', ResearchMatchStateSchema, researchMatch], ['owner research', ResearchOwnerViewSchema, researchOwner],
]
for (const [name, schema, fixture] of fixtures) {
  it(`ERROR ${name} round-trips and rejects unknown fields seed=1 week=52`, () => {
    expect(schema.parse(JSON.parse(JSON.stringify(fixture)))).toEqual(fixture)
    expect(schema.safeParse({ ...fixture as object, hiddenPool: [] }).success).toBe(false)
  })
}

it('ERROR sector content bounds groups, categories and near/far rules seed=1 week=1', () => {
  expect(SectorSwitchRuleSchema.parse(farRule)).toEqual(farRule)
  expect(SectorContentSchema.parse({ ...content, profiles: Array.from({ length: 20 }, (_, i) => ({ ...profile, categoryId: `C${i}` })) }).profiles).toHaveLength(20)
  for (const patch of [
    { profiles: [] }, { profiles: [profile, profile] },
    { profiles: Array.from({ length: 21 }, (_, i) => ({ ...profile, categoryId: `C${i}` })) },
    { rules: [] }, { rules: [nearRule, nearRule] }, { rules: [nearRule, farRule, farRule] }, { cooldownDays: 13 },
  ]) expect(SectorContentSchema.safeParse({ ...content, ...patch }).success).toBe(false)
  for (const patch of [{ storageGroupId: '' }, { outletNetworkId: 'x'.repeat(81) }, { primaryBuyerGroupId: '../bad' }]) {
    expect(SectorProfileSchema.safeParse({ ...profile, ...patch }).success).toBe(false)
  }
  for (const patch of [
    { preparationDays: 14 }, { preparationDays: 7.5 }, { recognitionTransferCapBps: 1500 },
    { feeVnd: -1 }, { feeVnd: 0.5 }, { feeVnd: Number.MAX_SAFE_INTEGER + 1 },
  ]) expect(SectorSwitchRuleSchema.safeParse({ ...nearRule, ...patch }).success).toBe(false)
  for (const patch of [{ preparationDays: 7 }, { recognitionTransferCapBps: 5000 }]) {
    expect(SectorSwitchRuleSchema.safeParse({ ...farRule, ...patch }).success).toBe(false)
  }
})

it('ERROR research content preserves star windows and four-week prerequisite seed=1 week=1', () => {
  for (const patch of [
    { historyWeeksByStar: [4, 12, 26] }, { historyWeeksByStar: [12, 4, 52] },
    { historyWeeksByStar: [4, 12, 52, 52] }, { forecastMinHistoryWeeks: 3 },
  ]) expect(ResearchContentSchema.safeParse({ ...researchContent, ...patch }).success).toBe(false)
})

it('ERROR switch command is strict and composes as a literal-type object seed=1 week=4', () => {
  expect(z.discriminatedUnion('type', SectorCommandSchemas).parse(command)).toEqual(command)
  for (const invalid of [
    { ...command, targetCategoryId: '' }, { ...command, targetCategoryId: 'x'.repeat(81) },
    { ...command, targetCategoryId: '../C02' }, { type: 'SWITCH_SECTOR' },
    { ...command, feeVnd: 0 }, { ...command, readyDay: 0 }, { ...command, companyId: 'rival' },
    { ...command, type: 'CANCEL_SWITCH' },
  ]) expect(SwitchSectorCommandSchema.safeParse(invalid).success).toBe(false)
})

it('ERROR project timing allows delayed supply but not a second project or skipped cooldown seed=1 week=4', () => {
  expect(SectorSwitchProjectSchema.parse({ ...project, kind: 'FAR', readyDay: 35 })).toMatchObject({ readyDay: 35 })
  expect(SectorMatchStateSchema.parse({ ...match, day: 100 }).companies[0].activeProject).toEqual(project)
  for (const patch of [
    { toCategoryId: 'C01' }, { readyDay: 27 }, { readyDay: 29 }, { committedDay: -1 }, { readyDay: 10_001 },
    { chargedFeeVnd: 1.5 }, { initialRecognitionBps: 10_001 }, { initialRecognitionBps: -1 },
  ]) expect(SectorSwitchProjectSchema.safeParse({ ...project, ...patch }).success).toBe(false)
  for (const patch of [
    { activeProject: [project, project] }, { currentCategoryId: 'C02' }, { lastCompletedDay: 8 },
    { recognition: [] }, { recognition: [recognition, recognition] },
  ]) expect(CompanySectorStateSchema.safeParse({ ...company, ...patch }).success).toBe(false)
  expect(CompanySectorStateSchema.parse({ ...company, activeProject: null, lastCompletedDay: 28, currentCategoryId: 'C02',
    recognition: [recognition, { ...recognition, categoryId: 'C02', recognitionBps: 4000, lastActiveDay: 28, evaluatedDay: 28 }],
  }).recognition).toHaveLength(2)
})

it('ERROR returning sectors retain independent recognition rather than adding transfer bonuses seed=1 week=7', () => {
  const returning = {
    ...company, currentCategoryId: 'C02', lastCompletedDay: 28,
    activeProject: { ...project, id: 'pivot_return', fromCategoryId: 'C02', toCategoryId: 'C01',
      committedDay: 42, readyDay: 49, initialRecognitionBps: 7000 },
    recognition: [
      { ...recognition, recognitionBps: 7000, evaluatedDay: 42 },
      { ...recognition, categoryId: 'C02', recognitionBps: 4000, lastActiveDay: 42, evaluatedDay: 42 },
    ],
  }
  expect(SectorMatchStateSchema.parse({ ...match, day: 42, companies: [returning] }).companies[0]).toEqual(returning)
  expect(CompanySectorStateSchema.safeParse({ ...returning, activeProject: {
    ...returning.activeProject, committedDay: 41, readyDay: 48,
  } }).success).toBe(false)
})

it('ERROR match state rejects duplicate, excessive and future company records seed=1 week=4', () => {
  for (const invalid of [
    { ...match, companies: [] }, { ...match, companies: [company, company] },
    { ...match, companies: Array.from({ length: 9 }, (_, i) => ({ ...company, companyId: `company_${i}` })) },
    { ...match, day: 20 }, { ...match, day: 21.5 },
    { ...match, companies: [{ ...company, activeProject: null, lastCompletedDay: 22 }] },
    { ...match, companies: [{ ...company, recognition: [{ ...recognition, evaluatedDay: 22 }] }] },
  ]) expect(SectorMatchStateSchema.safeParse(invalid).success).toBe(false)
  expect(SectorRecognitionSchema.safeParse({ ...recognition, evaluatedDay: 20 }).success).toBe(false)
  expect(CompanySectorStateSchema.safeParse({ ...company, recognition: Array.from({ length: 21 }, (_, i) => ({ ...recognition, categoryId: `C${i}` })) }).success).toBe(false)
})

it('ERROR quote rejects forged totals, overflow and contradictory owner context seed=1 week=4', () => {
  expect(SectorSwitchQuoteSchema.parse({ ...quote, switchFeeVnd: Number.MAX_SAFE_INTEGER, openingStockVnd: 0,
    twoWeekOperatingVnd: 0, twoWeekCashRequiredVnd: Number.MAX_SAFE_INTEGER }).twoWeekCashRequiredVnd).toBe(Number.MAX_SAFE_INTEGER)
  for (const patch of [
    { twoWeekCashRequiredVnd: 1 }, { switchFeeVnd: Number.MAX_SAFE_INTEGER },
    { refitVnd: -1 }, { storageVnd: 0.1 }, { openingStockVnd: Infinity },
    { toCategoryId: 'C01' }, { blockers: ['COOLDOWN', 'COOLDOWN'] }, { blockers: ['NO_DWH'] },
  ]) expect(SectorSwitchQuoteSchema.safeParse({ ...quote, ...patch }).success).toBe(false)
  for (const patch of [
    { sector: { ...company, companyId: 'rival' } }, { day: 20 }, { quotes: [quote, quote] },
    { quotes: [{ ...quote, fromCategoryId: 'C07' }] }, { quotes: [{ ...quote, readyDay: 29 }] },
    { quotes: [{ ...quote, blockers: [] }] },
    { sector: { ...company, activeProject: null, lastCompletedDay: 8 }, quotes: [{ ...quote, blockers: [] }] },
    { quotes: Array.from({ length: 20 }, (_, i) => ({ ...quote, toCategoryId: `target_${i}` })) },
  ]) expect(SectorOwnerViewSchema.safeParse({ ...owner, ...patch }).success).toBe(false)
})

it('ERROR transition history retains old and new sector sales without erasing obligations seed=1 week=5', () => {
  const mixed = { ...row, round: 5, sectors: [sectorSales, { ...sectorSales, categoryId: 'C02', packsSold: 3 }] }
  expect(ResearchHistoryRowSchema.parse(mixed).sectors.map(sector => sector.categoryId)).toEqual(['C01', 'C02'])
  const oldLot = { id: 'lot_old', skuId: 'C01-01', owner: { kind: 'COMPANY', companyId: 'player' },
    location: { kind: 'WAREHOUSE', companyId: 'player', regionId: 'industrial' }, supplierCompanyId: null,
    qty: 10, unitCostVnd: 6000, costRemainderVnd: 0, receivedDay: 20, expiryDay: 60 }
  const oldPo = { id: 'po_old', companyId: 'player', supplierId: 'supplier_1', skuId: 'C01-01', qty: 10,
    unitCostVnd: 6000, placedDay: 20, etaDay: 30, payableId: 'debt_old' }
  const debt = { id: 'debt_old', companyId: 'player', supplierId: 'supplier_1', purchaseOrderId: 'po_old',
    amountVnd: 60_000, outstandingVnd: 60_000, dueDay: 40 }
  const receivable = { id: 'ar_old', companyId: 'player', outletId: 'gt_1', invoiceId: 'invoice_1',
    amountVnd: 100_000, outstandingVnd: 50_000, dueDay: 35 }
  expect(InventoryLotSchema.parse(oldLot)).toEqual(oldLot)
  expect(PurchaseOrderSchema.parse(oldPo)).toEqual(oldPo)
  expect(PurchaseOrderSchema.parse({ ...oldPo, id: 'po_new', skuId: 'C02-01', placedDay: 22, payableId: null }).etaDay).toBe(30)
  expect(PayableSchema.parse(debt)).toEqual(debt)
  expect(ReceivableSchema.parse(receivable)).toEqual(receivable)
  expect(WorkforceGroupSchema.parse({ role: 'sales', headcount: 2, weeklyWageVnd: 1_000_000, effectiveDay: 0 }).headcount).toBe(2)
})

it('ERROR research rows reject fractional, unsafe and overflowing packs or money seed=1 week=1', () => {
  for (const field of ['packsSold', 'revenueVnd'] as const) {
    for (const value of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, NaN, Infinity]) {
      expect(ResearchSectorSalesSchema.safeParse({ ...sectorSales, [field]: value }).success).toBe(false)
    }
  }
  for (const field of ['cashVnd', 'inventoryCostVnd', 'receivablesVnd', 'payablesVnd', 'wagesVnd'] as const) {
    for (const value of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(ResearchHistoryRowSchema.safeParse({ ...row, [field]: value }).success).toBe(false)
    }
  }
  for (const contributionVnd of [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]) {
    expect(ResearchSectorSalesSchema.parse({ ...sectorSales, contributionVnd }).contributionVnd).toBe(contributionVnd)
  }
  for (const profitVnd of [0.5, Number.MIN_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER + 1]) {
    expect(ResearchHistoryRowSchema.safeParse({ ...row, profitVnd }).success).toBe(false)
  }
  for (const field of ['packsSold', 'revenueVnd', 'contributionVnd'] as const) {
    expect(ResearchHistoryRowSchema.safeParse({ ...row, sectors: [
      { ...sectorSales, [field]: Number.MAX_SAFE_INTEGER }, { ...sectorSales, categoryId: 'C02', [field]: 1 },
    ] }).success).toBe(false)
  }
  expect(ResearchHistoryRowSchema.safeParse({ ...row, sectors: [
    { ...sectorSales, contributionVnd: Number.MIN_SAFE_INTEGER }, { ...sectorSales, categoryId: 'C02', contributionVnd: -1 },
  ] }).success).toBe(false)
  expect(ResearchHistoryRowSchema.safeParse({ ...row, sectors: [sectorSales, sectorSales] }).success).toBe(false)
  expect(ResearchHistoryRowSchema.safeParse({ ...row, sectors: Array.from({ length: 21 }, (_, i) => ({ ...sectorSales, categoryId: `C${i}` })) }).success).toBe(false)
})

it('ERROR research state bounds round 52 and rejects future, foreign, unordered or duplicate rows seed=1 week=52', () => {
  expect(CompanyResearchStateSchema.parse({ companyId: 'player', throughRound: 0, history: [] }).history).toEqual([])
  for (const patch of [
    { throughRound: 53 }, { throughRound: -1 }, { throughRound: 1.5 },
    { throughRound: 0, history: [row] }, { history: [{ ...row, round: 53 }] },
    { history: [{ ...row, round: 0 }] }, { history: [{ ...row, companyId: 'rival' }] },
    { history: [row, row] }, { history: [{ ...row, round: 2 }, row] }, { history: [...history(52), row] },
  ]) expect(CompanyResearchStateSchema.safeParse({ ...researchState, ...patch }).success).toBe(false)
  for (const patch of [
    { companies: [] }, { companies: [researchState, researchState] },
    { companies: [{ ...researchState, throughRound: 51, history: [] }] },
    { companies: Array.from({ length: 9 }, (_, i) => ({ ...researchState, companyId: `company_${i}`, history: [] })) },
  ]) expect(ResearchMatchStateSchema.safeParse({ ...researchMatch, ...patch }).success).toBe(false)
})

it('ERROR free research snapshot is optional, owned and latest seed=1 week=52', () => {
  expect(CompanyResearchStateSchema.parse(researchState)).toEqual(researchState)
  const latestFreeRow = { ...row, round: 52 }
  expect(CompanyResearchStateSchema.parse({ ...researchState, latestFreeRow }).latestFreeRow).toEqual(latestFreeRow)
  for (const invalid of [
    { ...latestFreeRow, companyId: 'rival' }, { ...row, round: 51 }, { ...row, round: 53 },
    { ...latestFreeRow, cashVnd: -1 }, { ...latestFreeRow, hiddenDemand: 1 }, null, [latestFreeRow],
  ]) {
    expect(CompanyResearchStateSchema.safeParse({ ...researchState, latestFreeRow: invalid }).success).toBe(false)
  }
  expect(CompanyResearchStateSchema.safeParse({ companyId: 'player', throughRound: 0, history: [], latestFreeRow: row }).success).toBe(false)
  expect(ResearchOwnerViewSchema.parse({ ...researchOwner, windowWeeks: 1, history: [latestFreeRow] }).history).toEqual([latestFreeRow])
  expect(ResearchOwnerViewSchema.safeParse({ ...researchOwner, windowWeeks: 1, history: [row] }).success).toBe(false)
})

for (const windowWeeks of [4, 12, 52]) {
  it(`ERROR DWH ${windowWeeks}-week view is owner-only and age-bounded seed=1 week=52`, () => {
    const visible = { ...researchOwner, windowWeeks, history: history(52).slice(-windowWeeks) }
    expect(ResearchOwnerViewSchema.parse(visible).history).toHaveLength(windowWeeks)
    expect(ResearchOwnerViewSchema.safeParse({ ...visible, history: [...visible.history, row] }).success).toBe(false)
    expect(ResearchOwnerViewSchema.safeParse({ ...visible, history: [{ ...row, companyId: 'rival', round: 52 }] }).success).toBe(false)
    expect(ResearchOwnerViewSchema.safeParse({ ...visible, history: [{ ...row, round: 53 }] }).success).toBe(false)
    if (windowWeeks < 52) expect(ResearchOwnerViewSchema.safeParse({ ...visible, history: [row] }).success).toBe(false)
  })
}

it('ERROR short matches and unequipped DWH return only existing visible history seed=1 week=12', () => {
  expect(ResearchOwnerViewSchema.parse({ ...researchOwner, throughRound: 12, history: history(12) }).history).toHaveLength(12)
  expect(ResearchOwnerViewSchema.parse({ ...researchOwner, windowWeeks: 0, history: [] }).history).toEqual([])
  expect(ResearchOwnerViewSchema.safeParse({ ...researchOwner, windowWeeks: 0, history: [row] }).success).toBe(false)
  expect(ResearchOwnerViewSchema.safeParse({ ...researchOwner, windowWeeks: 26 }).success).toBe(false)
  expect(CompanyResearchStateSchema.parse(researchState).history).toHaveLength(52)
  expect(ResearchOwnerViewSchema.parse({ ...researchOwner, throughRound: 0, history: [] }).history).toEqual([])
})

it('ERROR owner DTOs reject hidden or nested foreign information seed=1 week=52', () => {
  for (const [key, value] of Object.entries({ seed: 1, hiddenPool: [], companies: [researchState], futureDemand: 10, marketCarry: {}, companyHistory: {} })) {
    expect(ResearchOwnerViewSchema.safeParse({ ...researchOwner, [key]: value }).success).toBe(false)
    expect(SectorOwnerViewSchema.safeParse({ ...owner, [key]: value }).success).toBe(false)
  }
  expect(ResearchOwnerViewSchema.safeParse({ ...researchOwner, history: [{ ...row, seed: 1 }] }).success).toBe(false)
  expect(ResearchOwnerViewSchema.safeParse({ ...researchOwner, history: [{ ...row, sectors: [{ ...sectorSales, rivalCash: 10 }] }] }).success).toBe(false)
  expect(SectorOwnerViewSchema.safeParse({ ...owner, sector: { ...company, activeProject: { ...project, seed: 1 } } }).success).toBe(false)
})
