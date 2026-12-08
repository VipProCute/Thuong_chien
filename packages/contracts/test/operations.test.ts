import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { z } from 'zod'
import { CommandSchema, DmsCommandSchema, DraftSchema, HrmsCommandSchema } from '../src/commands.ts'
import { MatchStateSchema } from '../src/state.ts'
import {
  DmsCommandSchemas, DmsMatchStateSchema, DmsStateSchema, ErpMatchStateSchema, ErpStateSchema,
  HrmsCommandSchemas, HrmsMatchStateSchema, HrmsStateSchema,
} from '../src/operations.ts'
import { fixtureBetaMatchState, fixtureInventoryCase } from '../src/fixtures.ts'
import { fixtureDmsState as dms, fixtureErpState as erp, fixtureHrmsState as hrms } from './operations-fixtures.ts'

const cases = [
  ['dmsState', DmsStateSchema, DmsMatchStateSchema, dms],
  ['erpState', ErpStateSchema, ErpMatchStateSchema, erp],
  ['hrmsState', HrmsStateSchema, HrmsMatchStateSchema, hrms],
] as const
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value))

// Visit every nested trust boundary without relying on a hand-picked subset of fields.
function* corruptions(value: unknown, kind: 'unknown' | 'money' | 'order' | 'bound'): Generator<unknown> {
  if (Array.isArray(value)) {
    if (kind === 'order' && value.length > 1) yield [...value].reverse()
    if (kind === 'bound') yield Array.from({ length: 30_001 }, () => value[0])
    for (const [index, item] of value.entries()) {
      for (const changed of corruptions(item, kind)) yield value.map((row, i) => i === index ? changed : row)
    }
  } else if (value !== null && typeof value === 'object') {
    if (kind === 'unknown') yield { ...value, unexpected: true }
    for (const [key, item] of Object.entries(value)) {
      if (kind === 'money' && key.endsWith('Vnd') && typeof item === 'number') {
        for (const invalid of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1]) yield { ...value, [key]: invalid }
      }
      for (const changed of corruptions(item, kind)) yield { ...value, [key]: changed }
    }
  }
}

for (const [key, schema, matchSchema, fixture] of cases) {
  it(`ERROR ${key} full fixture round-trips and composes seed=1 week=2`, () => {
    expect(schema.parse(clone(fixture))).toEqual(fixture)
    const slice = { companies: [fixture] }
    expect(matchSchema.parse(clone(slice))).toEqual(slice)
    const state = { ...fixtureBetaMatchState, [key]: slice }
    expect(MatchStateSchema.parse(clone(state))).toEqual(state)
  })

  it(`ERROR ${key} rejects unknown nested keys and invalid integer money seed=1 week=2`, () => {
    for (const kind of ['unknown', 'money'] as const) {
      for (const invalid of corruptions(fixture, kind)) expect(schema.safeParse(invalid).success, JSON.stringify(invalid)).toBe(false)
    }
    expect(matchSchema.safeParse({ companies: [fixture], unexpected: true }).success).toBe(false)
  })

  it(`ERROR ${key} bounds every array and rejects unordered or duplicate companies seed=1 week=2`, () => {
    for (const invalid of corruptions(fixture, 'bound')) expect(schema.safeParse(invalid).success).toBe(false)
    expect(matchSchema.safeParse({ companies: Array.from({ length: 9 }, () => fixture) }).success).toBe(false)
    expect(matchSchema.safeParse({ companies: [fixture, fixture] }).success).toBe(false)
    const foreign = { ...fixture, companyId: 'aaa' }
    expect(matchSchema.safeParse({ companies: [fixture, foreign] }).success).toBe(false)
    expect(MatchStateSchema.safeParse({ ...fixtureBetaMatchState, [key]: { companies: [foreign] } }).success).toBe(false)
  })
}

it('ERROR persisted DMS and ERP reject unsorted ids and nested scopes seed=1 week=2', () => {
  for (const [schema, fixture] of [[DmsStateSchema, dms], [ErpStateSchema, erp]] as const) {
    for (const invalid of corruptions(fixture, 'order')) expect(schema.safeParse(invalid).success, JSON.stringify(invalid)).toBe(false)
  }
})

it('ERROR HRMS sorts policy scopes but keeps staff groups in their existing order seed=1 week=2', () => {
  const { groups, ...withoutGroups } = hrms
  for (const invalid of corruptions(withoutGroups, 'order')) expect(HrmsStateSchema.safeParse({ ...invalid as object, groups }).success).toBe(false)
  expect(HrmsStateSchema.parse({ ...hrms, groups: [...groups].reverse() }).groups).toEqual([...groups].reverse())
  expect(HrmsStateSchema.safeParse({ ...hrms, wagePolicies: [hrms.wagePolicies[0], hrms.wagePolicies[0]] }).success).toBe(false)
})

it('ERROR DMS commitment uniqueness, price bounds and timing seed=1 week=2', () => {
  for (const patch of [
    { expansions: [{ ...dms.expansions[0], readyDay: 7 }] },
    { expansions: [{ ...dms.expansions[0], completedDay: 7 }] },
    { expansions: [dms.expansions[0], { ...dms.expansions[1], outletIds: ['outlet_c'] }] },
    { autoPrices: [{ ...dms.autoPrices![0], minPriceVnd: 20_000 }] },
    { competitorRules: [{ ...dms.competitorRules![0], minPriceVnd: 20_000 }] },
    { discounts: [{ ...dms.discounts[0], discountBps: 10_001 }] },
    { campaigns: [{ ...dms.campaigns![0], endDay: 9 }] },
    { exclusives: [{ ...dms.exclusives![0], endDay: 9 }] },
    { exclusives: [{ ...dms.exclusives![0], companyId: 'rival' }] },
    { exclusives: [{ ...dms.exclusives![0], id: dms.campaigns![0].id }] },
    { exclusives: [{ ...dms.exclusives![0], txId: dms.campaigns![0].txId }] },
  ]) expect(DmsStateSchema.safeParse({ ...dms, ...patch }).success).toBe(false)
  // The module defines priceBps as a safe integer multiplier, not a probability capped at 10000.
  expect(DmsStateSchema.parse(dms).autoPrices![0].priceBps).toBe(11_000)
})

it('ERROR ERP reservations, owner links and policy invariants seed=1 week=2', () => {
  for (const patch of [
    { budget: { ...erp.budget, companyId: 'rival' } },
    { budget: { ...erp.budget, departments: [{ ...erp.budget!.departments[0], reservedVnd: 10_001 }] } },
    { assets: [{ ...erp.assets![0], companyId: 'rival' }] },
    { policies: { autoPo: { ...erp.policies!.autoPo, minQty: 101 } } },
    { policies: { autoPo: { ...erp.policies!.autoPo, targetQty: 0 } } },
    { policies: { autoPo: { ...erp.policies!.autoPo, paymentTermDays: 365 } } },
    { policies: { autoBudget: { enabled: true, shares: [{ departmentId: 'dept_a', shareBps: 9999 }] } } },
    { policies: { investmentPlan: { ...erp.policies!.investmentPlan, schedule: erp.policies!.investmentPlan!.schedule.map(row => ({ ...row, txId: 'same' })) } } },
  ]) expect(ErpStateSchema.safeParse({ ...erp, ...patch }).success).toBe(false)
  expect(ErpStateSchema.safeParse({ ...erp, policies: { autoPo: { ...erp.policies!.autoPo, paymentTermDays: 0 } } }).success).toBe(true)
})

it('ERROR HRMS staffing, policy keys, carry and payroll overflow seed=1 week=2', () => {
  for (const patch of [
    { groups: [{ ...hrms.groups[0], payrollFromDay: 2 }] },
    { groups: [{ ...hrms.groups[1], headcount: 2 }] },
    { groups: [{ ...hrms.groups[2], expertProfileId: 'expert_a' }] },
    { groups: [{ ...hrms.groups[1], training: { startDay: 0, endDay: 7, capacityBonusBps: 1 } }] },
    { groups: [{ ...hrms.groups[1], training: { startDay: 8, endDay: 8, capacityBonusBps: 1 } }] },
    { groups: [{ ...hrms.groups[0], headcount: 10_000 }, hrms.groups[1]] },
    { groups: [{ ...hrms.groups[0], weeklyWageVnd: Number.MAX_SAFE_INTEGER }] },
    { advanced: { ...hrms.advanced, churnRemainders: [{ regionId: 'region_a', role: 'sales', remainder: 10_000 }] } },
    { advanced: { ...hrms.advanced, policies: [hrms.advanced!.policies[0], hrms.advanced!.policies[0]] } },
    { leadership: { ...hrms.leadership, budgets: [{ effectiveDay: 1, weeklyVnd: 0 }, { effectiveDay: 1, weeklyVnd: null }] } },
  ]) expect(HrmsStateSchema.safeParse({ ...hrms, ...patch }).success).toBe(false)
  const parsed = HrmsStateSchema.parse(hrms)
  expect(parsed.leadership!.autoHire[1].policy).toBeNull()
  expect(parsed.leadership!.allocations[1].policy).toBeNull()
  expect(parsed.leadership!.delegations[1].scope).toBeNull()
})

it('ERROR legacy states stay byte-identical; optional module fields are not materialized seed=1 week=1', () => {
  const legacySchema = z.strictObject(MatchStateSchema.shape).omit({ dmsState: true, erpState: true, hrmsState: true })
  for (const state of [fixtureInventoryCase.state, fixtureBetaMatchState]) {
    const parsed = MatchStateSchema.parse(clone(state))
    expect(parsed).toEqual(state)
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(legacySchema.parse(clone(state))))
    for (const key of ['dmsState', 'erpState', 'hrmsState']) expect(Object.hasOwn(parsed, key)).toBe(false)
  }
  for (const [schema, fixture] of [
    [DmsStateSchema, { companyId: dms.companyId, salesAssignments: [], discounts: [], expansions: [] }],
    [ErpStateSchema, { companyId: erp.companyId }],
    [HrmsStateSchema, { companyId: hrms.companyId, groups: [], wagePolicies: [] }],
  ] as const) expect(schema.parse(fixture)).toEqual(fixture)
})

it('ERROR wage payable provenance and loans remain in existing canonical slices seed=1 week=2', () => {
  const payable = { id: 'hrms_payroll_company_player_w2', companyId: hrms.companyId, supplierId: 'wages',
    purchaseOrderId: 'hrms_weekly_company_player_w2', amountVnd: 1000, outstandingVnd: 1000, dueDay: 15 }
  const state = { ...fixtureBetaMatchState, payables: [payable], erpState: { companies: [erp] }, hrmsState: { companies: [hrms] } }
  expect(MatchStateSchema.parse(clone(state))).toEqual(state)
  expect(MatchStateSchema.parse(state).financeState).toEqual(fixtureBetaMatchState.financeState)
  expect(ErpStateSchema.safeParse({ ...erp, loans: fixtureBetaMatchState.financeState!.companies[0].loans }).success).toBe(false)
})

const commands = [
  { type: 'SET_SALES_ASSIGNMENT', assignments: dms.salesAssignments },
  { type: 'SET_DISCOUNT', ...dms.discounts[0] },
  { type: 'SET_REGION_PRICE', ...dms.regionPrices![0] },
  { type: 'SET_TARGET_SEGMENT', segment: 'PREMIUM' },
  { type: 'SET_SEGMENT_PRICE', ...dms.segmentPrices![0] },
  { type: 'SET_DMS_AUTO_PRICE', ...dms.autoPrices![0] },
  { type: 'SET_COMPETITOR_RULE', ...dms.competitorRules![0] },
  { type: 'SET_DMS_AUTO_EXPAND', ...dms.autoExpand },
  { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: 'exclusive_a', budgetVnd: 1000 },
  { type: 'SET_DMS_CREDIT_POLICY', ...dms.creditPolicies![0] },
  { type: 'RUN_PROMOTION', campaignId: 'campaign_a', budgetVnd: 1000 },
  { type: 'RUN_MARKETING', campaignId: 'campaign_b', budgetVnd: 2000 },
  { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'region_a', toRegionId: 'region_b', count: 1 },
  { type: 'HIRE_EXPERT', regionId: 'region_a', profileId: 'expert_a' },
  { type: 'TRAIN_STAFF', regionId: 'region_a', programId: 'training_a', count: 1 },
  { type: 'APPOINT_MANAGER', regionId: 'region_a', ruleId: 'manager_a' },
  { type: 'SET_KPI', regionId: 'region_a', role: 'sales', planId: 'kpi_a' },
  { type: 'SET_RETENTION', regionId: 'region_a', role: 'sales', planId: null },
  { type: 'HIRE_EXECUTIVE', regionId: 'region_a', profileId: 'executive_a' },
  { type: 'SET_HRMS_BUDGET', weeklyVnd: null },
  { type: 'SET_AUTO_HIRE', regionId: 'region_a', role: 'sales', policy: hrms.leadership!.autoHire[0].policy },
  { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: hrms.leadership!.allocations[0].policy },
  { type: 'SET_HRMS_DELEGATION', title: 'CCO', scope: hrms.leadership!.delegations[0].scope },
]

it.each(commands)('ERROR shared advanced command $type parses and rejects unknown economics seed=1 week=2', command => {
  expect(CommandSchema.parse(clone(command))).toEqual(command)
  for (const invalid of corruptions(command, 'unknown')) expect(CommandSchema.safeParse(invalid).success).toBe(false)
  for (const invalid of corruptions(command, 'money')) expect(CommandSchema.safeParse(invalid).success).toBe(false)
})

it('ERROR all advanced commands join drafts exactly once and preserve legacy option indexes seed=1 week=2', () => {
  expect(commands.map(row => row.type)).toEqual([...DmsCommandSchemas, ...HrmsCommandSchemas].map(schema => schema.shape.type.value))
  expect(DraftSchema.parse({ round: 2, expectedVersion: 0, idempotencyKey: 'advanced', commands }).commands).toEqual(commands)
  expect(z.array(DmsCommandSchema).parse(commands.slice(0, DmsCommandSchemas.length))).toEqual(commands.slice(0, DmsCommandSchemas.length))
  expect(z.array(HrmsCommandSchema).parse(commands.slice(DmsCommandSchemas.length))).toEqual(commands.slice(DmsCommandSchemas.length))
  expect(DmsCommandSchema.parse({ type: 'SET_PRICE', skuId: 'sku_a', priceVnd: 1000 })).toEqual({ type: 'SET_PRICE', skuId: 'sku_a', priceVnd: 1000 })
  expect(DmsCommandSchema.parse({ type: 'EXPAND_OUTLETS', regionId: 'region_a', budgetVnd: 1000 })).toEqual({ type: 'EXPAND_OUTLETS', regionId: 'region_a', budgetVnd: 1000 })
  const types = CommandSchema.options.map(schema => schema.shape.type.value)
  expect(new Set(types).size).toBe(types.length)
  expect(types.slice(0, 9)).toEqual(['SET_PRICE', 'SET_GT_DELIVERY_LIMIT', 'PLACE_PO', 'SET_REPLENISHMENT', 'EXPAND_OUTLETS', 'HIRE', 'LAYOFF', 'SET_WAGE', 'SET_PRICE_INDEX'])
  for (const command of [{ type: 'HIRE', count: 1 }, { type: 'LAYOFF', count: 1 }, { type: 'SET_WAGE', weeklyVnd: 1000 }]) {
    const legacy = { ...command, role: 'sales' }
    expect(CommandSchema.parse(legacy)).toEqual(legacy)
    expect(CommandSchema.parse({ ...legacy, regionId: 'region_a' })).toEqual({ ...legacy, regionId: 'region_a' })
    expect(HrmsCommandSchema.parse(legacy)).toEqual(legacy)
    expect(HrmsCommandSchema.parse({ ...legacy, regionId: 'region_a' })).toEqual({ ...legacy, regionId: 'region_a' })
  }
})

it('ERROR advanced command validations reject invalid policies and quantities seed=1 week=2', () => {
  for (const command of [
    { type: 'SET_SALES_ASSIGNMENT', assignments: [dms.salesAssignments[0], dms.salesAssignments[0]] },
    { type: 'SET_DMS_AUTO_PRICE', ...dms.autoPrices![0], minPriceVnd: 20_000 },
    { type: 'SET_COMPETITOR_RULE', ...dms.competitorRules![0], minPriceVnd: 20_000 },
    { type: 'SET_DMS_AUTO_EXPAND', enabled: true, regionIds: ['region_a', 'region_a'], budgetVnd: 1 },
    { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: 'region_a', toRegionId: 'region_b', count: 0 },
    { type: 'TRAIN_STAFF', regionId: 'region_a', programId: 'training_a', count: 10_001 },
    { type: 'SET_AUTO_HIRE', regionId: 'region_a', role: 'sales', policy: { targetHeadcount: 1, maxHiresPerWeek: 0, executiveTitle: null } },
    { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: { ...hrms.leadership!.allocations[0].policy,
      targets: [{ regionId: 'region_a', targetHeadcount: 1 }, { regionId: 'region_a', targetHeadcount: 2 }] } },
    { type: 'SET_HRMS_DELEGATION', title: 'CCO', scope: { ...hrms.leadership!.delegations[0].scope, actions: ['HIRE', 'HIRE'] } },
  ]) expect(CommandSchema.safeParse(command).success, command.type).toBe(false)
  for (const command of [
    { type: 'SET_TARGET_SEGMENT', segment: null }, { type: 'SET_AUTO_HIRE', regionId: 'region_a', role: 'sales', policy: null },
    { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: null }, { type: 'SET_HRMS_DELEGATION', title: 'CCO', scope: null },
  ]) expect(CommandSchema.parse(command)).toEqual(command)
})

it('ERROR contracts release is 0.12.12', () => {
  const manifest: unknown = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  expect(z.object({ version: z.literal('0.12.12') }).parse(manifest).version).toBe('0.12.12')
})
