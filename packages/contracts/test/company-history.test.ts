import { expect, it } from 'vitest'
import { CompanyHistoryRowSchema, MatchConfigSchema, MatchStateSchema, OwnerMatchStateSchema, ReadyResponseSchema, fixtureInventoryCase, fixtureMatchConfig, type OwnerMatchState } from '../src/index.ts'

const initial = fixtureInventoryCase.state
const row = { round: 1, priceIndexBps: 10000, packsSold: 40, revenueVnd: 600_000, stockoutDays: 0 }
const companyId = initial.companies[0].id
const withHistory = (rows: unknown[], round = 1) => ({ ...initial, round, companyHistory: { [companyId]: rows } })

it('ERROR 0.6.0 optional NPC fields preserve old configs and saves seed=1 week=1', () => {
  expect(MatchConfigSchema.parse(fixtureMatchConfig)).toEqual(fixtureMatchConfig)
  expect(MatchStateSchema.parse(initial)).toEqual(initial)
  for (const npcModel of ['rules-v1', 'utility-v1', 'future-model']) {
    expect(MatchConfigSchema.parse({ ...fixtureMatchConfig, npcModel }).npcModel).toBe(npcModel)
  }
  for (const npcModel of ['', '../bad', 'x'.repeat(81), null, 1]) {
    expect(MatchConfigSchema.safeParse({ ...fixtureMatchConfig, npcModel }).success).toBe(false)
  }
  expect(MatchStateSchema.parse({ ...initial, companyHistory: {} }).companyHistory).toEqual({})
  expect(MatchStateSchema.parse(withHistory([row])).companyHistory).toEqual({ [companyId]: [row] })
})

it('ERROR history rows bound rounds, prices, safe packs/VND and unique-day counts seed=1 week=12', () => {
  expect(CompanyHistoryRowSchema.parse({ round: 12, priceIndexBps: 11000, packsSold: Number.MAX_SAFE_INTEGER, revenueVnd: Number.MAX_SAFE_INTEGER, stockoutDays: 7 }).stockoutDays).toBe(7)
  expect(CompanyHistoryRowSchema.parse({ ...row, priceIndexBps: 9500, packsSold: 0, revenueVnd: 0 })).toMatchObject({ packsSold: 0, revenueVnd: 0 })
  for (const patch of [
    { round: 0 }, { round: 13 }, { round: 1.5 }, { priceIndexBps: 9499 }, { priceIndexBps: 11001 }, { priceIndexBps: 10000.5 },
    { packsSold: -1 }, { packsSold: 0.5 }, { packsSold: Number.MAX_SAFE_INTEGER + 1 },
    { revenueVnd: -1 }, { revenueVnd: 0.5 }, { revenueVnd: Number.MAX_SAFE_INTEGER + 1 },
    { stockoutDays: -1 }, { stockoutDays: 8 }, { stockoutDays: 0.5 }, { stockoutDays: null },
    { packsSold: Number.NaN }, { revenueVnd: Infinity }, { revenueVnd: '600000' }, { extra: true },
  ]) expect(CompanyHistoryRowSchema.safeParse({ ...row, ...patch }).success, JSON.stringify(patch)).toBe(false)
  const { revenueVnd: _missing, ...incomplete } = row
  expect(CompanyHistoryRowSchema.safeParse(incomplete).success).toBe(false)
})

it('ERROR history is at most 12 ordered, nonfuture rows for match companies seed=1 week=12', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ ...row, round: i + 1 }))
  expect(MatchStateSchema.parse(withHistory(rows, 12)).companyHistory?.[companyId]).toHaveLength(12)
  for (const state of [
    withHistory([...rows, row], 12), withHistory([{ ...row, round: 2 }]), withHistory([row, row], 2),
    withHistory([{ ...row, round: 2 }, row], 2),
    { ...initial, companyHistory: { missing_company: [row] } },
    { ...initial, companyHistory: { '../bad': [] } }, { ...initial, companyHistory: null },
    { ...initial, round: 0, phase: 'SETUP', phaseDeadline: null, companyHistory: { [companyId]: [row] } },
  ]) expect(MatchStateSchema.safeParse(state).success).toBe(false)
})

it('ERROR owner and Ready schemas never admit engine-only history seed=1 week=1', () => {
  const owner: OwnerMatchState = {
    matchId: initial.matchId, contentVersion: initial.contentVersion, round: 1, phase: 'REPORT', phaseDeadline: null, version: 1,
    company: initial.companies[0], competitors: [], inventoryLots: initial.inventoryLots,
    purchaseOrders: [], gtOrders: initial.gtOrders, receivables: [], payables: [], ledgerBalances: initial.ledgerBalances[0],
  }
  expect(OwnerMatchStateSchema.shape).not.toHaveProperty('companyHistory')
  expect(ReadyResponseSchema.parse({ state: owner, report: null }).state).not.toHaveProperty('companyHistory')
  expect(ReadyResponseSchema.safeParse({ state: { ...owner, companyHistory: { [companyId]: [row] } }, report: null }).success).toBe(false)
  expect(ReadyResponseSchema.safeParse({ state: owner, report: null, companyHistory: {} }).success).toBe(false)
})
