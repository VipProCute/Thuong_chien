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
  state: null as OwnerMatchState | null, error: null as unknown, errorCount: 0, secondsLeft: 22,
  ready: vi.fn(), ackReport: vi.fn(), nextWeek: vi.fn(), createMatch: vi.fn(), refresh: vi.fn(), getReport: vi.fn(),
  save: vi.fn(), add: vi.fn(), replace: vi.fn(), undo: vi.fn(), clear: vi.fn(), markCommitted: vi.fn(), useDraft: vi.fn(), show: vi.fn(), dismiss: vi.fn(),
  onReady: null as (() => void) | null, screen: null as ScreenProps | null,
  ack: null as AckProps | null, connection: null as ConnectionProps | null,
  getMyMatches: vi.fn(), onRetry: null as (() => void) | null,
  home: null as import('../src/screens/home/HomeScreen.tsx').HomeScreenProps | null,
  shortcuts: vi.fn(), keydown: null as ((event: KeyboardEvent) => void) | null,
}))
vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
vi.mock('../src/api/client.ts', async importOriginal => ({
  ...await importOriginal<typeof import('../src/api/client.ts')>(),
  createMatch: mocks.createMatch, getContent: async () => fixtureContentMini, getReport: mocks.getReport,
  ready: mocks.ready, ackReport: mocks.ackReport, nextWeek: mocks.nextWeek, getMyMatches: mocks.getMyMatches,
}))
vi.mock('../src/api/useMatch.ts', () => ({ useMatch: () => ({ state: mocks.state, secondsLeft: mocks.secondsLeft, error: mocks.error, errorCount: mocks.errorCount, refresh: mocks.refresh }) }))
vi.mock('../src/api/draft.ts', () => ({ useDraft: mocks.useDraft }))
vi.mock('@tc/ui', async importOriginal => {
  const actual = await importOriginal<typeof import('@tc/ui')>()
  return { ...actual,
    useShortcuts: mocks.shortcuts, useToast: () => ({ toasts: [], show: mocks.show, dismiss: mocks.dismiss }),
    ErrorState: (props: Parameters<typeof actual.ErrorState>[0]) => { mocks.onRetry = props.onRetry ?? null; return actual.ErrorState(props) },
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
vi.mock('../src/screens/home/HomeScreen.tsx', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/screens/home/HomeScreen.tsx')>()
  return { ...actual, default: (props: import('../src/screens/home/HomeScreen.tsx').HomeScreenProps) => { mocks.home = props; return actual.default(props) } }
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
const load = async () => { render(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); return render() }
const reportPhase = () => { mocks.state = { ...mocks.state!, phase: 'REPORT', phaseDeadline: null } }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state = pvp()
  mocks.error = null
  mocks.errorCount = 0
  mocks.secondsLeft = 22
  mocks.onReady = null
  mocks.screen = null
  mocks.ack = null
  mocks.connection = null
  mocks.onRetry = null
  mocks.home = null
  mocks.keydown = null
  mocks.getMyMatches.mockResolvedValue([])
  vi.stubGlobal('window', {
    addEventListener: (type: string, callback: (event: KeyboardEvent) => void) => { if (type === 'keydown') mocks.keydown = callback },
    removeEventListener: (type: string) => { if (type === 'keydown') mocks.keydown = null },
  })
  mocks.refresh.mockResolvedValue(mocks.state)
  mocks.save.mockReset()
  mocks.ready.mockReset().mockResolvedValue({ state: mocks.state, report: null })
  mocks.ackReport.mockResolvedValue({ state: mocks.state })
  mocks.getReport.mockResolvedValue({ report: report() })
  mocks.save.mockResolvedValue({ version: 2, rejected: [] })
  mocks.useDraft.mockReturnValue({ commands: [], status: 'idle', save: mocks.save, add: mocks.add, replace: mocks.replace, undo: mocks.undo, clear: mocks.clear, markCommitted: mocks.markCommitted })
  vi.stubGlobal('location', { href: `http://localhost/?match=${snapshot.matchId}` })
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=${mocks.state?.round ?? 0}`)
  resetHooks(); vi.unstubAllGlobals()
})

describe('duration-aware shell', () => {
  it.each([12, 52] as const)('ERROR HUD duration seed=1 week=13: uses %i stored weeks', async weeks => {
    mocks.state = { ...mocks.state!, weeks, round: weeks === 52 ? 13 : 1 }
    const html = await load()
    expect(html).toContain(`tc-hud__week-total\">/${weeks}</span>`)
    expect(html.includes('Lịch mùa vụ 52 tuần')).toBe(weeks === 52)
  })

  it('ERROR create-beta seed=1 week=0: starts normal PvE with 52-week Beta', async () => {
    vi.stubGlobal('location', { href: 'http://localhost/?pve=1' })
    mocks.createMatch.mockResolvedValue({ state: mocks.state })
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() })
    await load()
    expect(mocks.createMatch).toHaveBeenCalledWith({ contentVersion: 'an-phu-beta', weeks: 52, mode: 'STANDARD_PVE' })
  })
})

describe('accessibility shell regressions', () => {
  it('R07-01 preserves Enter on interactive descendants and commits only from a neutral preparation target', async () => {
    await load()
    expect(mocks.shortcuts.mock.lastCall?.[0]).not.toHaveProperty('Enter')
    const preventDefault = vi.fn()
    for (const control of ['button', 'a[href]', '[role="radio"]', 'input', '[contenteditable]']) {
      const closest = vi.fn((selector: string) => selector.includes(control) ? {} : null)
      mocks.keydown!({ key: 'Enter', target: { closest }, preventDefault } as unknown as KeyboardEvent)
      expect(closest).toHaveBeenCalled()
    }
    expect(preventDefault).not.toHaveBeenCalled()
    expect(mocks.save).not.toHaveBeenCalled()
    mocks.keydown!({ key: 'Enter', target: { closest: () => null }, preventDefault } as unknown as KeyboardEvent)
    expect(preventDefault).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(mocks.ready).toHaveBeenCalledOnce())
    reportPhase()
    await load()
    preventDefault.mockClear()
    mocks.keydown!({ key: 'Enter', target: null, preventDefault } as unknown as KeyboardEvent)
    expect(preventDefault).not.toHaveBeenCalled()
  })

  it('R07-03 distinguishes report loading and failure, retries the same round and restores PvE progression', async () => {
    const { room: _room, ...state } = mocks.state!
    mocks.state = state
    await load()
    reportPhase()
    mocks.getReport.mockRejectedValueOnce(new TypeError('offline'))
    render()
    expect(render()).toContain('Đang tải báo cáo…')
    await vi.waitFor(() => expect(render()).toContain('Không tải được báo cáo'))
    expect(render()).not.toContain('Chưa có báo cáo tuần')
    mocks.onRetry!()
    render()
    expect(render()).toContain('Đang tải báo cáo…')
    await vi.waitFor(() => expect(render()).toContain('Tuần tiếp'))
    expect(mocks.getReport).toHaveBeenNthCalledWith(2, snapshot.matchId, 1)
    expect(mocks.nextWeek).not.toHaveBeenCalled()
  })

  it('R07-08 overrides small stepper targets only inside the phone container', async () => {
    const html = await load()
    expect(html).toContain('@container tc (max-width: 767px)')
    expect(html).toContain(':is(.tc-dms, .tc-hrms) .tc-stepper--sm .tc-stepper__btn')
    expect(html).toContain('width: var(--tc-touch); min-width: var(--tc-touch); min-height: var(--tc-touch)')
  })

  it('R07-02/R07-09 keeps home and saved matches in the scroll row and retries failed history', async () => {
    vi.stubGlobal('location', { href: 'http://localhost/' })
    mocks.getMyMatches.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce([
      { matchId: 'saved-match', mode: 'STANDARD_PVE', phase: 'PREPARE', round: 4, updatedAt: 1_800_000_000_000 },
    ])
    expect(await load()).toContain('Không tải được danh sách trận')
    expect(render()).toContain('tc-app tc-home-entry"><div class="tc-main"')
    mocks.home!.onRetryMatches!()
    render()
    expect(render()).toContain('tc-home__skeleton')
    await vi.waitFor(() => expect(render()).toContain('?match=saved-match'))
    expect(mocks.getMyMatches).toHaveBeenCalledTimes(2)
    expect(render()).not.toContain('Không tải được danh sách trận')
  })

  it('R07-10 announces tab, phase and week transitions without countdown churn or losing cluster navigation', async () => {
    const status = (html: string) => html.match(/<div class="tc-sr-only" role="status"[^>]*>(.*?)<\/div>/)?.[1]
    expect(status(await load())).toBe('Tuần 1 · Chuẩn bị · DMS · Điều hành kinh doanh')
    mocks.screen!.navigate('hrms')
    expect(status(render())).toBe('Tuần 1 · Chuẩn bị · HRMS · Nhân sự')
    mocks.state = { ...mocks.state!, phase: 'LOCKED' }
    expect(status(render())).toBe('Tuần 1 · Đã chốt · HRMS · Nhân sự')
    reportPhase()
    expect(status(await load())).toBe('Tuần 1 · Báo cáo · Báo cáo tuần')
    mocks.state = { ...mocks.state!, phase: 'PREPARE', round: 2 }
    expect(status(await load())).toBe('Tuần 2 · Chuẩn bị · HRMS · Nhân sự')
    mocks.shortcuts.mock.lastCall?.[0]['1']()
    render()
    mocks.screen!.navigate('dms', { clusterId: 'factory_gate' })
    render()
    expect(mocks.screen!.focusClusterId).toBe('factory_gate')
    const beforeTick = status(render())
    mocks.secondsLeft = 21
    expect(status(render())).toBe(beforeTick)
  })
})

describe('PvE draft submission safety', () => {
  it.each(['success', 'failure'] as const)('R08-03 locks every draft mutation during save and Ready, then handles %s', async outcome => {
    const { room: _room, ...state } = mocks.state!
    mocks.state = state
    let finishSave!: (value: { version: number; rejected: [] }) => void
    let finishReady!: () => void
    let failReady!: (cause: Error) => void
    mocks.save.mockReturnValueOnce(new Promise(resolve => { finishSave = resolve }))
    mocks.ready.mockReturnValueOnce(new Promise<void>((resolve, reject) => { finishReady = resolve; failReady = reject }))
    await load()
    expect(render()).not.toContain('<fieldset disabled=""')
    mocks.onReady!()

    const tryEditing = () => {
      expect(render()).toContain('<fieldset disabled=""')
      const draft = mocks.screen!.draft as ReturnType<typeof import('../src/api/draft.ts').useDraft>
      draft.add({ type: 'HIRE', role: 'sales', count: 1 })
      draft.replace('HIRE', 'sales', { type: 'HIRE', role: 'sales', count: 2 })
      draft.undo()
      draft.clear()
      expect(mocks.add).not.toHaveBeenCalled()
      expect(mocks.replace).not.toHaveBeenCalled()
      expect(mocks.undo).not.toHaveBeenCalled()
      expect(mocks.clear).not.toHaveBeenCalled()
      mocks.onReady!()
      expect(mocks.save).toHaveBeenCalledOnce()
      expect(mocks.markCommitted).not.toHaveBeenCalled()
    }
    tryEditing()
    expect(mocks.ready).not.toHaveBeenCalled()
    finishSave({ version: 2, rejected: [] })
    await vi.waitFor(() => expect(mocks.ready).toHaveBeenCalledOnce())
    tryEditing()
    if (outcome === 'success') {
      finishReady()
      await vi.waitFor(() => expect(mocks.markCommitted).toHaveBeenCalledOnce())
      expect(render()).toContain('<fieldset disabled=""')
      mocks.screen!.draft.add({ type: 'HIRE', role: 'sales', count: 1 })
      expect(mocks.add).not.toHaveBeenCalled()
    } else {
      failReady(new TypeError('offline'))
      await vi.waitFor(() => expect(mocks.show).toHaveBeenCalledWith(expect.objectContaining({ title: 'Không thể xác nhận' })))
      expect(render()).not.toContain('<fieldset disabled=""')
      mocks.screen!.draft.add({ type: 'HIRE', role: 'sales', count: 1 })
      expect(mocks.add).toHaveBeenCalledOnce()
      expect(mocks.markCommitted).not.toHaveBeenCalled()
    }
  })
})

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
    expect(mocks.createMatch).toHaveBeenCalledExactlyOnceWith({ contentVersion: 'an-phu-beta', weeks: 52, mode: 'STANDARD_PVE' })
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
