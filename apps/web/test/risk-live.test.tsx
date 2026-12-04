import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { CommandSchema, fixtureBetaContent, fixtureBetaMatchState, GetStateResponseSchema, PublicContentSchema, RiskOwnerProjectionSchema, type Command, type RiskCommand } from '@tc/contracts'
import { riskProps } from '../src/api/risk.ts'
import { reduceDraft } from '../src/api/draft.ts'
import RiskMatch from '../src/screens/risk/RiskMatch.tsx'
import RiskScreen from '../src/screens/risk/index.tsx'
import { riskContentFixture, riskOwnerFixture } from '../src/screens/risk/fixtures.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
const { cohorts: _cohorts, market: _market, events: _events, eventRules: _rules, onlineReach: _reach, ...publicData } = fixtureBetaContent
const content = PublicContentSchema.parse({ ...publicData, risk: riskContentFixture })
const companyId = fixtureBetaMatchState.companies[0]!.id
export function liveRiskOwner() {
  const engine = fixtureBetaMatchState
  const risk = RiskOwnerProjectionSchema.parse(JSON.parse(JSON.stringify(riskOwnerFixture()).replaceAll('company-me', companyId)))
  risk.targets.push(
    { companyId: 'shielded', defenseBand: 'thin', exposures: ['d2c_web'], insolvent: false, shieldThroughRound: 12 },
    { companyId: 'unexposed', defenseBand: 'medium', exposures: [], insolvent: false, shieldThroughRound: 0 },
    { companyId: 'insolvent', defenseBand: 'thick', exposures: ['d2c_web'], insolvent: true, shieldThroughRound: 0 },
  )
  return GetStateResponseSchema.parse({ state: {
    matchId: engine.matchId, contentVersion: engine.contentVersion, round: 10, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 1, weeks: 52,
    company: { ...engine.companies[0], cash: 180_000_000 },
    competitors: risk.targets.map(row => ({ companyId: row.companyId, name: ['shielded', 'unexposed', 'insolvent'].includes(row.companyId) ? `HIDDEN ${row.companyId}` : `Public ${row.companyId}`, regionId: 'industrial', categoryId: 'C07', observedPrices: [], activeOutletCount: 12, marketShareBps: null })),
    inventoryLots: engine.inventoryLots, purchaseOrders: engine.purchaseOrders, gtOrders: engine.gtOrders, receivables: engine.receivables, payables: engine.payables,
    ledgerBalances: engine.ledgerBalances[0], risk,
  } }).state
}
function input() {
  return { state: liveRiskOwner(), content,
    draft: { commands: [] as Command[], add: vi.fn(), remove: vi.fn(), undo: vi.fn(), canUndo: true, clear: vi.fn(), replace: vi.fn(), status: 'idle' as const, save: vi.fn(), markCommitted: vi.fn() },
    sync: { state: null as ReturnType<typeof liveRiskOwner> | null, pending: false, error: null as string | null, rejected: [] as Array<{ command: Command; reason: string }> },
    lockedReason: undefined as string | undefined, onBack: vi.fn(), onRetry: vi.fn(), onOpenChannels: vi.fn(), onOpenTech: vi.fn(),
  }
}
const html = (args: ReturnType<typeof input>) => renderHooks(() => renderToStaticMarkup(<RiskMatch {...args} />))
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=10`); resetHooks() })

it('does not forward channel navigation without owner channel state, even if a caller supplies it', () => {
  const args = input()
  expect(args.state.channels).toBeUndefined()
  expect(RiskMatch(args).props.children[0].props.onOpenChannels).toBeUndefined()
  expect(RiskMatch({ ...args, onOpenChannels: undefined }).props.children[0].props.onOpenChannels).toBeUndefined()
})
it('mounts a contract-built DTO without fixture labels, private economics or fabricated opponent facts', () => {
  const args = input(); const before = structuredClone(args.state)
  const result = html(args)
  expect(result).toContain('Phòng thủ của bạn'); expect(result).toContain('Anti-DDoS'); expect(result).toContain('EDR')
  expect(result).toContain('Trang bị phòng thủ · Cửa hàng công nghệ')
  expect(result).not.toMatch(/Minh Phát|Khánh Vy|70% → 49%|Chợ Mạng Sen thay đổi|HIDDEN|NPC/)
  expect(args.state).toEqual(before)
  const p = riskProps(args).props
  expect(p.ownDefenseBand).toBeUndefined()
  expect(p.incidentDetails).toBeUndefined()
  expect(p.targetOptions.web_break?.targets.map(row => row.companyId)).toEqual(['rival-a', 'rival-c'])
  expect(p.targetOptions.web_break?.hiddenCount).toBe(5)
})
it.each(['incidents', 'insurance', 'report'] as const)('renders populated and empty %s panels from the real DTO', view => {
  const args = input()
  const draw = () => renderHooks(() => renderToStaticMarkup(<RiskScreen {...riskProps(args).props} initialView={view} />))
  const populated = draw()
  expect(populated).toContain(view === 'incidents' ? 'Cảnh báo tuần 11' : view === 'insurance' ? '7,68 tr' : 'Public rival-d bị truy vết')
  if (view === 'incidents') expect(populated).toContain('Lịch sử sự cố đã quan sát')
  expect(populated).not.toMatch(/70% → 49%|Doanh thu mất ước tính|Số Việt/)
  resetHooks()
  Object.assign(args.state.risk!, { incidents: [], warnings: [], outgoingCards: [], traceNotices: [] })
  args.state.risk!.insurance.claims = []
  expect(draw()).toContain(view === 'insurance' ? 'Chưa có yêu cầu' : view === 'incidents' ? 'Chưa có sự cố nào' : 'Bạn chưa dùng thẻ tuần này')
})
it('A06 renders traced public identity and the attacker fine and conditional two-week dealer penalty', () => {
  const args = input()
  const draw = () => renderHooks(() => renderToStaticMarkup(<RiskScreen {...riskProps(args).props} initialView="report" />))
  const play = args.state.risk!.outgoingCards[0]!
  Object.assign(play, { outcome: 'SUCCEEDED', traced: true })
  args.state.risk!.traceNotices = [{ round: 10, attackerCompanyId: 'rival-d', cardId: 'data_lock' }]
  RiskOwnerProjectionSchema.parse(args.state.risk)
  const result = draw()
  expect(result).toContain('Public rival-d bị truy vết')
  expect(result).toContain('Bạn bị truy vết; mức phạt 18 tr cho hệ thống, phần chưa trả ghi phải trả')
  expect(result).toContain('đại lý giảm đặt hàng trong 2 tuần tiếp theo')
  resetHooks()
  args.state.risk!.traceNotices.push({ round: 10, attackerCompanyId: companyId, cardId: 'channel_jam' })
  expect(draw()).toContain('Bạn bị truy vết khi dùng')
  resetHooks()
  args.state.risk!.traceNotices[0]!.round = 8
  expect(draw()).toContain('Public rival-d bị truy vết')
  resetHooks()
  args.state.round = 11
  expect(draw()).not.toContain('Public rival-d bị truy vết')
  resetHooks()
  args.state.round = 10
  play.outcome = 'FAILED'
  expect(draw()).toContain('Thẻ thất bại không làm giảm tin cậy đại lý')
})
it('A06 leaves an untraced attacker unnamed in public news', () => {
  const args = input()
  args.state.risk!.traceNotices = []
  args.state.risk!.warnings = []
  RiskOwnerProjectionSchema.parse(args.state.risk)
  const result = renderHooks(() => renderToStaticMarkup(<RiskScreen {...riskProps(args).props} initialView="report" />))
  expect(result).toContain('Bạn không bị truy vết')
  expect(result).toContain('Bên tấn công chưa rõ')
  expect(result).toContain('Chưa có bản tin tuần')
  expect(result).not.toContain('Public rival-d bị truy vết')
})
it('shows risk-off explicitly, empty states honestly, and does not add any commands in legacy matches', () => {
  const args = input(); delete args.state.risk
  expect(html(args)).toContain('Rủi ro không hoạt động trong trận này')
  expect(html(args)).not.toContain('Thẻ trên tay')
  riskProps(args).props.onCommand({ type: 'SET_INVENTORY_INSURANCE', enabled: true })
  expect(args.draft.add).not.toHaveBeenCalled()
  args.state = liveRiskOwner()
  Object.assign(args.state.risk!, { incidents: [], outgoingCards: [], warnings: [], estimates: [], traceNotices: [] })
  args.state.risk!.insurance.claims = []
  expect(html(args)).toContain('Chưa có đánh giá')
  expect(html(args)).toContain('Chưa có lệnh nháp rủi ro')
})
const commands: RiskCommand[] = [
  ...riskContentFixture.cards.map(card => ({ type: 'PLAY_DISRUPTION_CARD' as const, cardId: card.id, targetCompanyId: 'rival-c' })),
  { type: 'SET_INVENTORY_INSURANCE', enabled: true }, { type: 'SET_INVENTORY_INSURANCE', enabled: false },
]
it.each(commands)('adds the exact contract payload to the shared draft: %j', command => {
  const args = input(); riskProps(args).props.onCommand(command)
  expect(args.draft.add).toHaveBeenCalledExactlyOnceWith(CommandSchema.parse(command))
})
it('rejects invalid commands, foreign/self/hidden targets and a full draft', () => {
  const args = input(); const p = riskProps(args).props
  p.onCommand({ type: 'PLAY_DISRUPTION_CARD', cardId: 'web_break', targetCompanyId: 'shielded' })
  p.onCommand({ type: 'PLAY_DISRUPTION_CARD', cardId: 'web_break', targetCompanyId: 'unexposed' })
  p.onCommand({ type: 'PLAY_DISRUPTION_CARD', cardId: 'web_break', targetCompanyId: companyId })
  p.onCommand({ type: 'SET_INVENTORY_INSURANCE', enabled: 'true' } as unknown as RiskCommand)
  expect(args.draft.add).not.toHaveBeenCalled()
  args.draft.commands = Array.from({ length: 50 }, () => commands[4]!)
  riskProps(args).props.onCommand(commands[5]!)
  expect(args.draft.add).not.toHaveBeenCalled()
  expect(html(args)).toContain('50 lệnh')
})
it('keeps card, insurance toggles and other edits ordered; removes original indexes and undoes', () => {
  const all: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: 10_500 }, commands[4]!, commands[5]!, commands[4]!, commands[0]!, commands[0]!]
  let current = all.reduce((s, command) => reduceDraft(s, { type: 'add', command }), { commands: [] as Command[], history: [] as Command[][], idempotencyKey: 'initial' })
  expect(current.commands).toEqual(all)
  const args = input()
  const p = () => riskProps({ ...args, draft: { ...args.draft, commands: current.commands,
    remove(index) { current = reduceDraft(current, { type: 'remove', index }) }, undo() { current = reduceDraft(current, { type: 'undo' }) } } })
  expect(p().rows.map(row => row.index)).toEqual([1, 2, 3, 4, 5])
  p().onRemove(2); expect(current.commands).toEqual(all.filter((_, index) => index !== 2))
  p().onUndo(); expect(current.commands).toEqual(all)
  p().props.onUndoCard(); expect(current.commands).toEqual(all.slice(0, 5))
  for (const index of [-1, 0, 1.5, 100]) p().onRemove(index)
  expect(current.commands).toEqual(all.slice(0, 5))
})
it.each(['pending', 'error', 'locked', 'ready', 'report'] as const)('blocks new commands while %s and keeps draft recovery available only when editable', mode => {
  const args = input(); args.draft.commands = [commands[4]!]
  args.sync.pending = mode === 'pending'; args.sync.error = mode === 'error' ? 'Mất kết nối kiểm tra' : null
  args.lockedReason = mode === 'locked' ? 'Đã chốt' : undefined
  if (mode === 'report') { args.state.phase = 'REPORT'; args.state.phaseDeadline = null }
  if (mode === 'ready') args.state.room = { matchId: args.state.matchId, status: 'ACTIVE', isHost: true, seats: [{ name: 'Bạn', ready: true, connected: true, you: true }] }
  const p = riskProps(args); p.props.onCommand(commands[5]!); p.onRemove(0); p.onUndo()
  expect(args.draft.add).not.toHaveBeenCalled()
  expect(args.draft.remove).toHaveBeenCalledTimes(mode === 'error' ? 1 : 0)
  expect(args.draft.undo).toHaveBeenCalledTimes(mode === 'error' ? 1 : 0)
  expect(html(args)).toContain(mode === 'error' ? 'Mất kết nối kiểm tra' : mode === 'pending' ? 'Đang kiểm tra bản nháp' : 'Đã')
})
it('renders every server risk rejection inline while retaining rejected commands for removal', () => {
  const args = input(); args.draft.commands = [commands[0]!, commands[4]!]
  args.sync.rejected = [{ command: commands[0]!, reason: 'Mục tiêu vừa có khiên' }, { command: commands[4]!, reason: 'Không đủ tiền đóng phí' }, { command: { type: 'HIRE', role: 'sales', count: 1 }, reason: 'OTHER SCREEN' }]
  const result = html(args)
  expect(result).toContain('Mục tiêu vừa có khiên'); expect(result).toContain('Không đủ tiền đóng phí')
  expect(result).not.toContain('OTHER SCREEN'); expect(args.draft.commands).toHaveLength(2)
  riskProps(args).onRemove(1); expect(args.draft.remove).toHaveBeenCalledExactlyOnceWith(1)
})
it('uses only server preview cash and insurance but keeps start-of-round cash and observed counters', () => {
  const args = input(); args.sync.state = structuredClone(args.state)
  args.sync.state.company.cash = 0; args.sync.state.risk!.insurance.enabled = false
  args.draft.commands = [commands[5]!]
  const p = riskProps(args).props
  expect(p.openingCashVnd).toBe(180_000_000); expect(p.draftCashVnd).toBe(0); expect(p.draftInsuranceEnabled).toBe(false)
  expect(p.owner!.counterWindow).toEqual(args.state.risk!.counterWindow)
  expect(args.state.risk!.insurance.enabled).toBe(true)
  args.sync.state.round++
  expect(riskProps(args).error).toContain('đã cũ')
  expect(riskProps(args).props.draftCashVnd).toBe(180_000_000)
})
