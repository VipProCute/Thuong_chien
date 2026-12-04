import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureInventoryCase, PublicContentSchema, StartMatchRequestSchema, type OwnerMatchState } from '@tc/contracts'
import { anPhuBeta } from '../../../packages/content/src/an-phu-beta.ts'
import { anPhuM1 } from '../../../packages/content/src/an-phu-m1.ts'
import { publicContent } from '../../../packages/content/src/public.ts'
import { SEAT_UNAVAILABLE_REASON } from '@tc/contracts'
import type { SetupBetaProps } from '../src/screens/setup-beta/index.tsx'
import type { ScreenProps } from '../src/screens/types.ts'
import { setupBetaFacts } from '../src/screens/setup-beta/selectors.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

const mocks = vi.hoisted(() => ({
  beta: null as SetupBetaProps | null, state: null as OwnerMatchState | null,
  refresh: vi.fn(), fetch: vi.fn(), contentFailure: false, startFailure: false,
  retry: null as (() => void) | null,
}))
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks, useId: () => 'setup-match' }))
vi.mock('../src/screens/setup-beta/index.tsx', async original => {
  const actual = await original<typeof import('../src/screens/setup-beta/index.tsx')>()
  return { ...actual, default: (props: SetupBetaProps) => { mocks.beta = props; return actual.default(props) } }
})
vi.mock('../src/api/useMatch.ts', () => ({ useMatch: () => ({ state: mocks.state, secondsLeft: null, error: null, errorCount: 0, refresh: mocks.refresh }) }))
vi.mock('../src/api/draft.ts', () => ({ useDraft: () => ({ commands: [], status: 'idle', add() {}, undo() {}, clear() {}, save: vi.fn() }) }))
vi.mock('../src/api/useTechDraft.ts', () => ({ useTechDraft: () => ({ state: null, pending: false, error: null, rejected: [], retry() {} }) }))
vi.mock('@tc/ui', async original => {
  const actual = await original<typeof import('@tc/ui')>()
  return { ...actual, useShortcuts() {}, useToast: () => ({ toasts: [], show() {}, dismiss() {} }),
    ErrorState: (props: Parameters<typeof actual.ErrorState>[0]) => { mocks.retry = props.onRetry ?? null; return actual.ErrorState(props) },
  }
})
import SetupBetaScreen from '../src/screens/setup-beta/SetupBetaScreen.tsx'
import App from '../src/App.tsx'

const betaContent = PublicContentSchema.parse(publicContent(anPhuBeta))
const { companies, publicSignals, ledgerBalances, recentSales: _recentSales, ...snapshot } = fixtureInventoryCase.state
function state(pvp = false): OwnerMatchState {
  return { ...snapshot, phase: 'SETUP', round: 0, phaseDeadline: null, contentVersion: 'an-phu-beta', weeks: 52,
    company: { ...companies[0], regionId: 'industrial', categoryId: 'C07' }, competitors: publicSignals, ledgerBalances: ledgerBalances[0],
    ...(pvp ? { room: { matchId: snapshot.matchId, status: 'SETUP' as const, isHost: true, weeks: 52 as const,
      seats: [{ name: 'Bạn', you: true, connected: true, ready: false }, { name: 'Đối thủ', you: false, connected: true, ready: false }] } } : {}),
  }
}
function props(): ScreenProps {
  return { view: { state: mocks.state! }, content: betaContent, companyId: mocks.state!.company.id, report: null,
    focusClusterId: null, draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: mocks.refresh }
}
const draw = () => renderHooks(() => renderToStaticMarkup(createElement(SetupBetaScreen, props())))
const drawApp = () => renderHooks(() => renderToStaticMarkup(createElement(App)))
const loadApp = async () => {
  let html = drawApp()
  await vi.waitFor(() => { html = drawApp(); expect(html).not.toContain('Đang tải trận đấu') })
  return html
}
const confirm = () => mocks.beta!.onConfirm({ regionId: mocks.beta!.selectedRegionId!, categoryId: mocks.beta!.selectedIndustryId! })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.state = state(); mocks.beta = null; mocks.contentFailure = false; mocks.startFailure = false; mocks.retry = null
  mocks.refresh.mockResolvedValue(undefined)
  mocks.fetch.mockImplementation(async (url: string, options: RequestInit) => {
    if (url.endsWith('/content')) {
      if (mocks.contentFailure) throw new TypeError('Mất kết nối')
      return new Response(JSON.stringify(mocks.state!.contentVersion === 'an-phu-beta' ? betaContent : publicContent(anPhuM1)))
    }
    if (url.endsWith('/start')) {
      if (mocks.startFailure) return new Response(JSON.stringify({ error: { code: 'INVALID_START', message: 'Không thể chốt lựa chọn' } }), { status: 400 })
      const pick = StartMatchRequestSchema.parse(JSON.parse(String(options.body)))
      const current = mocks.state!
      const next = current.room ? { ...current, room: { ...current.room, yourPick: pick, seats: current.room.seats.map(seat => seat.you ? { ...seat, ready: true } : seat) } }
        : { ...current, phase: 'PREPARE', round: 1, phaseDeadline: 1_800_000_030_000 }
      return new Response(JSON.stringify({ state: next }))
    }
    throw new Error(`Unexpected setup request: ${url}`)
  })
  vi.stubGlobal('fetch', mocks.fetch)
  vi.stubGlobal('location', { href: `http://localhost/?match=${snapshot.matchId}` })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=0`)
  resetHooks(); vi.unstubAllGlobals()
})

describe('Beta setup public-content adapter', () => {
  it('renders the real public Beta fixture: 20 industries, 5 regions, current opening facts and no hidden demand', () => {
    const html = draw()
    expect(betaContent.categories).toHaveLength(20)
    expect(betaContent.regions).toHaveLength(5)
    for (const key of ['cohorts', 'market', 'events', 'eventRules', 'onlineReach']) expect(betaContent).not.toHaveProperty(key)
    expect(html.match(/type="radio"/g)).toHaveLength(20)
    expect(html).toContain('20/20 ngành')
    for (const region of betaContent.regions) expect(html).toContain(region.name)
    expect(html).toContain('bạn bắt đầu với 12')
    expect(html).toContain('Kho KCN-1')
    expect(html).toContain('Sức mua ước tính')
    expect(html).not.toContain('1,8 tỷ/tuần')
    for (const category of betaContent.categories) {
      expect(mocks.beta!.industryDetails[category.id].storage).toBe(category.storage)
      expect(html).toContain(category.name.replaceAll('&', '&amp;'))
    }
  })

  it('passes optional public scoring v2 through the match adapter without changing legacy content', () => {
    const p = props()
    p.content = { ...betaContent, scoringV2: { costOfCapitalBps: 1000, seatPar: [
      { regionId: 'industrial', categoryId: 'C07', occupancy: 3, profitVnd: 300_000_000 },
      { regionId: 'industrial', categoryId: 'C07', occupancy: 1, profitVnd: 900_000_000 },
      { regionId: 'industrial', categoryId: 'C07', occupancy: 2, profitVnd: 450_000_000 },
    ] } }
    const html = renderHooks(() => renderToStaticMarkup(createElement(SetupBetaScreen, p)))
    expect(mocks.beta!.content.scoringV2).toEqual(p.content.scoringV2)
    expect(html).toContain('Điểm chuẩn ghế')
    for (const value of ['900 tr', '450 tr', '300 tr']) expect(html).toContain(value)
    p.content = { ...betaContent, scoringV2: undefined }
    expect(renderHooks(() => renderToStaticMarkup(createElement(SetupBetaScreen, p)))).not.toContain('Điểm chuẩn ghế')
  })

  it('derives fit, storage facts and locks from content, including explicit false flags and missing capabilities', () => {
    const facts = setupBetaFacts(betaContent)
    expect(SEAT_UNAVAILABLE_REASON).toBe('Khu này chưa có điểm bán nhận hàng cần bảo quản phù hợp.')
    expect(facts.industryLocks.industrial.C14).toBe(SEAT_UNAVAILABLE_REASON)
    expect(facts.industryLocks.suburban.C06).toBe(SEAT_UNAVAILABLE_REASON)
    expect(facts.industryLocks.suburban.C14).toBe(SEAT_UNAVAILABLE_REASON)
    expect(facts.industryLocks.new_urban.C14).toBeUndefined()
    expect(facts.industryLocks.industrial.C06).toBeUndefined()
    expect(facts.industryLocks.industrial.C15).toBeUndefined()
    expect(facts.regionDetails.industrial.storage?.find(row => row.label === 'Tủ đông')).toMatchObject({ value: '0/12 điểm', percent: 0 })
    const content = structuredClone(betaContent)
    content.outlets = content.outlets.map(outlet => ({ ...outlet, storage: 'chilled', storageCapabilities: { ambient: true, chilled: true, frozen: false, fresh: false } }))
    expect(setupBetaFacts(content).industryLocks.industrial.C15).toBe(SEAT_UNAVAILABLE_REASON)
    content.outlets = content.outlets.map(({ storageCapabilities: _flags, ...outlet }) => outlet)
    expect(setupBetaFacts(content).industryLocks.industrial.C06).toBeUndefined()
    expect(setupBetaFacts(content).industryLocks.industrial.C14).toBe(SEAT_UNAVAILABLE_REASON)
    expect(setupBetaFacts(content).industryLocks.industrial.C07).toBe(SEAT_UNAVAILABLE_REASON)
    content.outlets = []
    expect(setupBetaFacts(content).regionDetails.industrial.storage?.every(row => row.percent === 0)).toBe(true)
  })

  it('cannot submit a storage-locked, closed-region or unknown industry even if its callback is called directly', () => {
    draw()
    for (const pick of [{ regionId: 'industrial', categoryId: 'C14' }, { regionId: 'suburban', categoryId: 'C06' },
      { regionId: 'suburban', categoryId: 'C14' }, { regionId: 'industrial', categoryId: 'unknown' },
      { regionId: 'unknown', categoryId: 'C07' }]) mocks.beta!.onConfirm(pick)
    expect(mocks.fetch).not.toHaveBeenCalled()
    const p = props()
    p.content = { ...betaContent, regions: betaContent.regions.map(region => ({ ...region, open: false })) }
    renderHooks(() => renderToStaticMarkup(createElement(SetupBetaScreen, p)))
    confirm()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it.each([
    { regionId: 'industrial', categoryId: 'C14' },
    { regionId: 'suburban', categoryId: 'C06' },
    { regionId: 'suburban', categoryId: 'C14' },
  ])('never posts a locked seat from the page keyboard shortcut: $regionId/$categoryId', pick => {
    Object.assign(mocks.state!.company, pick)
    expect(draw()).toContain(SEAT_UNAVAILABLE_REASON)
    const onKeyDown = vi.mocked(window.addEventListener).mock.calls.find(call => call[0] === 'keydown')![1] as (event: KeyboardEvent) => void
    onKeyDown({ key: 'Enter', defaultPrevented: false, repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
      target: null, isComposing: false, preventDefault: vi.fn() } as unknown as KeyboardEvent)
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('posts the existing pick payload, refreshes, and prevents double submits and editing while pending', async () => {
    let resolve!: (value: unknown) => void
    mocks.refresh.mockReturnValue(new Promise(value => { resolve = value }))
    draw(); confirm(); confirm()
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
    expect(mocks.fetch).toHaveBeenCalledExactlyOnceWith(`/api/matches/${snapshot.matchId}/start`, expect.objectContaining({
      method: 'POST', credentials: 'include', body: JSON.stringify({ regionId: 'industrial', categoryId: 'C07' }),
    }))
    expect(draw()).toContain('Đang gửi…')
    expect(mocks.beta!.pending).toBe(true)
    mocks.beta!.onSelectRegion('new_urban'); mocks.beta!.onSelectIndustry('C14')
    draw()
    expect(mocks.beta!.selectedRegionId).toBe('industrial')
    expect(mocks.beta!.selectedIndustryId).toBe('C07')
    resolve(undefined)
    await vi.waitFor(() => { draw(); expect(mocks.beta!.pending).toBe(false) })
  })

  it('accepts Enter from the page background without hijacking handled, modified or composing keys', async () => {
    draw()
    const onKeyDown = vi.mocked(window.addEventListener).mock.calls.find(call => call[0] === 'keydown')![1] as (event: KeyboardEvent) => void
    const event = { key: 'Enter', defaultPrevented: false, repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
      target: null, isComposing: false, preventDefault: vi.fn() } as unknown as KeyboardEvent
    for (const override of [{ defaultPrevented: true }, { ctrlKey: true }, { isComposing: true }, { repeat: true }]) onKeyDown({ ...event, ...override })
    expect(mocks.fetch).not.toHaveBeenCalled()
    onKeyDown(event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
  })

  it('keeps selections on a failed submission and retries the same pick', async () => {
    mocks.startFailure = true
    draw(); confirm()
    await vi.waitFor(() => { draw(); expect(mocks.beta!.submitError).toContain('Không thể chốt lựa chọn') })
    expect(mocks.beta!.selectedIndustryId).toBe('C07')
    expect(mocks.refresh).not.toHaveBeenCalled()
    mocks.startFailure = false
    mocks.beta!.onRetrySubmit!()
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce())
    expect(mocks.fetch).toHaveBeenCalledTimes(2)
  })

  it('retries only refresh after a successful post, without losing the submitted pick', async () => {
    mocks.state = state(true)
    mocks.refresh.mockRejectedValueOnce(new Error('Mất kết nối')).mockResolvedValue(undefined)
    draw(); mocks.beta!.onSelectRegion('new_urban'); mocks.beta!.onSelectIndustry('C14'); draw(); confirm()
    await vi.waitFor(() => { draw(); expect(mocks.beta!.submitError).toContain('Đã gửi lựa chọn') })
    expect(mocks.beta!.submitted).toBe(true)
    expect(draw()).toContain('Đổi lựa chọn')
    mocks.beta!.onRetrySubmit!()
    await vi.waitFor(() => { draw(); expect(mocks.beta!.submitError).toBeUndefined() })
    expect(mocks.fetch).toHaveBeenCalledOnce()
    expect(mocks.refresh).toHaveBeenCalledTimes(2)
  })

  it('restores a PvP own pick arriving on poll, but does not overwrite a player edit', () => {
    mocks.state = state(true)
    draw()
    expect(mocks.beta!.selectedRegionId).toBeNull()
    expect(mocks.beta!.selectedIndustryId).toBeNull()
    mocks.state.room!.yourPick = { regionId: 'new_urban', categoryId: 'C14' }
    draw(); draw()
    expect(mocks.beta!.selectedRegionId).toBe('new_urban')
    expect(mocks.beta!.selectedIndustryId).toBe('C14')
    expect(mocks.beta!.submitted).toBe(true)
    mocks.beta!.onSelectIndustry('C07'); draw()
    mocks.state.room!.yourPick = { regionId: 'residential', categoryId: 'C01' }
    draw(); draw()
    expect(mocks.beta!.selectedRegionId).toBe('new_urban')
    expect(mocks.beta!.selectedIndustryId).toBe('C07')
    expect(mocks.beta!.submitted).toBe(false)
  })
})

describe('App setup routing and load states', () => {
  it('routes Beta matches to the full picker with one HUD and one main landmark', async () => {
    const html = await loadApp()
    expect(html).toContain('20/20 ngành')
    expect(html).toContain('tcb-setup__top')
    expect(html.match(/class="tc-hud"/g)).toHaveLength(1)
    expect(html.match(/<main\b/g)).toHaveLength(1)
    expect(html).not.toContain('12 tuần')
    expect(mocks.beta!.content).toEqual(betaContent)
  })

  it('keeps an-phu-m1 matches on the unchanged legacy setup', async () => {
    mocks.state!.contentVersion = 'an-phu-m1'
    const html = await loadApp()
    expect(html).toContain('tc-setup__left')
    expect(html).toContain('Nhịp mua:')
    expect(html).not.toContain('tcb-picker__bar')
    expect(mocks.beta).toBeNull()
  })

  it('shows loading, recovers a public-content error via retry, and never shows a fixture picker', async () => {
    mocks.contentFailure = true
    expect(drawApp()).toContain('Đang tải trận đấu')
    await vi.waitFor(() => expect(drawApp()).toContain('Không thể tải trận đấu'))
    expect(mocks.beta).toBeNull()
    mocks.contentFailure = false
    mocks.retry!()
    expect(drawApp()).toContain('Đang tải trận đấu')
    await vi.waitFor(() => expect(drawApp()).toContain('20/20 ngành'))
  })

  it('keeps the PvP setup wait panel and restores your submitted Beta pick', async () => {
    mocks.state = state(true)
    mocks.state.room!.yourPick = { regionId: 'new_urban', categoryId: 'C14' }
    mocks.state.room!.seats[0].ready = true
    const html = await loadApp()
    expect(html).toContain('Chờ người chơi khác')
    expect(html).toContain('Đã chốt khu và ngành')
    expect(html).toContain('Đổi lựa chọn')
    expect(mocks.beta!.selectedRegionId).toBe('new_urban')
    expect(mocks.beta!.selectedIndustryId).toBe('C14')
    expect(mocks.beta!.submitted).toBe(true)
  })
})
