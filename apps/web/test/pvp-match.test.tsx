import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase } from '@tc/contracts'
import type { OwnerMatchState, WeeklyReport } from '@tc/contracts'
import type { ScreenProps } from '../src/screens/types.ts'
import type { ConnectionAlert, ReportAckBar } from '../src/screens/pvp/index.tsx'
import { renderHooks, resetHooks } from './hook-runtime.ts'

type AckProps = Parameters<typeof ReportAckBar>[0]
type ConnectionProps = Parameters<typeof ConnectionAlert>[0]
const mocks = vi.hoisted(() => ({
  state: null as OwnerMatchState | null, error: null as unknown, errorCount: 0,
  ready: vi.fn(), ackReport: vi.fn(), nextWeek: vi.fn(), createMatch: vi.fn(), refresh: vi.fn(), getReport: vi.fn(),
  save: vi.fn(), add: vi.fn(), undo: vi.fn(), clear: vi.fn(), useDraft: vi.fn(), show: vi.fn(), dismiss: vi.fn(),
  onReady: null as (() => void) | null, screen: null as ScreenProps | null,
  ack: null as AckProps | null, connection: null as ConnectionProps | null,
}))
vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
vi.mock('../src/api/client.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/api/client.ts')>(),
  createMatch: mocks.createMatch, getContent: async () => fixtureContentMini, getReport: mocks.getReport,
  ready: mocks.ready, ackReport: mocks.ackReport, nextWeek: mocks.nextWeek,
}))
vi.mock('../src/api/useMatch.ts', () => ({ useMatch: () => ({ state: mocks.state, secondsLeft: 22, error: mocks.error, errorCount: mocks.errorCount, refresh: mocks.refresh }) }))
vi.mock('../src/api/draft.ts', () => ({ useDraft: mocks.useDraft }))
vi.mock('@tc/ui', async importOriginal => {
  const actual = await importOriginal<typeof import('@tc/ui')>()
  return { ...actual,
    useShortcuts: () => {}, useToast: () => ({ toasts: [], show: mocks.show, dismiss: mocks.dismiss }),
    ReadyButton: (props: Parameters<typeof actual.ReadyButton>[0]) => { mocks.onReady = props.onToggle; return actual.ReadyButton(props) },
  }
})
vi.mock('../src/screens/dms/index.tsx', () => ({ default: (props: ScreenProps) => {
  mocks.screen = props
  return createElement('button', { onClick: () => props.draft.add({ type: 'HIRE', role: 'sales', count: 1 }) }, 'Sửa bản nháp')
} }))
vi.mock('../src/screens/pvp/index.tsx', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/screens/pvp/index.tsx')>()
  return { ...actual,
    ReportAckBar: (props: AckProps) => { mocks.ack = props; return actual.ReportAckBar(props) },
    ConnectionAlert: (props: ConnectionProps) => { mocks.connection = props; return actual.ConnectionAlert(props) },
  }
})
import App from '../src/App.tsx'

const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
const pvp = (): OwnerMatchState => ({ ...snapshot, phase: 'PREPARE', round: 1, phaseDeadline: 1_800_000_030_000,
  company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0],
  room: { matchId: snapshot.matchId, status: 'ACTIVE', isHost: true, seats: [
    { name: 'An', you: true, ready: false, connected: true }, { name: 'Bình', you: false, ready: false, connected: true },
  ] },
})
const report = (): WeeklyReport => ({ matchId: snapshot.matchId, companyId: companies[0].id, round: 1,
  kpi: { cash: 100, profitLastWeek: 0, marketShareBps: null }, alerts: [], clusterSku: [], revenue: 0,
  shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [],
})
const render = () => renderHooks(() => renderToStaticMarkup(createElement(App)))
const load = async () => { render(); await Promise.resolve(); await Promise.resolve(); return render() }
const reportPhase = () => { mocks.state = { ...mocks.state!, phase: 'REPORT', phaseDeadline: null } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state = pvp()
  mocks.error = null
  mocks.errorCount = 0
  mocks.onReady = null
  mocks.screen = null
  mocks.ack = null
  mocks.connection = null
  mocks.refresh.mockResolvedValue(mocks.state)
  mocks.ready.mockResolvedValue({ state: mocks.state, report: null })
  mocks.ackReport.mockResolvedValue({ state: mocks.state })
  mocks.getReport.mockResolvedValue({ report: report() })
  mocks.save.mockResolvedValue({ version: 2, rejected: [] })
  mocks.useDraft.mockReturnValue({ commands: [], status: 'idle', save: mocks.save, add: mocks.add, undo: mocks.undo, clear: mocks.clear, markCommitted: vi.fn() })
  vi.stubGlobal('location', { href: `http://localhost/?match=${snapshot.matchId}` })
})
afterEach(() => { resetHooks(); vi.unstubAllGlobals() })

describe('PvP MatchShell wiring', () => {
  it('shows no setup wait panel until confirmed, then shows ready counts and keeps change enabled', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
    mocks.state = { ...mocks.state!, phase: 'SETUP', round: 0, phaseDeadline: null, room: { ...mocks.state!.room!, status: 'SETUP' } }
    expect(await load()).not.toContain('Đã chốt khu và ngành — chờ người chơi khác')
    expect(render()).not.toContain('Đối thủ NPC')
    mocks.state!.room!.seats[0].ready = true
    const html = render()
    expect(html).toContain('Đã chốt khu và ngành — chờ người chơi khác')
    expect(html).toContain('1/2 người đang kết nối đã sẵn sàng')
    expect(html).toContain('Đổi lựa chọn')
    expect(html).not.toContain('Đối thủ NPC')
  })

  it('keeps PvE setup unchanged without the PvP wait panel', async () => {
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
    const { room: _room, ...state } = mocks.state!
    mocks.state = { ...state, phase: 'SETUP', round: 0, phaseDeadline: null }
    const html = await load()
    expect(html).not.toContain('Đã chốt khu và ngành — chờ người chơi khác')
    expect(html).toContain('Đối thủ NPC')
    expect(html).toContain('Sẵn sàng')
    mocks.state = { ...mocks.state!, phase: 'PREPARE', round: 1, phaseDeadline: 1_800_000_030_000 }
    expect(render()).not.toContain('Giữ tab này mở: rời tab quá 10 giây, NPC sẽ tạm chơi thay bạn.')
  })

  it('saves before Ready, shows the wait panel under the HUD, and locks drafts without hiding the timer', async () => {
    const initial = await load()
    expect(initial).toContain('Giữ tab này mở: rời tab quá 10 giây, NPC sẽ tạm chơi thay bạn.')
    expect(initial.indexOf('tc-hud')).toBeLessThan(initial.indexOf('Giữ tab này mở'))
    expect(initial).not.toContain('Đã sẵn sàng — chờ người chơi khác')
    expect(mocks.useDraft).toHaveBeenCalledWith(snapshot.matchId, 1, snapshot.version, companies[0].id)
    mocks.onReady!()
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
    const html = render()
    expect(mocks.save).toHaveBeenCalledOnce()
    expect(mocks.ready).toHaveBeenCalledWith(snapshot.matchId, 1, expect.objectContaining({ expectedVersion: 2 }))
    expect(html).toContain('Đã sẵn sàng — chờ người chơi khác')
    expect(html).toContain('<div hidden="" class="tc-page"')
    expect(html).toContain('Giữ tab này mở: rời tab quá 10 giây, NPC sẽ tạm chơi thay bạn.')
    expect(html).toContain('1/2 người đang kết nối đã sẵn sàng')
    expect(html.indexOf('tc-hud')).toBeLessThan(html.indexOf('Trạng thái người chơi'))
    expect(html).toContain('0:22')
    expect(html).toContain('<fieldset disabled=""')
    mocks.screen!.draft.add({ type: 'HIRE', role: 'sales', count: 1 })
    mocks.screen!.draft.undo()
    mocks.screen!.draft.clear()
    expect(mocks.add).not.toHaveBeenCalled()
    expect(mocks.undo).not.toHaveBeenCalled()
    expect(mocks.clear).not.toHaveBeenCalled()
    mocks.onReady!()
    expect(mocks.ready).toHaveBeenCalledOnce()
  })

  it('restores the wait/lock state from the own seat after reload', async () => {
    mocks.state!.room!.seats[0].ready = true
    expect(await load()).toContain('Đã sẵn sàng — chờ người chơi khác')
    mocks.onReady!()
    expect(mocks.save).not.toHaveBeenCalled()
    expect(render()).toContain('<fieldset disabled=""')
  })

  it.each(['LOCKED', 'RESOLVING'] as const)('shows the shared resolving panel in %s', async phase => {
    mocks.state = { ...mocks.state!, phase, phaseDeadline: null }
    expect(await load()).toContain('Đang xử lý tuần…')
  })

  it('shows the ack bar above the report, acknowledges once, and does not call /next', async () => {
    reportPhase()
    const html = await load()
    expect(html).toContain('Đã xem xong')
    expect(html.indexOf('Xác nhận báo cáo')).toBeLessThan(html.indexOf('Báo cáo tuần 1'))
    expect(html).toContain('.tc-pvp-match .tc-report-next { display: none; }')
    const onAck = mocks.ack!.onAck
    onAck()
    onAck()
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
    expect(mocks.ackReport).toHaveBeenCalledExactlyOnceWith(snapshot.matchId, 1)
    expect(render()).toContain('Chờ người khác xem báo cáo…')
    expect(render()).not.toContain('Đã xem xong')
    mocks.ack!.onAck()
    expect(mocks.ackReport).toHaveBeenCalledOnce()
    expect(mocks.nextWeek).not.toHaveBeenCalled()
  })

  it('allows retry after an acknowledgement failure, but not after an accepted ack whose refresh fails', async () => {
    reportPhase()
    await load()
    mocks.ackReport.mockRejectedValueOnce(new TypeError('offline'))
    mocks.ack!.onAck()
    await vi.waitFor(() => expect(mocks.show).toHaveBeenCalled())
    render()
    expect(mocks.ack!.acknowledged).toBe(false)
    mocks.refresh.mockRejectedValueOnce(new TypeError('offline'))
    mocks.ack!.onAck()
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
    render()
    expect(mocks.ack!.acknowledged).toBe(true)
    mocks.ack!.onAck()
    expect(mocks.ackReport).toHaveBeenCalledTimes(2)
  })

  it('honors a server-restored ack and offers connection retry only after repeated failures', async () => {
    reportPhase()
    mocks.state!.room!.seats[0].ready = true
    expect(await load()).toContain('Chờ người khác xem báo cáo…')
    mocks.error = new TypeError('offline')
    mocks.errorCount = 1
    expect(render()).not.toContain('Mất kết nối, đang thử lại…')
    mocks.errorCount = 2
    expect(render()).toContain('Mất kết nối, đang thử lại…')
    mocks.connection!.onRetry()
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
    expect(mocks.ackReport).not.toHaveBeenCalled()
  })

  it('auto-creates PvE only for the explicit pve entry', () => {
    vi.stubGlobal('location', { href: 'http://localhost/?pve=1' })
    mocks.createMatch.mockReturnValue(new Promise(() => {}))
    render()
    expect(mocks.createMatch).toHaveBeenCalledExactlyOnceWith({ contentVersion: 'an-phu-m1', mode: 'STANDARD_PVE' })
  })

  it('keeps PvE drafts unkeyed by seat and the original next-week report action', async () => {
    const { room: _room, ...state } = mocks.state!
    mocks.state = state
    await load()
    expect(mocks.useDraft).toHaveBeenLastCalledWith(snapshot.matchId, 1, snapshot.version, undefined)
    reportPhase()
    await load()
    const html = render()
    expect(html).toContain('Tuần tiếp')
    expect(html).not.toContain('tc-pvp-match')
    expect(html).not.toContain('Xác nhận báo cáo')
    expect(mocks.ackReport).not.toHaveBeenCalled()
  })
})
