import { Children, isValidElement, type FormEvent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { CommandSchema, DmsStateSchema, GetStateResponseSchema, PublicContentSchema, TechFeatureSchema,
  fixtureBetaContent, fixtureBetaMatchState, type Command, type DmsState } from '@tc/contracts'
import { DMS_ADVANCED_CONTROLS, dmsAdvancedDefault, dmsAdvancedFormCommand, dmsAdvancedProps,
  type DmsAdvancedCommand, type DmsAdvancedScope } from '../src/api/dms-advanced.ts'
import DmsAdvanced, { Campaigns, DmsAdvancedForm } from '../src/screens/dms/advanced.tsx'
import DmsScreen from '../src/screens/dms/index.tsx'
import { reduceDraft } from '../src/api/draft.ts'

const { cohorts: _cohorts, market: _market, onlineReach: _reach, events: _events, eventRules: _eventRules, ...publicData } = fixtureBetaContent
const content = PublicContentSchema.parse(publicData)
const scope: DmsAdvancedScope = { regionId: 'industrial', skuId: 'noodle_cup', outletId: 'gt_factory_01', segment: 'BALANCED' }
function state(stars: 0 | 1 | 2 | 3 = 3) {
  const engine = fixtureBetaMatchState
  const company = structuredClone(engine.techState!.companies[0]!)
  company.shop = { ...company.shop, week: 10, offers: company.shop.offers.map(row => ({ offerId: row.offerId, slot: row.slot, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) }
  company.products = stars ? [{ productId: 'viettel_dms', familyId: 'dms', vendorId: 'viettel', stars, equipped: true,
    purchasePaymentsVnd: Array.from({ length: stars }, () => 1), lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }] : []
  company.everOwnedActiveFamilies = stars ? ['dms'] : []
  const family = content.tech!.families.find(row => row.id === 'dms')!
  const features = family.kind === 'ACTIVE' ? family.stars.slice(0, stars).flatMap(row => row.features) : []
  return GetStateResponseSchema.parse({ state: {
    matchId: engine.matchId, contentVersion: engine.contentVersion, round: 10, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 1, weeks: 52,
    company: engine.companies[0], inventoryLots: engine.inventoryLots, purchaseOrders: engine.purchaseOrders, gtOrders: engine.gtOrders,
    receivables: engine.receivables, payables: engine.payables, ledgerBalances: engine.ledgerBalances[0],
    competitors: [{ companyId: 'rival', name: 'Đối thủ công khai', regionId: 'industrial', categoryId: 'C07', observedPrices: [], activeOutletCount: 1, marketShareBps: null }],
    tech: { company, vendors: [], features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) || features.includes(feature) })) },
  } }).state
}
function owner(): DmsState {
  return DmsStateSchema.parse({ companyId: state().company.id, salesAssignments: [{ regionId: 'industrial', headcount: 3 }], discounts: [{ outletId: scope.outletId, skuId: scope.skuId, discountBps: 120 }], expansions: [],
    regionPrices: [{ regionId: scope.regionId, skuId: scope.skuId, priceVnd: 17_000 }], targetSegment: 'PREMIUM',
    segmentPrices: [{ regionId: scope.regionId, skuId: scope.skuId, segment: 'BALANCED', priceVnd: 18_000 }],
    autoPrices: [{ regionId: scope.regionId, skuId: scope.skuId, enabled: true, priceBps: 10_100, minPriceVnd: 13_000, maxPriceVnd: 20_000 }],
    competitorRules: [{ regionId: scope.regionId, skuId: scope.skuId, rivalCompanyId: 'rival', enabled: true, priceBps: 9900, minPriceVnd: 12_000, maxPriceVnd: 19_000 }],
    autoExpand: { enabled: true, regionIds: ['industrial'], budgetVnd: 2_000_000 }, creditPolicies: [{ outletId: scope.outletId, creditLimitVnd: 30_000 }], campaigns: [], exclusives: [],
  })
}
type Input = Parameters<typeof dmsAdvancedProps>[0]
const input = (extra: Partial<Input> = {}): Input => ({ state: state(), content,
  draft: { commands: [], add: vi.fn(), undo: vi.fn(), clear: vi.fn(), status: 'idle' },
  sync: { preview: null, pending: false, error: null, rejected: [], onRetry: vi.fn() }, ...extra })
const render = (args: Input) => renderToStaticMarkup(<DmsAdvanced {...dmsAdvancedProps(args)} />)
const commands: DmsAdvancedCommand[] = [
  { type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: 'industrial', headcount: 7 }] },
  { type: 'SET_DISCOUNT', outletId: scope.outletId, skuId: scope.skuId, discountBps: 230 },
  { type: 'SET_REGION_PRICE', regionId: scope.regionId, skuId: scope.skuId, priceVnd: 15_000 },
  { type: 'SET_TARGET_SEGMENT', segment: 'PREMIUM' },
  { type: 'SET_SEGMENT_PRICE', regionId: scope.regionId, skuId: scope.skuId, segment: scope.segment, priceVnd: 16_000 },
  { type: 'SET_DMS_AUTO_PRICE', regionId: scope.regionId, skuId: scope.skuId, enabled: true, priceBps: 10_500, minPriceVnd: 11_000, maxPriceVnd: 16_000 },
  { type: 'SET_COMPETITOR_RULE', regionId: scope.regionId, skuId: scope.skuId, enabled: true, rivalCompanyId: 'rival', priceBps: 9800, minPriceVnd: 10_000, maxPriceVnd: 15_000 },
  { type: 'SET_DMS_AUTO_EXPAND', enabled: true, regionIds: ['industrial'], budgetVnd: 5_000_000 },
  { type: 'SIGN_DMS_EXCLUSIVE', exclusiveId: 'issued-exclusive', budgetVnd: 6_000_000 },
  { type: 'SET_DMS_CREDIT_POLICY', outletId: scope.outletId, creditLimitVnd: 20_000 },
  { type: 'RUN_PROMOTION', campaignId: 'issued-promotion', budgetVnd: 700_000 },
  { type: 'RUN_MARKETING', campaignId: 'issued-marketing', budgetVnd: 800_000 },
]
function formFor(command: DmsAdvancedCommand) {
  const form = new FormData()
  for (const [key, value] of Object.entries(command)) {
    if (key === 'assignments' && command.type === 'SET_SALES_ASSIGNMENT') command.assignments.forEach(row => form.set(`assignment:${row.regionId}`, String(row.headcount)))
    else if (key === 'regionIds' && command.type === 'SET_DMS_AUTO_EXPAND') command.regionIds.forEach(id => form.append(key, id))
    else form.set(key, value === null ? '' : String(value))
  }
  return form
}
afterEach(({ task }) => {
  vi.unstubAllGlobals()
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=10`)
})

it.each(commands)('builds the form payload and sends the exact validated shared-draft command: $type', expected => {
  const args = input()
  const initial = dmsAdvancedDefault(expected.type, args.state, content, null, scope)
  const payload = dmsAdvancedFormCommand(initial, formFor(expected))
  expect(payload).toEqual(CommandSchema.parse(expected))
  const p = dmsAdvancedProps(args)
  let submit: ((event: FormEvent<HTMLFormElement>) => void) | undefined
  function Capture() {
    const tree = DmsAdvancedForm({ initial, p })
    const form = Children.toArray(tree.props.children).find(node => isValidElement(node) && node.type === 'form')
    if (isValidElement<{ onSubmit: typeof submit }>(form)) submit = form.props.onSubmit
    return tree
  }
  renderToStaticMarkup(<Capture />)
  const data = formFor(expected)
  vi.stubGlobal('FormData', function () { return data })
  const preventDefault = vi.fn()
  expect(submit).toBeTypeOf('function')
  submit!({ preventDefault, currentTarget: {} as HTMLFormElement } as unknown as FormEvent<HTMLFormElement>)
  expect(preventDefault).toHaveBeenCalledOnce()
  expect(args.draft.add).toHaveBeenCalledExactlyOnceWith(expected)
  vi.unstubAllGlobals()
  const html = render(args)
  if (expected.type !== 'RUN_PROMOTION' && expected.type !== 'RUN_MARKETING') {
    expect(html).toContain(`data-dms-command="${expected.type}"`)
    expect(html).toContain(`Thêm vào nháp · ${DMS_ADVANCED_CONTROLS.find(row => row.type === expected.type)!.label}`)
  }
})
it.each([0, 1, 2, 3] as const)('renders each command only at its actual enabled tier: %i stars', stars => {
  const args = input({ state: state(stars) })
  const html = render(args)
  for (const spec of DMS_ADVANCED_CONTROLS) {
    if (spec.type !== 'RUN_PROMOTION' && spec.type !== 'RUN_MARKETING') expect(html.includes(`Thêm vào nháp · ${spec.label}`)).toBe(spec.stars <= stars)
    expect(dmsAdvancedProps(args).onCommand(commands.find(command => command.type === spec.type)!)).toBe(spec.stars <= stars)
  }
  expect((html.match(/tc-locked__chip/g) ?? []).length).toBe(DMS_ADVANCED_CONTROLS.filter(row => row.stars > stars && row.type !== 'RUN_PROMOTION' && row.type !== 'RUN_MARKETING').length)
})
it('S04 renders DMS 2★ campaign actions enabled and every 3★ control locked', () => {
  const args = input({ state: state(2) })
  const term = { id: 'offer-a', txId: 'tx-a', kind: 'PROMOTION' as const, regionId: args.state.company.regionId!, skuId: scope.skuId, segment: null, costVnd: 100, dailyProspects: 50, durationDays: 7 }
  args.content = PublicContentSchema.parse({ ...content, operations: { ...content.operations, dms: { expansionTerms: [], exclusiveTerms: [], campaignTerms: [term, { ...term, id: 'offer-b', txId: 'tx-b', kind: 'MARKETING' }] } } })
  const html = render(args)
  for (const spec of DMS_ADVANCED_CONTROLS.filter(row => row.stars === 3)) {
    const section = html.split(`data-dms-command="${spec.type}"`)[1]!.split('</section>')[0]!
    expect(section).toContain('Cần DMS 3★')
    expect(section).not.toContain('Thêm vào nháp ·')
  }
  for (const label of ['khuyến mãi', 'tiếp thị']) {
    const button = html.match(new RegExp(`<button[^>]*>Chạy · ${label}`))?.[0]
    expect(button).toBeDefined()
    expect(button).not.toContain('disabled')
  }
  expect(html).toContain('Thêm vào nháp · Giá theo khu')
  expect(html).toContain('Thêm vào nháp · Chiết khấu điểm bán')
  const screen = renderToStaticMarkup(<DmsScreen view={{ state: args.state }} content={args.content} companyId={args.state.company.id} draft={args.draft}
    report={null} focusClusterId={null} navigate={vi.fn()} refresh={vi.fn()} dmsAdvancedSync={args.sync} />)
  expect(screen).toContain('Chỉ số giá chung · cả ngành')
  expect(screen).toContain('Preset giá')
})

it('S05 renders retained commitments and suspended policies with downgrade price fallback', () => {
  const args = input({ state: state(1) })
  const saved = owner()
  saved.autoPrices![0]!.enabled = false
  saved.competitorRules![0]!.enabled = false
  saved.autoExpand!.enabled = false
  saved.campaigns = [{ id: 'campaign-retained', txId: 'campaign-tx', kind: 'PROMOTION', regionId: scope.regionId, skuId: scope.skuId, segment: null, costVnd: 100, dailyProspects: 1, durationDays: 20, committedDay: 60, endDay: 80 }]
  saved.exclusives = [{ id: 'exclusive-retained', txId: 'exclusive-tx', companyId: saved.companyId, outletId: scope.outletId, skuId: scope.skuId, costVnd: 200, durationDays: 20, committedDay: 60, endDay: 80 }]
  args.state = GetStateResponseSchema.parse({ state: { ...args.state, dms: DmsStateSchema.parse(saved) } }).state
  const html = render(args)
  expect(html).toContain('Chiến dịch đã cam kết')
  expect(html).toContain('Tạm dừng khi hạ sao')
  expect(html).toContain('exclusive-retained')
  expect(html).toContain('ngày 60–80')
  expect(html.match(/Thiết lập đã lưu được giữ lại nhưng không hoạt động/g)).toHaveLength(4)
  expect(html).toContain('nếu không dùng giá SKU khi DMS đang hoạt động, rồi giá chung')
  expect(html).toContain('đơn đã ký giữ giá đã ký')
})

it('renders scoped offers and adds the authoritative campaign command', () => {
  const args = input()
  const term = { id: 'offer-a', txId: 'tx-a', kind: 'PROMOTION' as const, regionId: args.state.company.regionId!, skuId: scope.skuId, segment: null, costVnd: 700_000, dailyProspects: 50, durationDays: 7 }
  args.content = { ...content, operations: { ...content.operations, dms: { expansionTerms: [], exclusiveTerms: [], campaignTerms: [term, { ...term, id: 'elsewhere', regionId: 'other' }] } } }
  args.state.company.cash = 1_000_000
  const p = dmsAdvancedProps(args)
  const html = render(args)
  expect(html).toContain('50 khách hàng tiềm năng/ngày')
  expect(html).toContain('700.000')
  expect(html).not.toContain('elsewhere')
  const tree = Campaigns({ p })
  const grid = Children.toArray(tree.props.children).find(node => isValidElement<{ className?: string }>(node) && node.props.className === 'tc-dms-advanced__grid')
  if (!isValidElement<{ children: React.ReactNode }>(grid)) throw new Error('missing campaign grid')
  const article = Children.toArray(grid.props.children)[0]
  if (!isValidElement<{ children: React.ReactNode }>(article)) throw new Error('missing campaign')
  const button = Children.toArray(article.props.children).find(node => isValidElement<{ onClick?: unknown }>(node) && typeof node.props.onClick === 'function')
  if (!isValidElement<{ onClick(): void }>(button)) throw new Error('missing action')
  button.props.onClick()
  expect(args.draft.add).toHaveBeenCalledWith({ type: 'RUN_PROMOTION', campaignId: term.id, budgetVnd: term.costVnd })
  args.draft.commands = [{ type: 'RUN_PROMOTION', campaignId: term.id, budgetVnd: term.costVnd }]
  expect(render(args)).toContain('Chiến dịch đã có trong bản nháp')
  args.draft.commands = []
  args.sync.preview = structuredClone(args.state)
  args.sync.preview.company.cash = 0
  expect(render(args)).toContain('Không đủ tiền mặt sau các lệnh nháp')
  args.sync.preview = null
  Object.assign(args.state, { dms: { ...owner(), targetSegment: 'PREMIUM', campaigns: [] } })
  expect(render(args)).toContain('Chưa có đề nghị chiến dịch')
  args.state.dms!.targetSegment = null
  args.state.dms!.campaigns = [{ ...term, committedDay: 60, endDay: 67 }]
  expect(render(args)).toContain('Chiến dịch đã mua')
  args.state = state(1)
  expect(render(args)).toContain('Cần DMS 2★ để chạy chiến dịch')
})

it('shows only own campaign status and dates, including suspension and expiry', () => {
  const args = input()
  const campaign = { id: 'own', txId: 'own-tx', kind: 'MARKETING' as const, regionId: scope.regionId, skuId: scope.skuId, segment: 'PREMIUM' as const, costVnd: 100, dailyProspects: 1, durationDays: 20, committedDay: 60, endDay: 80 }
  Object.assign(args.state, { dms: { ...owner(), campaigns: [campaign] } })
  expect(render(args)).toContain('Đang chạy')
  expect(render(args)).toContain('Bắt đầu ngày 60 · Kết thúc trước ngày 80')
  args.state.tech!.features.forEach(flag => { if (flag.feature === 'dms.marketing') flag.enabled = false })
  expect(render(args)).toContain('Tạm dừng khi hạ sao')
  args.state.round = 13
  expect(render(args)).toContain('Đã hết hạn')
})

it('uses feature flags, not product ownership or inferred stars, including suspended products', () => {
  const args = input()
  args.state.tech!.features.forEach(flag => { if (flag.feature.startsWith('dms.') && flag.feature !== 'dms.basic') flag.enabled = false })
  expect(render(args)).not.toContain('Thêm vào nháp ·')
  commands.forEach(command => expect(dmsAdvancedProps(args).onCommand(command)).toBe(false))
  args.state.tech!.company.products[0]!.suspendedFromWeek = 10
  expect(render(args)).toContain('Cần DMS 3★')
})
it('takes validated owner DTO values from preview, preserving zero and false and not mutating state', () => {
  const args = input()
  const base = Object.assign(args.state, { dms: owner() })
  const preview = structuredClone(base)
  preview.dms.autoPrices![0]!.enabled = false
  preview.dms.discounts[0]!.discountBps = 0
  preview.company.cash = 0
  args.sync.preview = preview
  const before = structuredClone(base)
  const p = dmsAdvancedProps(args)
  expect(p.state.company.cash).toBe(0)
  expect(p.owner).toEqual(preview.dms)
  const defaults = DMS_ADVANCED_CONTROLS.map(spec => dmsAdvancedDefault(spec.type, p.state, content, p.owner, scope))
  expect(defaults).toContainEqual({ type: 'SET_SALES_ASSIGNMENT', assignments: [{ regionId: scope.regionId, headcount: 3 }] })
  expect(defaults).toContainEqual({ type: 'SET_DISCOUNT', outletId: scope.outletId, skuId: scope.skuId, discountBps: 0 })
  expect(defaults).toContainEqual({ type: 'SET_REGION_PRICE', regionId: scope.regionId, skuId: scope.skuId, priceVnd: 17_000 })
  expect(defaults).toContainEqual({ type: 'SET_TARGET_SEGMENT', segment: 'PREMIUM' })
  expect(defaults).toContainEqual({ type: 'SET_SEGMENT_PRICE', regionId: scope.regionId, skuId: scope.skuId, segment: 'BALANCED', priceVnd: 18_000 })
  expect(defaults).toContainEqual({ type: 'SET_DMS_AUTO_PRICE', ...preview.dms.autoPrices![0] })
  expect(defaults).toContainEqual({ type: 'SET_COMPETITOR_RULE', ...preview.dms.competitorRules![0] })
  expect(defaults).toContainEqual({ type: 'SET_DMS_AUTO_EXPAND', ...preview.dms.autoExpand })
  expect(defaults).toContainEqual({ type: 'SET_DMS_CREDIT_POLICY', ...preview.dms.creditPolicies![0] })
  expect(base).toEqual(before)
  expect(render(args)).not.toContain('Máy chủ chưa gửi trạng thái DMS')
})
it('names missing slices and offers honestly, defaults automation off, and creates no fictional economics', () => {
  const args = input()
  const html = render(args)
  expect(html).toContain('Máy chủ chưa gửi trạng thái DMS')
  expect(html).toContain('Chưa có danh mục đề nghị công khai')
  expect(html).toContain('Chưa có lệnh DMS nâng cao')
  expect(html).not.toMatch(/Viettel|VNPT|MISA|cohortId|demandOriginId/)
  expect(dmsAdvancedDefault('SET_DMS_AUTO_PRICE', args.state, content, null, scope)).toMatchObject({ enabled: false, priceBps: 10_000, minPriceVnd: 0, maxPriceVnd: 0 })
  expect(dmsAdvancedDefault('RUN_MARKETING', args.state, content, null, scope)).toEqual({ type: 'RUN_MARKETING', campaignId: '', budgetVnd: 0 })
})
it.each(['pending', 'locked', 'error', 'ready', 'phase'] as const)('blocks paid commands while %s; errored draft can still undo and retry', kind => {
  const args = input()
  args.draft.commands = commands
  if (kind === 'pending') args.sync.pending = true
  if (kind === 'locked') args.sync.lockedReason = 'Đã chốt nháp'
  if (kind === 'error') args.sync.error = 'Mất kết nối DMS'
  if (kind === 'ready') args.state.room = { matchId: args.state.matchId, status: 'ACTIVE', isHost: false, seats: [{ name: 'Bạn', you: true, ready: true, connected: true }] }
  if (kind === 'phase') { args.state.phase = 'LOCKED'; args.state.phaseDeadline = null }
  const p = dmsAdvancedProps(args)
  commands.forEach(command => expect(p.onCommand(command)).toBe(false))
  expect(args.draft.add).not.toHaveBeenCalled()
  p.onUndo()
  expect(args.draft.undo).toHaveBeenCalledTimes(kind === 'error' ? 1 : 0)
  const html = render(args)
  expect(html).toContain('<fieldset disabled=""')
  if (kind === 'error') { expect(html).toContain('Mất kết nối DMS'); p.onRetry(); expect(args.sync.onRetry).toHaveBeenCalledOnce() }
  if (kind === 'pending') expect(html).toContain('Đang kiểm tra bản nháp DMS')
})
it('renders inline server rejections under the right command, including repeated rejects, and no other family', () => {
  const args = input()
  args.sync.rejected = [{ command: commands[1]!, reason: 'Chiết khấu vượt mức' }, { command: commands[1]!, reason: 'Điểm bán không hợp lệ' }, { command: { type: 'HIRE', role: 'sales', count: 1 }, reason: 'PRIVATE OTHER SCREEN' }]
  args.draft.commands = [commands[1]!, commands[1]!]
  const p = dmsAdvancedProps(args)
  expect(p.rejections).toHaveLength(2)
  expect(p.drafts).toHaveLength(2)
  const html = render(args)
  expect(html).toContain('Chiết khấu vượt mức')
  expect(html).toContain('Điểm bán không hợp lệ')
  expect(html).not.toContain('PRIVATE OTHER SCREEN')
  expect(html.match(/role="alert"/g)).toHaveLength(2)
})
it.each(['foreign-owner', 'invalid-owner', 'foreign-preview', 'stale-preview'] as const)('rejects %s instead of displaying or editing another scope', kind => {
  const args = input()
  if (kind === 'foreign-owner') Object.assign(args.state, { dms: { ...owner(), companyId: 'foreign' } })
  if (kind === 'invalid-owner') Object.assign(args.state, { dms: { ...owner(), discounts: 'bad' } })
  if (kind === 'foreign-preview' || kind === 'stale-preview') {
    args.sync.preview = structuredClone(args.state)
    if (kind === 'foreign-preview') args.sync.preview.company.id = 'foreign'
    else args.sync.preview.round = 9
  }
  const p = dmsAdvancedProps(args)
  expect(p.error).toBeTruthy()
  expect(p.owner).toBeNull()
  expect(p.onCommand(commands[1])).toBe(false)
})
it('rejects fractional/unsafe money, blank fields, duplicate regions, reversed bounds, unrelated and unknown commands', () => {
  const args = input()
  const initial = dmsAdvancedDefault('SET_DMS_AUTO_PRICE', args.state, content, null, scope)
  for (const values of [{ minPriceVnd: '2', maxPriceVnd: '1' }, { minPriceVnd: '1.5' }, { minPriceVnd: '' }, { maxPriceVnd: '9007199254740992' }]) {
    const form = formFor(initial)
    Object.entries(values).forEach(([key, value]) => form.set(key, value))
    expect(() => dmsAdvancedFormCommand(initial, form)).toThrow()
  }
  const p = dmsAdvancedProps(args)
  for (const command of [{ ...commands[1], discountBps: 10_001 }, { ...commands[7], regionIds: ['industrial', 'industrial'] }, { type: 'HIRE', role: 'sales', count: 1 }, { type: 'BOGUS' }]) expect(p.onCommand(command)).toBe(false)
  expect(args.draft.add).not.toHaveBeenCalled()
})
it('handles null target segments, empty selections, and full mixed drafts', () => {
  const args = input()
  expect(dmsAdvancedFormCommand({ type: 'SET_TARGET_SEGMENT', segment: 'BUDGET' }, formFor({ type: 'SET_TARGET_SEGMENT', segment: null }))).toEqual({ type: 'SET_TARGET_SEGMENT', segment: null })
  args.content = { ...content, skus: [], outlets: [], regions: [] }
  const html = render(args)
  expect(html).toContain('Chưa có SKU trong ngành')
  expect(html).toContain('Chưa có dữ liệu')
  const expand = dmsAdvancedDefault('SET_DMS_AUTO_EXPAND', args.state, args.content, null, { ...scope, regionId: '' })
  expect(() => dmsAdvancedFormCommand(expand, new FormData())).toThrow()
  args.draft.commands = Array.from({ length: 50 }, () => ({ type: 'SET_PRICE_INDEX', indexBps: 10_000 }))
  expect(dmsAdvancedProps(args).onCommand(commands[0])).toBe(false)
  expect(render(args)).toContain('Bản nháp đã đủ 50 lệnh.')
})
it('does not offer a no-op undo after restoring a draft without history', () => {
  const args = input()
  args.draft = { ...args.draft, commands: [commands[0]!], canUndo: false }
  const p = dmsAdvancedProps(args)
  expect(p.canUndo).toBe(false)
  p.onUndo()
  expect(args.draft.undo).not.toHaveBeenCalled()
})
it('uses the shared history for mixed-family undo without clearing other screens', () => {
  const args = input()
  const all: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: 10_500 }, commands[1]!, { type: 'PLACE_PO', supplierId: 'supplier', skuId: scope.skuId, qty: 1 }, commands[11]!]
  let current = all.reduce((s, command) => reduceDraft(s, { type: 'add', command }), { commands: [] as Command[], history: [] as Command[][], idempotencyKey: 'initial' })
  expect(current.commands).toEqual(all)
  args.draft.commands = current.commands
  args.draft.undo = () => { current = reduceDraft(current, { type: 'undo' }) }
  dmsAdvancedProps(args).onUndo()
  expect(current.commands).toEqual(all.slice(0, -1))
  expect(args.draft.clear).not.toHaveBeenCalled()
})
it('mounts on real Beta DMS and keeps legacy M1 markup unchanged with or without the optional sync', () => {
  const args = input()
  const props = { view: { state: args.state }, content, companyId: args.state.company.id, draft: args.draft,
    report: null, focusClusterId: null, navigate: vi.fn(), refresh: vi.fn() }
  expect(renderToStaticMarkup(<DmsScreen {...props} dmsAdvancedSync={args.sync} />)).toContain('DMS nâng cao · 1–3★')
  expect(renderToStaticMarkup(<DmsScreen {...props} />)).toContain('Chưa kết nối kiểm tra nháp DMS nâng cao')
  delete args.state.tech
  const baseline = renderToStaticMarkup(<DmsScreen {...props} />)
  expect(baseline).not.toContain('DMS nâng cao')
  expect(renderToStaticMarkup(<DmsScreen {...props} dmsAdvancedSync={args.sync} />)).toBe(baseline)
  expect(baseline).toContain('Chỉ số giá chung · cả ngành')
  expect(baseline).toContain('Cần DMS 1★')
})
