import { Children, isValidElement, type ReactNode, type KeyboardEvent } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { CommandSchema, GetStateResponseSchema, PublicContentSchema, SectorOwnerViewSchema, WeeklyReportSchema,
  fixtureBetaContent, fixtureBetaMatchState, type Command, type SectorSwitchQuote } from '@tc/contracts'
import { sectorSwitchProps } from '../src/api/sector-switch.ts'
import SectorSwitchScreen, { SectorSwitchDialog, SectorSwitchStatus } from '../src/screens/sector-switch/index.tsx'
import { sectorImpact, sectorReportNews, sectorTargets, simulationDate } from '../src/screens/sector-switch/selectors.ts'
import { reduceDraft } from '../src/api/draft.ts'

const { cohorts: _cohorts, market: _market, onlineReach: _reach, events: _events, eventRules: _eventRules, ...publicData } = fixtureBetaContent
const content = PublicContentSchema.parse({ ...publicData,
  categories: [...publicData.categories, { id: 'C01', name: 'Nước uống đóng chai', standardUnit: 'gói', storage: 'ambient' },
    { id: 'C06', name: 'Sữa chua, sữa lên men', standardUnit: 'gói', storage: 'chilled' }],
  sector: { ...publicData.sector, profiles: [...publicData.sector!.profiles,
    { categoryId: 'C01', storageGroupId: 'ambient', outletNetworkId: 'gt', primaryBuyerGroupId: 'workers' },
    { categoryId: 'C06', storageGroupId: 'chilled', outletNetworkId: 'gt', primaryBuyerGroupId: 'workers' }] },
})
// Shared-union fixture from contracts/test/beta-freeze.test.ts; no client prices or region in this payload.
const command = CommandSchema.parse({ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' })
const quote: SectorSwitchQuote = { fromCategoryId: 'C07', toCategoryId: 'C01', kind: 'NEAR', switchFeeVnd: 12_000_000,
  refitVnd: 0, storageVnd: 0, openingStockVnd: 1_000_000, twoWeekOperatingVnd: 2_000_000,
  twoWeekCashRequiredVnd: 15_000_000, readyDay: 8, blockers: [] }
function state() {
  const engine = structuredClone(fixtureBetaMatchState)
  return GetStateResponseSchema.parse({ state: {
    matchId: engine.matchId, contentVersion: engine.contentVersion, round: 1, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 1, weeks: 52,
    company: engine.companies[0], inventoryLots: engine.inventoryLots, purchaseOrders: engine.purchaseOrders, gtOrders: engine.gtOrders,
    receivables: engine.receivables, payables: engine.payables, ledgerBalances: engine.ledgerBalances[0],
    competitors: [{ companyId: 'rival', name: 'Đối thủ công khai', regionId: 'industrial', categoryId: 'C01', observedPrices: [], activeOutletCount: 3, marketShareBps: null }],
    sector: { matchId: engine.matchId, companyId: engine.companies[0]!.id, day: 1, sector: engine.sectorState!.companies[0], quotes: [quote] },
  } }).state
}
type Input = Parameters<typeof sectorSwitchProps>[0]
function input(): Input {
  return { state: state(), content: structuredClone(content), onStay: vi.fn(), draft: { commands: [], add: vi.fn(), undo: vi.fn(), clear: vi.fn(), status: 'idle' },
    sync: { preview: null, pending: false, error: null, rejected: [], onRetry: vi.fn() } }
}
const render = (args: Input) => renderToStaticMarkup(<SectorSwitchScreen {...sectorSwitchProps(args)} />)
const dialogHtml = (args: Input, targetId = 'C01') => renderToStaticMarkup(<SectorSwitchDialog p={sectorSwitchProps(args)} targetId={targetId} onClose={vi.fn()} />)
function project(args: Input, day = 4) {
  args.state.sector!.day = day
  args.state.sector!.sector.activeProject = { id: 'own-project', fromCategoryId: 'C07', toCategoryId: 'C01', kind: 'NEAR', committedDay: 1, readyDay: 8, chargedFeeVnd: 12_000_000, initialRecognitionBps: 5000 }
  args.state.sector!.quotes = [{ ...quote, readyDay: day + 7, blockers: ['PROJECT_IN_PROGRESS'] }]
}
function report(args: Input) {
  return WeeklyReportSchema.parse({ matchId: args.state.matchId, companyId: args.state.company.id, round: 1,
    kpi: { cash: 10, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [],
    marketNews: [{ kind: 'EVENT', id: `sector_status_${args.state.company.id}_w1`, name: 'Chuyển ngành', text: 'Đang chuẩn bị C07 → C01; sớm nhất ngày 8; đã trả 12000000 VND.', regionIds: ['industrial'], categoryIds: ['C07', 'C01'], weeksLeft: 1 },
      { kind: 'WARNING', id: `sector_warning_${args.state.company.id}_w1`, name: 'Lưu ý chuyển ngành', text: 'Thời gian còn lại có thể không đủ hoàn vốn.', regionIds: ['industrial'], categoryIds: ['C07'], weeksLeft: 0 },
      { kind: 'EVENT', id: 'sector_status_rival_w1', name: 'PRIVATE RIVAL', text: 'PRIVATE COSTS', regionIds: [], categoryIds: [], weeksLeft: 0 }],
  })
}
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=1`) })

it('adds the exact contract-fixture payload at the end of the mixed ordered draft', () => {
  const args = input()
  const before: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: 10_500 }, { type: 'PLACE_PO', supplierId: 'supplier', skuId: 'noodle_cup', qty: 1 }]
  let shared = before.reduce((s, cmd) => reduceDraft(s, { type: 'add', command: cmd }), { commands: [] as Command[], history: [] as Command[][], idempotencyKey: 'initial' })
  args.draft.commands = shared.commands
  args.draft.add = vi.fn(cmd => { shared = reduceDraft(shared, { type: 'add', command: cmd }) })
  expect(sectorSwitchProps(args).onCommand(command)).toBe(true)
  expect(args.draft.add).toHaveBeenCalledExactlyOnceWith({ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' })
  expect(shared.commands).toEqual([...before, command])
  args.draft.commands = shared.commands
  args.draft.undo = () => { shared = reduceDraft(shared, { type: 'undo' }) }
  sectorSwitchProps(args).onUndo()
  expect(shared.commands).toEqual(before)
  expect(args.draft.clear).not.toHaveBeenCalled()
})
it('confirmation and Escape handlers use the shared draft and preserve cancel semantics', () => {
  const args = input()
  const onClose = vi.fn()
  let confirm: (() => void) | undefined
  let onKeyDown: ((event: KeyboardEvent<HTMLDivElement>) => void) | undefined
  function walk(node: ReactNode) {
    Children.forEach(node, child => {
      if (!isValidElement<{ children?: ReactNode; onClick?: () => void; onKeyDown?: typeof onKeyDown; role?: string }>(child)) return
      if (child.props.role === 'dialog') onKeyDown = child.props.onKeyDown
      const text = Children.toArray(child.props.children).filter(value => typeof value === 'string').join('')
      if (text.includes('Đưa vào kế hoạch')) confirm = child.props.onClick
      walk(child.props.children)
    })
  }
  function Capture() { const tree = SectorSwitchDialog({ p: sectorSwitchProps(args), targetId: 'C01', onClose }); walk(tree); return tree }
  renderToStaticMarkup(<Capture />)
  const event = { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() } as unknown as KeyboardEvent<HTMLDivElement>
  onKeyDown!(event)
  expect(onClose).toHaveBeenCalledOnce()
  expect(args.draft.add).not.toHaveBeenCalled()
  expect(event.preventDefault).toHaveBeenCalledOnce()
  confirm!()
  expect(args.draft.add).toHaveBeenCalledExactlyOnceWith(command)
  expect(onClose).toHaveBeenCalledTimes(2)
})
it('renders server numbers, cost buckets, retained assets and public storage facts without invented payback', () => {
  const args = input()
  const html = render(args)
  expect(html).toContain('Nước uống đóng chai')
  expect(html).toContain('15 tr trong 2 tuần')
  expect(html).toContain('Chuyển gần · 12 tr · 7 ngày')
  expect(html).toContain('Tín hiệu đối thủ công khai')
  const details = dialogHtml(args)
  for (const text of ['Chi phí và vốn cần', 'Tái bố trí, thiết bị', 'Bảo quản (dự toán)', 'Vận hành 2 tuần', 'Thời gian không bán ngành mới', 'Tồn kho cũ', 'Đơn đặt hàng (PO)', 'Công nợ và phải thu', 'Điểm bán, kho, đại lý', 'Nhân sự', 'Công nghệ và sao', 'Uy tín với người mua', 'ngày 8 · tuần 2', 'Không có tùy chọn mua tủ trong Beta', 'chưa cung cấp dự báo']) expect(details).toContain(text)
  expect(details).not.toMatch(/83,3|49,4|17 tuần|Viettel|VNPT|MISA/)
  expect(sectorImpact(args.state, args.content, args.state.sector!)).toMatchObject({ outlets: args.state.company.partnerOutletIds.length, purchaseOrders: args.state.purchaseOrders.length })
  expect(simulationDate(8)).toBe('ngày 8 · tuần 2')
})
it('sector off emits no markup or action, even with unrelated sync errors or a preview from Beta', () => {
  const args = input()
  args.sync.preview = structuredClone(args.state)
  delete args.state.sector
  args.sync.error = 'unrelated technology error'
  args.draft.status = 'error'
  expect(render(args)).toBe('')
  expect(sectorSwitchProps(args).onCommand(command)).toBe(false)
  expect(args.draft.add).not.toHaveBeenCalled()
})
it.each(['pending', 'saving', 'error', 'conflict', 'ready', 'phase', 'shell-lock'] as const)('renders and gates %s while retaining safe retry/undo', kind => {
  const args = input()
  if (kind === 'pending') args.sync.pending = true
  if (kind === 'saving') args.draft.status = 'saving'
  if (kind === 'error') args.sync.error = 'Mất kết nối ERP'
  if (kind === 'conflict') args.draft.status = 'conflict'
  if (kind === 'ready') args.state.room = { matchId: args.state.matchId, status: 'ACTIVE', isHost: false, seats: [{ name: 'Bạn', you: true, ready: true, connected: true }] }
  if (kind === 'phase') { args.state.phase = 'LOCKED'; args.state.phaseDeadline = null }
  if (kind === 'shell-lock') args.sync.lockedReason = 'Đã Sẵn sàng trên máy này'
  const p = sectorSwitchProps(args)
  expect(p.onCommand(command)).toBe(false)
  expect(dialogHtml(args)).toContain('aria-disabled="true"')
  if (kind === 'pending' || kind === 'saving') expect(render(args)).toContain('Đang tính dự toán')
  if (kind === 'error' || kind === 'conflict') { expect(render(args)).toContain('Thử lại'); p.onRetry(); expect(args.sync.onRetry).toHaveBeenCalledOnce() }
  args.draft.commands = [command]
  sectorSwitchProps(args).onUndo()
  expect(args.draft.undo).toHaveBeenCalledTimes(kind === 'error' || kind === 'conflict' ? 1 : 0)
})
it('shows cooldown as a textual reason and disables confirmation', () => {
  const args = input()
  args.state.sector!.day = 15
  args.state.sector!.sector.lastCompletedDay = 8
  args.state.sector!.quotes = [{ ...quote, readyDay: 22, blockers: ['COOLDOWN'] }]
  expect(SectorOwnerViewSchema.safeParse(args.state.sector).success).toBe(true)
  expect(dialogHtml(args)).toContain('Chuyển lại được từ ngày 22 · tuần 4')
  expect(dialogHtml(args)).toContain('Chưa thể chuyển ngành')
  expect(sectorSwitchProps(args).onCommand(command)).toBe(false)
})
it('treats a two-week cash shortfall as the T256 warning, not a client-side fee rejection', () => {
  const args = input()
  args.state.company.cash = 13_000_000
  args.state.sector!.quotes[0]!.blockers = ['INSUFFICIENT_CASH']
  expect(dialogHtml(args)).toContain('Đây là cảnh báo, không tự chặn')
  expect(sectorSwitchProps(args).onCommand(command)).toBe(true)
})
it('does not turn public region capability into a relocation command or a fabricated quote', () => {
  const args = input()
  const target = sectorTargets(args.content, args.state.company.regionId, args.state.sector!).find(row => row.category.id === 'C06')!
  expect(target.quote).toBeNull()
  expect(target.reason).toContain('chưa có hạ tầng')
  expect(dialogHtml(args, 'C06')).toContain('aria-disabled="true"')
  expect(sectorSwitchProps(args).onCommand({ type: 'SWITCH_SECTOR', targetCategoryId: 'C06' })).toBe(false)
  args.state.sector!.quotes = []
  expect(render(args)).toContain('Máy chủ chưa cấp dự toán')
  args.content.sector!.profiles = args.content.sector!.profiles.slice(0, 1)
  expect(render(args)).toContain('Chưa có ngành đích')
})
it.each([4, 8, 11])('shows the private preparation dates, paid fee and delayed readiness on day %i', day => {
  const args = input()
  project(args, day)
  const html = renderToStaticMarkup(<SectorSwitchStatus {...sectorSwitchProps(args)} />)
  expect(html).toContain('Đang chuyển ngành')
  expect(html).toContain('ngày 1 · tuần 1')
  expect(html).toContain('ngày 8 · tuần 2')
  expect(html).toContain('12 tr')
  expect(html).toContain('role="meter"')
  if (day >= 8) expect(html).toContain('đang chờ máy chủ xác nhận')
  expect(sectorSwitchProps(args).onCommand(command)).toBe(false)
})
it('uses only scoped report news, including completion and late/cash warnings, not rival transitions', () => {
  const args = input()
  args.state.phase = 'REPORT'; args.state.phaseDeadline = null
  args.report = report(args)
  expect(sectorReportNews(args.report)).toHaveLength(2)
  const html = renderToStaticMarkup(<SectorSwitchStatus {...sectorSwitchProps(args)} />)
  expect(html).toContain('Báo cáo tuần 1 · Chuyển ngành')
  expect(html).toContain('đã trả 12000000 VND')
  expect(html).toContain('không đủ hoàn vốn')
  expect(html).not.toContain('PRIVATE')
  args.report.companyId = 'foreign'
  expect(sectorSwitchProps(args).report).toBeNull()
  args.report = report(args); args.report.round = 2
  expect(sectorSwitchProps(args).report).toBeNull()
  args.state.sector!.sector.lastCompletedDay = 1
  args.state.sector!.quotes = []
  expect(renderToStaticMarkup(<SectorSwitchStatus {...sectorSwitchProps(args)} />)).toContain('Đã hoàn tất chuyển ngành')
})
it('displays stale server rejections verbatim and escaped alongside the right target', () => {
  const args = input()
  args.sync.rejected = [{ command, reason: 'Quote expired <script>not executable</script>' }, { command, reason: 'Shared cash reserved by payroll' },
    { command: { type: 'HIRE', role: 'sales', count: 1 }, reason: 'UNRELATED PRIVATE ERROR' }]
  const html = dialogHtml(args)
  expect(html).toContain('Quote expired &lt;script&gt;not executable&lt;/script&gt;')
  expect(html).toContain('Shared cash reserved by payroll')
  expect(html).not.toContain('UNRELATED PRIVATE ERROR')
  expect(html.match(/role="alert"/g)).toHaveLength(2)
  expect(html).not.toContain('đã tự cập nhật phí')
})
it.each(['foreign-owner', 'foreign-match', 'malformed', 'foreign-preview', 'stale-preview', 'missing-preview-sector'] as const)('fails closed for %s', kind => {
  const args = input()
  if (kind === 'foreign-owner') args.state.sector!.companyId = 'foreign'
  if (kind === 'foreign-match') args.state.sector!.matchId = 'foreign'
  if (kind === 'malformed') args.state.sector!.quotes[0]!.twoWeekCashRequiredVnd = 1
  if (kind.includes('preview')) {
    args.sync.preview = structuredClone(args.state)
    if (kind === 'foreign-preview') args.sync.preview.company.id = 'foreign'
    if (kind === 'stale-preview') args.sync.preview.version = 0
    if (kind === 'missing-preview-sector') delete args.sync.preview.sector
  }
  const p = sectorSwitchProps(args)
  expect(p.owner).toBeNull()
  expect(p.error).toBeTruthy()
  expect(p.onCommand(command)).toBe(false)
})
it('uses a fresh server quote, without recomputing it from company cash or content fees', () => {
  const args = input()
  args.sync.preview = structuredClone(args.state)
  args.sync.preview.sector!.quotes[0] = { ...quote, refitVnd: 3_000_000, twoWeekCashRequiredVnd: 18_000_000 }
  args.sync.preview.company.cash = 0
  expect(render(args)).toContain('18 tr trong 2 tuần')
  expect(dialogHtml(args)).toContain('0đ')
  expect(sectorSwitchProps(args).onCommand(command)).toBe(true)
  expect(args.state.sector!.quotes[0]).toEqual(quote)
})
it('rejects client economics, region changes, unrelated commands, duplicates and full drafts', () => {
  const args = input()
  for (const invalid of [{ ...command, feeVnd: 0 }, { ...command, regionId: 'industrial' }, { ...command, targetCategoryId: 'missing' }, { type: 'HIRE', role: 'sales', count: 1 }, { type: 'CANCEL_SWITCH' }]) expect(sectorSwitchProps(args).onCommand(invalid)).toBe(false)
  args.draft.commands = [command]
  expect(sectorSwitchProps(args).onCommand(command)).toBe(false)
  args.draft.commands = Array.from({ length: 50 }, () => ({ type: 'SET_PRICE_INDEX', indexBps: 10_000 }))
  expect(sectorSwitchProps(args).onCommand(command)).toBe(false)
  expect(render(args)).toContain('Bản nháp đã đủ 50 lệnh')
})
it('undo follows global history even after another screen changes and respects restored drafts', () => {
  const args = input()
  const commands: Command[] = [command, { type: 'HIRE', role: 'sales', count: 1 }]
  let current = commands.reduce((s, cmd) => reduceDraft(s, { type: 'add', command: cmd }), { commands: [] as Command[], history: [] as Command[][], idempotencyKey: 'initial' })
  args.draft.commands = current.commands
  args.draft.undo = () => { current = reduceDraft(current, { type: 'undo' }) }
  expect(render(args)).toContain('Hoàn tác thay đổi cuối')
  sectorSwitchProps(args).onUndo()
  expect(current.commands).toEqual([command])
  args.draft = { ...args.draft, canUndo: false, undo: vi.fn() }
  sectorSwitchProps(args).onUndo()
  expect(args.draft.undo).not.toHaveBeenCalled()
})
it('warns rather than blocks when earliest readiness is beyond the end of the match', () => {
  const args = input()
  args.state.round = 52; args.state.sector!.day = 358
  args.state.sector!.quotes = [{ ...quote, kind: 'FAR', readyDay: 372 }]
  expect(dialogHtml(args)).toContain('Chuyển muộn: ngày sẵn sàng sớm nhất đã qua cuối trận')
  expect(sectorSwitchProps(args).onCommand(command)).toBe(true)
})
it('keeps oversized aggregate obligations out of unsafe number arithmetic', () => {
  const args = input()
  args.state.payables = [1, 2].map(id => ({ id: `ap_${id}`, companyId: args.state.company.id, supplierId: 'supplier', purchaseOrderId: `po_${id}`, amountVnd: Number.MAX_SAFE_INTEGER, outstandingVnd: Number.MAX_SAFE_INTEGER, dueDay: 7 }))
  expect(sectorImpact(args.state, args.content, args.state.sector!).payableVnd).toBeNull()
  expect(dialogHtml(args)).toContain('Vượt giới hạn hiển thị')
})
it('does not invent a cooldown completion date when the server supplies only a blocker', () => {
  const args = input()
  args.state.sector!.quotes[0]!.blockers = ['COOLDOWN']
  expect(dialogHtml(args)).toContain('Máy chủ đang chặn chuyển lại trong thời gian chờ 14 ngày')
  expect(dialogHtml(args)).not.toContain('Chuyển lại được từ ngày 14')
})
it('keeps the non-modal dialog in the app grid, with named native radios, focus return and narrow-screen sticky actions', () => {
  const args = input()
  const html = dialogHtml(args)
  expect(html).toContain('role="dialog" aria-modal="false" aria-labelledby=')
  expect(html).toContain('tabindex="-1"')
  expect(html).toContain('aria-describedby=')
  expect(html).toContain('Đóng hộp thoại')
  expect(render(args)).toContain('role="radiogroup" aria-label="Chọn ngành đích"')
  const css = readFileSync(new URL('../src/screens/sector-switch/styles.css', import.meta.url), 'utf8')
  expect(css).toContain('grid-row: 3; grid-column: 1;')
  expect(css).toContain('@container tc (max-width: 767px)')
  expect(css).toContain('min-height: var(--tc-touch)')
  expect(css).toContain('overflow: auto;')
})
