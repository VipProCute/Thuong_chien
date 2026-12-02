import { expect, test } from 'vitest'
import { ContentSchema, MatchStateSchema, fixtureContentMini, fixtureMatchConfig, type MatchState } from '@tc/contracts'
import { makeResolveWeek } from '../src/round.ts'
import { marketModels } from '../src/market/index.ts'
import { getSectorOwnerView, sectorLockInput, sectorTermsFromContent, type SectorRoundTerms } from '../src/sector.ts'
import { createInitialState, startMatch } from '../src/setup.ts'
import { validateCommands } from '../src/validate.ts'

const config = { ...fixtureMatchConfig, seed: 23, stateRules: 'v2' as const }
const seats = [{ id: 'a', name: 'A', profile: 'PLAYER' as const }, { id: 'b', name: 'B', profile: 'PLAYER' as const }]
// Synthetic terms isolate the default adapter, not production calibration.
const quote = { regionId: 'industrial', targetCategoryId: 'C01', refitVnd: 1000, storageVnd: 2000,
  openingStockVnd: 70000, twoWeekOperatingVnd: 20000000, regionalFitBps: 7500, returnRetentionBps: 10000, paybackWeeks: 4 }
const content = ContentSchema.parse({ ...fixtureContentMini,
  categories: [...fixtureContentMini.categories, { ...fixtureContentMini.categories[0], id: 'C01' }],
  skus: [...fixtureContentMini.skus, { ...fixtureContentMini.skus[0], id: 'target', categoryId: 'C01' }],
  cohorts: fixtureContentMini.cohorts.map(row => ({ ...row, weeklyEnvelopeVnd: { C07: 12000, C01: 12000 },
    weeklyDemandUnits: { C07: 1, C01: 1 } })),
  suppliers: [{ ...fixtureContentMini.suppliers[0], offers: [...fixtureContentMini.suppliers[0].offers,
    { ...fixtureContentMini.suppliers[0].offers[0], skuId: 'target' }] }],
  sector: { profiles: ['C07', 'C01'].map(categoryId => ({ categoryId, storageGroupId: 'ambient',
    outletNetworkId: 'gt', primaryBuyerGroupId: 'households' })), cooldownDays: 14,
    rules: [{ kind: 'NEAR', feeVnd: 12000000, preparationDays: 7, recognitionTransferCapBps: 5000 },
      { kind: 'FAR', feeVnd: 24000000, preparationDays: 14, recognitionTransferCapBps: 1500 }] },
  sectorSetup: { initialRecognitionBps: 8000, quotes: [quote] },
})
const opening = () => startMatch(createInitialState(config, content, seats), seats.map(row => ({ companyId: row.id,
  regionId: 'industrial', categoryId: 'C07' })), content, 30000, { initialRecognitionBps: 8000 })
const lockInput = (state: MatchState, terms?: SectorRoundTerms) => sectorLockInput(state, state.companies[0], 'C01', content,
  config, BigInt(state.companies[0].cash), terms)

test('ERROR sector content expands by company region and first day, not current category seed=23 week=2', () => {
  const state = opening()
  state.round = 2
  state.companies[1].regionId = 'elsewhere'
  state.companies[0].categoryId = 'C01'
  state.sectorState!.companies[0].currentCategoryId = 'C01'
  const before = JSON.stringify({ state, content })
  const { regionId, ...economics } = quote
  expect(sectorTermsFromContent(content, state)).toEqual({ quotes: [{ ...economics, companyId: 'a', day: 8 }] })
  expect(sectorTermsFromContent(content, opening())!.quotes.map(row => row.companyId)).toEqual(['a', 'b'])
  expect(JSON.stringify({ state, content })).toBe(before)
})

test('ERROR sector lock and owner preview default to content with authoritative host overrides seed=23 week=1', () => {
  const state = opening()
  expect(lockInput(state)).toMatchObject({ day: 1, regionalFitBps: 7500, returnRetentionBps: 10000, paybackWeeks: 4,
    costs: { refitVnd: 1000, storageVnd: 2000, openingStockVnd: 70000, twoWeekOperatingVnd: 20000000 } })
  const preview = getSectorOwnerView(state, 'a', content, config, undefined, 0)
  expect(preview.quotes).toHaveLength(1)
  expect(preview.quotes[0]).toMatchObject({ toCategoryId: 'C01', refitVnd: 1000, readyDay: 8 })
  const host = sectorTermsFromContent(content, state)!
  host.quotes[0].refitVnd = 99
  host.quotes[0].regionalFitBps = 1234
  expect(lockInput(state, host)).toMatchObject({ costs: { refitVnd: 99 }, regionalFitBps: 1234 })
  expect(getSectorOwnerView(state, 'a', content, config, host, 0).quotes[0].refitVnd).toBe(99)
  expect(() => lockInput(state, { quotes: [] })).toThrow('one pinned day/target quote')
  expect(getSectorOwnerView(state, 'a', content, config, { quotes: [] }, 0).quotes).toEqual([])
  state.sectorState!.day = 7
  expect(getSectorOwnerView(state, 'a', content, config, undefined, 0).quotes).toEqual([])
})

test('ERROR sector absent defaults keep legacy missing-quote behavior seed=23 week=1', () => {
  const state = opening()
  const legacy = structuredClone(content)
  delete legacy.sectorSetup
  expect(sectorTermsFromContent(legacy, state)).toBeUndefined()
  expect(() => sectorLockInput(state, state.companies[0], 'C01', legacy, config, BigInt(state.companies[0].cash)))
    .toThrow('one pinned day/target quote')
  expect(getSectorOwnerView(state, 'a', legacy, config, undefined, 0).quotes).toEqual([])
  expect(sectorTermsFromContent({ ...content, sectorSetup: { initialRecognitionBps: 8000, quotes: [] } }, state))
    .toEqual({ quotes: [] })
})

test('ERROR sector invalid or duplicate explicit host terms do not fall back seed=23 week=1', () => {
  const state = opening()
  const host = sectorTermsFromContent(content, state)!
  host.quotes[0].day = 8
  expect(() => lockInput(state, host)).toThrow('one pinned day/target quote')
  host.quotes[0].day = 1
  host.quotes.push({ ...host.quotes[0] })
  expect(() => lockInput(state, host)).toThrow('one pinned day/target quote')
  host.quotes.pop()
  host.quotes[0].refitVnd = -1
  expect(() => lockInput(state, host)).toThrow()
})

test('ERROR sector content terms survive draft target mutation and complete a shared round switch seed=23 week=2', () => {
  let state = opening()
  const resolve = makeResolveWeek(marketModels)
  for (let week = 1; week <= 2; week++) {
    state = { ...state, round: week, phase: 'PREPARE', phaseDeadline: 30000 }
    const commands = week === 1 ? [{ type: 'SWITCH_SECTOR' as const, targetCategoryId: 'C01' },
      { type: 'PLACE_PO' as const, supplierId: 'noodle_supplier', skuId: 'target', qty: 10 }] : []
    const validation = validateCommands(state, 'a', commands, content, config)
    expect(validation.rejected, `ERROR sector-content-draft seed=23 week=${week}`).toEqual([])
    state = resolve({ ...state, phase: 'LOCKED', phaseDeadline: null }, validation.accepted, config, content).state
    expect(MatchStateSchema.safeParse(state).success, `ERROR sector-content-state seed=23 week=${week}`).toBe(true)
    expect(() => validateCommands(state, 'a', [], content, config), `ERROR sector-content-preview seed=23 week=${week}`).not.toThrow()
  }
  expect(state.companies[0].categoryId).toBe('C01')
  expect(state.sectorState!.companies[0]).toMatchObject({ currentCategoryId: 'C01', lastCompletedDay: 8, activeProject: null })
})
