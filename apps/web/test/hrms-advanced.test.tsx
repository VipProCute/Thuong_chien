import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { CommandSchema, fixtureBetaContent, fixtureBetaMatchState, GetStateResponseSchema, HrmsStateSchema, PublicContentSchema, PutDraftResponseSchema, TechFeatureSchema, TechOwnerProjectionSchema, type Command, type HrmsCommand } from '@tc/contracts'
import { betaTech } from '../../../packages/content/src/beta-tech.ts'
import { HRMS_ADVANCED_CONTROLS, hrmsAdvancedDefault, hrmsAdvancedFormCommand, hrmsAdvancedProps } from '../src/api/hrms-advanced.ts'
import HrmsAdvanced, { HrmsAdvancedForm } from '../src/screens/hrms/advanced.tsx'
import HrmsScreen from '../src/screens/hrms/index.tsx'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks, useId: () => 'hrms-test' }))

const { cohorts: _cohorts, market: _market, onlineReach: _reach, events: _events, eventRules: _rules, ...publicData } = fixtureBetaContent
const content = PublicContentSchema.parse({ ...publicData, tech: betaTech,
  regions: [...publicData.regions, { ...publicData.regions[0], id: 'residential', name: 'Khu Dân Cư' }],
})
const companyId = fixtureBetaMatchState.companies[0]!.id
const regionId = content.regions[0]!.id
const otherRegion = content.regions[1]!.id
const scope = { regionId, role: 'sales' as const, title: 'CFO' as const }
function ownerState(stars: 0 | 1 | 2 | 3 = 3, suspended = false) {
  const engine = fixtureBetaMatchState
  const product = { productId: 'viettel_hrms', familyId: 'hrms', vendorId: 'viettel', equipped: true, stars,
    purchasePaymentsVnd: Array.from({ length: stars }, (_, i) => (i + 1) * 15_000_000), lastUpkeepWeek: 0,
    suspendedFromWeek: suspended ? 10 : null, arrears: [] }
  const features = TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature)
    || (!suspended && HRMS_ADVANCED_CONTROLS.some(row => row.feature === feature && row.stars <= stars))
    || (!suspended && stars >= 1 && feature === 'hrms.productivity') }))
  const tech = TechOwnerProjectionSchema.parse({ company: { ...engine.techState!.companies[0], everOwnedActiveFamilies: stars ? ['hrms'] : [], products: stars ? [product] : [],
    shop: { ...engine.techState!.companies[0]!.shop, week: 10 } }, features, vendors: [] })
  return GetStateResponseSchema.parse({ state: {
    matchId: engine.matchId, contentVersion: engine.contentVersion, round: 10, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 2, weeks: 52,
    company: engine.companies[0], competitors: [], inventoryLots: engine.inventoryLots, purchaseOrders: engine.purchaseOrders,
    gtOrders: engine.gtOrders, receivables: engine.receivables, payables: engine.payables, ledgerBalances: engine.ledgerBalances[0], tech,
  } }).state
}
type Input = Parameters<typeof hrmsAdvancedProps>[0]
function input(extra: Partial<Input> = {}): Input {
  return { state: ownerState(), content, draft: { commands: [], add: vi.fn(), undo: vi.fn(), clear: vi.fn(), status: 'idle', canUndo: true },
    sync: { preview: null, pending: false, error: null, rejected: [], onRetry: vi.fn() }, ...extra }
}
const cases: HrmsCommand[] = [
  { type: 'HIRE', regionId, role: 'sales', count: 2 }, { type: 'LAYOFF', regionId, role: 'sales', count: 1 },
  { type: 'SET_WAGE', regionId, role: 'sales', weeklyVnd: 4_000_000 },
  { type: 'TRANSFER_STAFF', role: 'sales', fromRegionId: regionId, toRegionId: otherRegion, count: 2 },
  { type: 'HIRE_EXPERT', regionId, profileId: 'expert-sales' }, { type: 'TRAIN_STAFF', regionId, programId: 'training-sales', count: 2 },
  { type: 'APPOINT_MANAGER', regionId, ruleId: 'manager-sales' }, { type: 'SET_KPI', regionId, role: 'sales', planId: 'kpi-sales' },
  { type: 'SET_RETENTION', regionId, role: 'sales', planId: 'retention-sales' }, { type: 'HIRE_EXECUTIVE', regionId, profileId: 'executive-cfo' },
  { type: 'SET_HRMS_BUDGET', weeklyVnd: 6_000_000 },
  { type: 'SET_AUTO_HIRE', regionId, role: 'sales', policy: { targetHeadcount: 4, maxHiresPerWeek: 2, executiveTitle: 'CFO' } },
  { type: 'SET_AUTO_ALLOCATION', role: 'sales', policy: { targets: [regionId, otherRegion].sort().map(id => ({ regionId: id, targetHeadcount: 3 })), maxTransfersPerWeek: 2, executiveTitle: null } },
  { type: 'SET_HRMS_DELEGATION', title: 'CFO', scope: { regionIds: [regionId, otherRegion].sort(), roles: ['admin', 'sales'], actions: ['HIRE', 'TRANSFER_STAFF'], maxWeeklySpendVnd: 5_000_000 } },
].map(command => CommandSchema.parse(command) as HrmsCommand)
function formData(command: HrmsCommand) {
  const data = new FormData()
  for (const [key, value] of Object.entries(command)) if (value !== null && typeof value !== 'object') data.set(key, String(value))
  if ('policy' in command && command.policy) {
    data.set('enabled', 'true')
    for (const [key, value] of Object.entries(command.policy)) if (key !== 'targets') data.set(key, String(value ?? ''))
    if ('targets' in command.policy) for (const row of command.policy.targets) { data.append('targetRegion', row.regionId); data.set(`target:${row.regionId}`, String(row.targetHeadcount)) }
  }
  if (command.type === 'SET_HRMS_BUDGET') data.set('enabled', String(command.weeklyVnd !== null))
  if (command.type === 'SET_HRMS_DELEGATION' && command.scope) {
    data.set('enabled', 'true')
    for (const key of ['regionIds', 'roles', 'actions'] as const) for (const value of command.scope[key]) data.append(key, value)
    data.set('maxWeeklySpendVnd', String(command.scope.maxWeeklySpendVnd))
  }
  return data
}
type Props = Record<string, any>
function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!isValidElement<Props>(node)) return []
  return [node, ...Children.toArray(node.props.children).flatMap(elements)]
}
function form(initial: HrmsCommand, p = hrmsAdvancedProps(input())) {
  return renderHooks(() => HrmsAdvancedForm({ initial, p }))
}
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=10`)
  vi.unstubAllGlobals(); vi.restoreAllMocks(); resetHooks()
})

it('S07 three-star HRMS leaves unconfigured automation and delegation off', () => {
  const state = ownerState()
  state.hrms = HrmsStateSchema.parse({ companyId, groups: [], wagePolicies: [],
    advanced: { policies: [], churnRemainders: [], lastSettledWeek: 0 },
    leadership: { budgets: [], autoHire: [], allocations: [], delegations: [], lastAutomatedWeek: 0 } })
  const args = input({ state: GetStateResponseSchema.parse({ state }).state })
  const props = { view: { state: args.state }, content, companyId, draft: args.draft, report: null, focusClusterId: null, navigate: vi.fn(), refresh: vi.fn().mockResolvedValue(undefined), hrmsAdvancedSync: args.sync }
  const html = renderToStaticMarkup(<HrmsScreen {...props} />)
  expect(html).toContain('không tự tuyển hoặc điều chuyển chỉ vì được trang bị')
  for (const type of ['SET_AUTO_HIRE', 'SET_AUTO_ALLOCATION', 'SET_HRMS_DELEGATION']) {
    const section = html.split(`data-hrms-command="${type}"`)[1]!.split('</section>')[0]!
    expect(section).toContain('<option value="false" selected="">')
    expect(section).toContain('<fieldset disabled="" class="tc-hrms-advanced__fields"')
  }
  expect(args.draft.add).not.toHaveBeenCalled()
})

it.each(cases)('submits the exact contract payload through the real form and shared draft: $type', command => {
  const args = input(); const p = hrmsAdvancedProps(args)
  const initial = hrmsAdvancedDefault(command.type, args.state, content, null, scope)
  const data = formData(command)
  const parsed = hrmsAdvancedFormCommand(initial, data)
  expect(parsed).toEqual(command)
  const node = elements(form(initial, p)).find(row => row.type === 'form')!
  vi.stubGlobal('FormData', class { constructor() { return data } })
  node.props.onSubmit({ preventDefault: vi.fn(), currentTarget: {} })
  expect(args.draft.add).toHaveBeenCalledExactlyOnceWith(command)
})
it.each([0, 1, 2, 3] as const)('renders only feature-enabled forms, with product/star locked rows at %i stars', stars => {
  const args = input({ state: ownerState(stars) }); const p = hrmsAdvancedProps(args)
  const html = renderToStaticMarkup(<HrmsAdvanced {...p} />)
  for (const spec of HRMS_ADVANCED_CONTROLS) {
    expect(p.enabled(spec.type)).toBe(spec.stars <= stars)
    expect(html.includes(`aria-label="${spec.label}"`)).toBe(spec.stars <= stars)
    if (spec.stars > stars) expect(html).toContain(` ${spec.stars}★`)
  }
  expect(html).not.toMatch(/Viettel|VNPT|MISA/)
  expect(html).toContain('Máy chủ chưa gửi trạng thái HRMS theo khu')
  expect(html).toContain('tc-hrms-advanced__grid')
})
it('uses explicit base-owner feature flags, not the preview purchase or star count alone', () => {
  const args = input({ state: ownerState(0) }); args.sync.preview = ownerState(3)
  expect(hrmsAdvancedProps(args).enabled('HIRE')).toBe(false)
  const suspended = hrmsAdvancedProps(input({ state: ownerState(3, true) }))
  expect(HRMS_ADVANCED_CONTROLS.every(row => !suspended.enabled(row.type))).toBe(true)
  expect(suspended.onCommand(cases[0])).toBe(false)
})
it('shows the latest saved policies, preserves zero vs null, and validates the optional owner seam', () => {
  const args = input()
  const owner = HrmsStateSchema.parse({ companyId, groups: [], wagePolicies: [{ regionId, role: 'sales', weeklyVnd: 0 }],
    advanced: { policies: [{ kind: 'KPI', regionId, role: 'sales', ruleId: 'saved-kpi', effectiveDay: 1 }], churnRemainders: [], lastSettledWeek: 0 },
    leadership: { budgets: [{ effectiveDay: 1, weeklyVnd: 0 }, { effectiveDay: 70, weeklyVnd: 100 }],
      autoHire: [{ regionId, role: 'sales', effectiveDay: 1, policy: { targetHeadcount: 7, maxHiresPerWeek: 2, executiveTitle: null } }],
      allocations: [], delegations: [], lastAutomatedWeek: 0 } })
  Object.assign(args.state, { hrms: owner })
  let p = hrmsAdvancedProps(args)
  expect(p.owner).toEqual(owner)
  expect(hrmsAdvancedDefault('SET_WAGE', args.state, content, p.owner, scope)).toMatchObject({ weeklyVnd: 0 })
  expect(hrmsAdvancedDefault('SET_KPI', args.state, content, p.owner, scope)).toMatchObject({ planId: 'saved-kpi' })
  expect(hrmsAdvancedDefault('SET_HRMS_BUDGET', args.state, content, p.owner, scope)).toMatchObject({ weeklyVnd: 100 })
  expect(hrmsAdvancedDefault('SET_AUTO_HIRE', args.state, content, p.owner, scope)).toMatchObject({ policy: { targetHeadcount: 7 } })
  expect(renderToStaticMarkup(<HrmsAdvanced {...p} />)).toContain('kể cả lịch tương lai')
  Object.assign(args.state, { hrms: { ...owner, companyId: 'foreign-company' } })
  p = hrmsAdvancedProps(args)
  expect(p.owner).toBeNull(); expect(p.error).toContain('không thuộc')
  expect(p.onCommand(cases[0])).toBe(false)
})
it.each(cases.filter(command => ['SET_KPI', 'SET_RETENTION', 'SET_HRMS_BUDGET', 'SET_AUTO_HIRE', 'SET_AUTO_ALLOCATION', 'SET_HRMS_DELEGATION'].includes(command.type)))('sends explicit null when disabling $type', command => {
  const data = new FormData(); data.set('enabled', 'false')
  const parsed = hrmsAdvancedFormCommand(command, data)
  const key = command.type === 'SET_HRMS_BUDGET' ? 'weeklyVnd' : command.type === 'SET_HRMS_DELEGATION' ? 'scope' : command.type === 'SET_KPI' || command.type === 'SET_RETENTION' ? 'planId' : 'policy'
  expect(parsed).toEqual({ ...command, [key]: null })
})
it('rejects malformed numbers, unsafe money and incomplete policies without dropping the draft', () => {
  const args = input(); const p = hrmsAdvancedProps(args)
  for (const count of [-1, 0, 1.5, 10_001, Number.MAX_SAFE_INTEGER + 1]) expect(p.onCommand({ ...cases[0], count })).toBe(false)
  expect(p.onCommand({ type: 'SET_HRMS_BUDGET', weeklyVnd: Number.MAX_SAFE_INTEGER + 1 })).toBe(false)
  const blank = formData(cases[0]!); blank.set('count', '')
  expect(() => hrmsAdvancedFormCommand(cases[0]!, blank)).toThrow()
  const allocation = new FormData(); allocation.set('enabled', 'true'); allocation.set('maxTransfersPerWeek', '1')
  expect(() => hrmsAdvancedFormCommand(cases[12]!, allocation)).toThrow()
  const delegation = new FormData(); delegation.set('enabled', 'true'); delegation.set('maxWeeklySpendVnd', '0')
  expect(() => hrmsAdvancedFormCommand(cases[13]!, delegation)).toThrow()
  expect(args.draft.add).not.toHaveBeenCalled(); expect(args.draft.clear).not.toHaveBeenCalled()
})
it('associates invalid form feedback and leaves commands untouched', () => {
  const initial = cases[0]!
  const p = hrmsAdvancedProps(input()); const data = formData(initial); data.set('count', '1.5')
  const node = elements(form(initial, p)).find(row => row.type === 'form')!
  vi.stubGlobal('FormData', class { constructor() { return data } })
  node.props.onSubmit({ preventDefault: vi.fn(), currentTarget: {} })
  const html = renderToStaticMarkup(form(initial, p))
  expect(html).toContain('aria-invalid="true"'); expect(html).toContain('aria-describedby="hrms-test-error"')
  expect(html).toContain('role="alert"'); expect(html).toContain('Chưa thêm lệnh')
})
it('displays server rejections inline with the rejected payload, keeps drafts and allows shared undo', () => {
  const args = input()
  args.draft.commands = [{ type: 'SET_PRICE_INDEX', indexBps: 10000 }, ...cases]
  args.sync.rejected = PutDraftResponseSchema.parse({ draft: { round: 10, expectedVersion: 2, idempotencyKey: 'hrms-rejection', commands: args.draft.commands }, version: 3, accepted: [], rejected: [{ command: cases[0], reason: 'Không đủ tiền tuyển dụng' }] }).rejected
  const p = hrmsAdvancedProps(args); const html = renderToStaticMarkup(<HrmsAdvanced {...p} />)
  expect(html).toContain('Server từ chối'); expect(html).toContain('Không đủ tiền tuyển dụng'); expect(html).toContain('role="alert"')
  expect(p.drafts).toEqual(cases); expect(args.draft.commands).toHaveLength(15)
  p.onUndo(); expect(args.draft.undo).toHaveBeenCalledOnce(); expect(args.draft.clear).not.toHaveBeenCalled()
})
it.each(['pending', 'error', 'locked', 'ready', 'stale', 'full'] as const)('prevents submission in %s state and renders status/retry', mode => {
  const args = input()
  if (mode === 'pending') args.sync.pending = true
  if (mode === 'error') args.sync.error = 'Mạng bị gián đoạn'
  if (mode === 'locked') { args.state.phase = 'LOCKED'; args.state.phaseDeadline = null }
  if (mode === 'ready') args.state.room = { matchId: args.state.matchId, status: 'ACTIVE', isHost: true, seats: [{ name: 'Bạn', you: true, ready: true, connected: true }] }
  if (mode === 'stale') args.sync.preview = { ...args.state, round: 9 }
  if (mode === 'full') args.draft.commands = Array.from({ length: 50 }, () => ({ type: 'SET_PRICE_INDEX', indexBps: 10000 }))
  const p = hrmsAdvancedProps(args)
  expect(p.onCommand(cases[0])).toBe(false)
  const html = renderToStaticMarkup(<HrmsAdvanced {...p} />)
  expect(html).toContain('disabled=""')
  if (mode === 'pending') expect(html).toContain('Đang kiểm tra bản nháp HRMS')
  if (mode === 'error' || mode === 'stale') { expect(html).toContain('Thử lại'); p.onRetry(); expect(args.sync.onRetry).toHaveBeenCalledOnce() }
  if (['pending', 'locked', 'ready'].includes(mode)) { p.onUndo(); expect(args.draft.undo).not.toHaveBeenCalled() }
})
it('renders empty catalogue and empty staff states without invented headcounts', () => {
  const args = input({ content: { ...content, regions: [] } })
  const html = renderToStaticMarkup(<HrmsAdvanced {...hrmsAdvancedProps(args)} />)
  expect(html).toContain('Chưa có khu áp dụng'); expect(html).toContain('Chưa có lệnh nhân sự')
})
it('keeps M1 and free group commands unchanged, mounts Beta controls, and fails closed before shell integration', () => {
  const args = input({ state: ownerState(0) })
  const props = { view: { state: args.state }, content, companyId, draft: args.draft, report: null, focusClusterId: null, navigate: vi.fn(), refresh: vi.fn().mockResolvedValue(undefined) }
  const beta = renderToStaticMarkup(<HrmsScreen {...props} />)
  expect(beta).toContain('HRMS nâng cao'); expect(beta).toContain('Chưa kết nối kiểm tra nháp')
  delete args.state.tech
  const m1 = renderToStaticMarkup(<HrmsScreen {...props} />)
  expect(m1).not.toContain('HRMS nâng cao'); expect(m1).toContain('Tuyển hoặc giảm theo nhóm'); expect(m1).toContain('Cần HRMS 1★')
  args.draft.commands = [{ type: 'HIRE', role: 'admin', count: 1 }]
  const manual = renderToStaticMarkup(<HrmsScreen {...props} />)
  expect(manual).toContain('Bản nháp · 1 thay đổi')
  args.draft.commands.push({ type: 'HIRE', regionId, role: 'sales', count: 9 })
  expect(renderToStaticMarkup(<HrmsScreen {...props} />)).toBe(manual)
})
