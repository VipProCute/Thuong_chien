/// <reference types="vite/client" />
import { Component, useCallback, useEffect, useRef, useState, type ComponentType, type ErrorInfo, type ReactNode } from 'react'
import type { Phase, WeeklyReport } from '@tc/contracts'
import { AppTabs, BottomTabBar, ErrorState, Hud, LoadingState, ReadyButton, ToastRegion, useShortcuts, useToast } from '@tc/ui'
import { ackReport, ApiError, createMatch, getContent, getMyMatches, getReport, ready, type MyMatch } from './api/client.ts'
import { useDraft } from './api/draft.ts'
import { useMatch } from './api/useMatch.ts'
import { useTechDraft } from './api/useTechDraft.ts'
import { useRiskDraft } from './api/riskDraft.ts'
import RiskMatch from './screens/risk/RiskMatch.tsx'
import ResearchMatch from './screens/data-panels/ResearchMatch.tsx'
import SectorSwitchScreen, { SectorSwitchStatus } from './screens/sector-switch/index.tsx'
import { sectorSwitchProps } from './api/sector-switch.ts'
import { techShopProps } from './api/techShop.tsx'
import TechShop, { TechDraftCash, TechShopShortcut } from './screens/tech-shop/index.tsx'
import './shell/tech-hud.css'
import DmsScreen from './screens/dms/index.tsx'
import ChannelsMatch from './screens/channels/ChannelsMatch.tsx'
import ErpScreen from './screens/erp/index.tsx'
import HrmsScreen from './screens/hrms/index.tsx'
import ReportScreen from './screens/report/index.tsx'
import SetupScreen from './screens/setup/index.tsx'
import SetupBetaScreen from './screens/setup-beta/SetupBetaScreen.tsx'
import LobbyGate from './screens/lobby/LobbyGate.tsx'
import LoginGate from './screens/login/LoginGate.tsx'
import HomeScreen from './screens/home/HomeScreen.tsx'
import { ConnectionAlert, ReadyWaitPanel, ReportAckBar, TakeoverNotice } from './screens/pvp/index.tsx'
import type { PublicContent, Route, ScreenProps } from './screens/types.ts'
import { hasOperationalChrome, routeFor, tabForKey, type Tab } from './shell/routing.ts'
import { shortcutMap } from './shell/shortcuts.ts'
import { matchWeeks } from './shell/duration.ts'
import SeasonCalendar from './shell/SeasonCalendar.tsx'

export const SCREENS: Record<Route, ComponentType<ScreenProps>> = { setup: SetupScreen, dms: DmsScreen, erp: ErpScreen, hrms: HrmsScreen, report: ReportScreen }
export const mayShowDraftToast = (phase: Phase | undefined) => phase === 'PREPARE'
const isDraftToast = (title: string) => ['Đã lưu bản nháp', 'Bản nháp xung đột', 'Không thể lưu bản nháp'].includes(title)
class ScreenErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Routed screen render failed', error, info.componentStack) }
  render() {
    if (this.state.error) return <ErrorState title="Không thể hiển thị màn hình" text={this.state.error.message} retryLabel="Tải lại" onRetry={() => window.location.reload()} />
    return this.props.children
  }
}

export default function App() {
  const [entry] = useState(() => {
    const params = new URL(location.href).searchParams
    const login = params.get('signin') === '1' || params.has('login') || params.has('confirm')
    const lobby = params.has('room') || params.get('pvp') === '1'
    const matchId = params.get('match')
    return { matchId, lobby, login, home: !login && !lobby && !matchId && params.get('pve') !== '1' }
  })
  if (entry.login) return <LoginGate />
  if (entry.home) return <HomeEntry />
  return <GameEntry entry={entry} />
}

function HomeEntry() {
  const [matches, setMatches] = useState<MyMatch[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setLoading(true)
    setFailed(false)
    getMyMatches().then(value => { if (active) setMatches(value) }).catch(() => { if (active) setFailed(true) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])
  return <div className="tc-viewport"><div className="tc-app tc-home-entry"><div className="tc-main"><HomeScreen matches={matches} matchesLoading={loading} matchesFailed={failed} onRetryMatches={() => setAttempt(n => n + 1)} onPve={() => location.assign('?pve=1')} onPvp={() => location.assign('?pvp=1')} onSignIn={() => location.assign('?signin=1')} /></div></div></div>
}

function GameEntry({ entry }: { entry: { matchId: string | null; lobby: boolean } }) {
  const [matchId, setMatchId] = useState(entry.matchId)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (matchId || entry.lobby) return
    let active = true
    createMatch({ contentVersion: 'an-phu-beta', weeks: 52, mode: 'STANDARD_PVE' }).then(({ state }) => {
      if (!active) return
      const url = new URL(location.href)
      url.searchParams.set('match', state.matchId)
      history.replaceState(history.state, '', url)
      setMatchId(state.matchId)
    }).catch(cause => { if (active) setError(cause) })
    return () => { active = false }
  }, [matchId, attempt, entry.lobby])
  if (!matchId && entry.lobby) return <LobbyGate />
  if (error) return <div className="tc-viewport"><div className="tc-app"><main className="tc-main"><ErrorState title="Không thể tạo trận đấu" text={error instanceof TypeError ? 'Không kết nối được máy chủ. Kiểm tra máy chủ đã chạy rồi thử lại.' : error instanceof Error ? error.message : 'Vui lòng thử lại.'} onRetry={() => { setError(null); setAttempt(n => n + 1) }} /></main></div></div>
  if (!matchId) return <div className="tc-viewport"><div className="tc-app"><main className="tc-main"><LoadingState title="Đang tạo trận đấu…" /></main></div></div>
  return <MatchShell matchId={matchId} />
}

function MatchShell({ matchId }: { matchId: string }) {
  const [confirmed, setConfirmed] = useState(false)
  const { state, secondsLeft, error, errorCount, refresh } = useMatch(matchId)
  const draft = useDraft(matchId, state?.round ?? 0, state?.version ?? 0, state?.room ? state.company.id : undefined)
  const ownSeat = state?.room?.seats.find(seat => seat.you)
  const seatReady = confirmed || Boolean(ownSeat?.ready)
  const [content, setContent] = useState<PublicContent | null>(null)
  const [contentError, setContentError] = useState<unknown>(null)
  const [contentAttempt, setContentAttempt] = useState(0)
  const [report, setReport] = useState<WeeklyReport | null>(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState<unknown>(null)
  const [reportAttempt, setReportAttempt] = useState(0)
  const [tab, setTab] = useState<Tab>('dms')
  const [focusClusterId, setFocusClusterId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [shopOpen, setShopOpen] = useState(false)
  const [channelsOpen, setChannelsOpen] = useState(false)
  const [extraPanel, setExtraPanel] = useState<'risk' | 'data' | 'sector' | null>(null)
  const panelTrigger = useRef<HTMLElement | null>(null)
  const techPreview = useTechDraft(state, draft, seatReady || busy)
  const techDraft = useRiskDraft(state, draft, seatReady || busy, techPreview)
  const [acknowledgedRound, setAcknowledgedRound] = useState<number | null>(null)
  const ackPending = useRef(false)
  const [ackBusy, setAckBusy] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const lastRoute = useRef<Route>('setup')
  const { toasts, show, dismiss } = useToast()
  const resolving = state?.phase === 'LOCKED' || state?.phase === 'RESOLVING'
  const route = resolving ? (state.room && lastRoute.current === 'setup' ? 'dms' : lastRoute.current) : routeFor(state?.phase ?? 'SETUP', tab)
  const hasRiskPanel = route !== 'setup' && Boolean(content?.risk || state?.risk)
  const hasDataPanel = route !== 'setup' && Boolean(content?.research || state?.research)
  const hasSectorPanel = route !== 'setup' && Boolean(state?.sector)
  useEffect(() => {
    const available = extraPanel === 'risk' ? hasRiskPanel : extraPanel === 'data' ? hasDataPanel : extraPanel === 'sector' ? hasSectorPanel : false
    if (!available) {
      setExtraPanel(null)
      panelTrigger.current = null
    }
  }, [extraPanel, hasRiskPanel, hasDataPanel, hasSectorPanel])

  useEffect(() => {
    let active = true
    getContent(matchId).then(value => { if (active) { setContent(value); setContentError(null) } }).catch(cause => { if (active) setContentError(cause) })
    return () => { active = false }
  }, [matchId, contentAttempt])
  useEffect(() => {
    if (!state) return
    const round = state.phase === 'REPORT' || state.phase === 'FINISHED' ? state.round : state.round - 1
    setReport(null)
    setReportError(null)
    if (round < 1) { setReportLoading(false); return }
    let active = true
    setReportLoading(true)
    getReport(matchId, round).then(value => { if (active) setReport(value.report) }).catch(cause => { if (active) { setReportError(cause); show({ title: 'Không tải được báo cáo', text: cause instanceof Error ? cause.message : 'Vui lòng thử lại.', tone: 'warn' }) } }).finally(() => { if (active) setReportLoading(false) })
    return () => { active = false }
  }, [matchId, state?.round, state?.phase, reportAttempt, show])
  useEffect(() => { setConfirmed(false) }, [state?.round, state?.phase])
  useEffect(() => {
    if (!mayShowDraftToast(state?.phase)) toasts.filter(toast => isDraftToast(toast.title)).forEach(toast => dismiss(toast.id))
  }, [state?.phase, toasts, dismiss])
  useEffect(() => {
    if (draft.status !== 'conflict') return
    show({ title: 'Bản nháp xung đột', text: 'Đang tải lại trạng thái mới nhất.', tone: 'warn' })
    void refresh().catch(() => {})
  }, [draft.status, refresh, show])
  useEffect(() => {
    if (draft.status === 'error') show({ title: 'Không thể lưu bản nháp', text: 'Vui lòng thử lại.', tone: 'danger' })
  }, [draft.status, show])
  const navigate = useCallback((to: Route, options?: { clusterId?: string }) => {
    if (to === 'dms' || to === 'erp' || to === 'hrms') setTab(to)
    setShopOpen(false)
    setChannelsOpen(false)
    setExtraPanel(null)
    setFocusClusterId(options?.clusterId ?? null)
  }, [])
  const openShop = () => { setTab('erp'); setShopOpen(true); setChannelsOpen(false); setExtraPanel(null); setFocusClusterId(null) }
  const changeTab = (next: Tab) => { setTab(next); setShopOpen(false); setChannelsOpen(false); setExtraPanel(null) }
  const openPanel = (next: 'risk' | 'data' | 'sector') => {
    panelTrigger.current = document.activeElement as HTMLElement | null
    setExtraPanel(next); setShopOpen(false); setChannelsOpen(false); setFocusClusterId(null)
  }
  const closePanel = () => {
    setExtraPanel(null)
    if (panelTrigger.current?.isConnected) panelTrigger.current.focus()
    panelTrigger.current = null
  }
  useEffect(() => {
    if (extraPanel) document.getElementById('match-panel-heading')?.focus()
  }, [extraPanel])
  const submit = async () => {
    if (!state || state.phase !== 'PREPARE' || busy || techDraft.pending || techDraft.error || (state.room ? seatReady : confirmed)) return
    setBusy(true)
    try {
      const saved = await draft.save()
      if (!saved) {
        // Conflicts are reported by the draft-status effect after the refresh.
        return
      }
      if (saved.rejected.length) {
        for (const rejection of saved.rejected) show({ title: 'Lệnh bị từ chối', text: rejection.reason, tone: 'danger' })
        await refresh()
        return
      }
      show({ title: 'Đã lưu bản nháp', tone: 'ok' })
      await ready(matchId, state.round, { expectedVersion: saved.version, idempotencyKey: crypto.randomUUID() })
      draft.markCommitted() // R03-03: keep the local draft until Ready is confirmed
      setConfirmed(true)
      await refresh()
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        show({ title: 'Trạng thái đã thay đổi', text: 'Đang tải lại trạng thái mới nhất.', tone: 'warn' })
        await refresh().catch(() => {})
      } else show({ title: 'Không thể xác nhận', text: cause instanceof Error ? cause.message : 'Vui lòng thử lại.', tone: 'danger' })
    } finally { setBusy(false) }
  }
  const acknowledge = async () => {
    if (!state?.room || state.phase !== 'REPORT' || ownSeat?.ready || acknowledgedRound === state.round || ackPending.current) return
    ackPending.current = true
    setAckBusy(true)
    try {
      await ackReport(matchId, state.round)
      setAcknowledgedRound(state.round)
      await refresh()
    } catch (cause) {
      show({ title: 'Không thể xác nhận báo cáo', text: cause instanceof Error ? cause.message : 'Vui lòng thử lại.', tone: 'danger' })
    } finally { ackPending.current = false; setAckBusy(false) }
  }
  const retryConnection = async () => {
    setRetrying(true)
    try { await refresh() } catch { /* Polling continues after a failed manual retry. */ }
    finally { setRetrying(false) }
  }
  const actions = {
    ready: () => { void submit() },
    marketplace: () => show({ title: 'Marketplace · Sắp có', tone: 'warn' }),
    close: () => setFocusClusterId(null),
  }
  const pickTab = (key: '1' | '2' | '3') => () => { const to = tabForKey(state?.phase ?? 'SETUP', key); if (to) navigate(to) }
  useShortcuts({ '1': pickTab('1'), '2': pickTab('2'), '3': pickTab('3'), m: actions[shortcutMap.m], Escape: actions[shortcutMap.Escape] })
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onEnter = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.key !== 'Enter' || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return
      if (target?.closest?.('input, textarea, select, button, a[href], summary, [role="button"], [role="link"], [role="radio"], [role="tab"], [contenteditable]:not([contenteditable="false"])') || target?.isContentEditable) return
      if (state?.phase !== 'PREPARE') return
      event.preventDefault()
      actions.ready()
    }
    window.addEventListener('keydown', onEnter)
    return () => window.removeEventListener('keydown', onEnter)
  })

  const retry = () => { setContentError(null); setContentAttempt(n => n + 1); void refresh().catch(() => {}) }
  if ((!state || !content) && (error || contentError)) return <div className="tc-viewport"><div className="tc-app"><main className="tc-main"><ErrorState title="Không thể tải trận đấu" text={(error || contentError) instanceof Error ? ((error || contentError) as Error).message : 'Vui lòng thử lại.'} onRetry={retry} /></main></div></div>
  if (!state || !content) return <div className="tc-viewport"><div className="tc-app"><main className="tc-main"><LoadingState title="Đang tải trận đấu…" /></main></div></div>

  const operationalPhase = hasOperationalChrome(state.phase)
  if (!resolving) lastRoute.current = route
  const Screen = route === 'setup' && state.contentVersion === 'an-phu-beta' ? SetupBetaScreen : SCREENS[route]
  const draftLocked = state.phase !== 'SETUP' && (state.phase !== 'PREPARE' || seatReady || busy)
  const screenDraft = draftLocked ? { ...draft, add: () => {}, replace: () => {}, remove: () => {}, undo: () => {}, clear: () => {} } : draft
  const props: ScreenProps = { view: { state }, content, companyId: state.company.id, draft: screenDraft, report, focusClusterId, navigate, refresh }
  const readyState = state.phase !== 'PREPARE' || busy || techDraft.pending || techDraft.error ? 'locked' : (state.room ? seatReady : confirmed) ? 'confirmed' : 'idle'
  const hasTech = Boolean(state.tech && content.tech && operationalPhase)
  const showingShop = hasTech && route === 'erp' && shopOpen
  const techProps = hasTech ? techShopProps({ state, preview: techDraft.state, content: content.tech!, draft: screenDraft,
    rejected: techDraft.rejected, pending: techDraft.pending, error: techDraft.error,
    lockedReason: draftLocked ? 'Đã chốt hoặc đã hết pha chuẩn bị; không thể sửa công nghệ.' : undefined,
    onRetry: () => { void refresh().then(() => techDraft.retry()).catch(() => {}) }, onBack: () => setShopOpen(false),
  }) : null
  const waiting = Boolean(state.room && ((state.phase === 'PREPARE' && seatReady) || resolving))
  const alertCount = report?.alerts.length ?? 0
  const phaseLabel = { SETUP: 'Chọn khu', PREPARE: 'Chuẩn bị', LOCKED: 'Đã chốt', RESOLVING: 'Đang chạy', REPORT: 'Báo cáo', FINISHED: 'Kết thúc' }[state.phase]
  const showingExtraPanel = (extraPanel === 'risk' && hasRiskPanel) || (extraPanel === 'data' && hasDataPanel) || (extraPanel === 'sector' && hasSectorPanel)
  const showingChannels = Boolean(!showingExtraPanel && state.channels && channelsOpen && (route === 'dms' || route === 'erp'))
  const screenLabel = showingExtraPanel ? extraPanel === 'sector' ? 'Chuyển ngành giữa trận' : extraPanel === 'risk' ? 'Rủi ro và bảo hiểm' : 'Dữ liệu và nghiên cứu' : showingChannels ? `${tab.toUpperCase()} · Kênh bán` : showingShop ? 'ERP · Cửa hàng công nghệ' : { setup: 'Chọn khu và ngành', dms: 'DMS · Điều hành kinh doanh', erp: 'ERP · Kho và tài chính', hrms: 'HRMS · Nhân sự', report: 'Báo cáo tuần' }[route]
  const advancedSync = { preview: techDraft.state, pending: techDraft.pending, error: techDraft.error, rejected: techDraft.rejected,
    lockedReason: draftLocked ? 'Đã chốt hoặc đã hết pha chuẩn bị.' : undefined, onRetry: () => { retry(); techDraft.retry() } }
  const sectorProps = sectorSwitchProps({ state, content, draft: screenDraft, sync: advancedSync, report,
    onStay: () => { closePanel(); navigate('dms') } })
  const screen = showingExtraPanel ? <section id="match-panel-heading" tabIndex={-1} aria-label={screenLabel}>
    {extraPanel === 'sector' ? <SectorSwitchScreen key={`${state.matchId}:${state.company.id}:${state.round}`} {...sectorProps} />
      : extraPanel === 'risk' ? <RiskMatch state={state} content={content} draft={screenDraft} sync={techDraft}
      lockedReason={draftLocked ? 'Đã chốt hoặc đã hết pha chuẩn bị.' : undefined}
      onRetry={() => { retry(); techDraft.retry() }} onBack={closePanel}
      onOpenChannels={state.channels ? () => { setTab('dms'); setExtraPanel(null); setChannelsOpen(true) } : undefined} onOpenTech={hasTech ? openShop : undefined} />
      : <ResearchMatch key={state.matchId} {...props} onBack={closePanel} onOpenShop={hasTech ? openShop : undefined} />}
  </section> : showingChannels ? <ChannelsMatch key={`${state.matchId}:${state.company.id}:${state.round}`} state={state} preview={techDraft.state} content={content} draft={screenDraft}
    rejected={techDraft.rejected} pending={techDraft.pending} error={techDraft.error} mode={route === 'erp' ? 'erp' : 'dms'}
    lockedReason={draftLocked ? 'Đã chốt hoặc đã hết pha chuẩn bị; không thể sửa kênh bán.' : undefined}
    onRetry={() => { retry(); techDraft.retry() }} onBack={() => setChannelsOpen(false)} onOpenTech={openShop} onViewChange={setTab} />
    : showingShop && techProps ? <div className="tc-page"><TechShop {...techProps} /></div>
    : route === 'erp' ? <ErpScreen {...props} onOpenTech={hasTech ? openShop : undefined} erpAdvancedSync={advancedSync} />
    : route === 'dms' ? <DmsScreen {...props} onOpenChannels={state.channels ? () => setChannelsOpen(true) : undefined} dmsAdvancedSync={advancedSync} />
    : route === 'hrms' ? <HrmsScreen {...props} hrmsAdvancedSync={advancedSync} /> : <Screen {...props} />
  return <div className="tc-viewport"><div className={`tc-app${hasTech ? ' tc-app--tech' : ''}`}>
    <style>{'.tc-match-panels { display: flex; flex-wrap: wrap; gap: var(--tc-space-2); padding-bottom: 0; } .tc-match-panels .tc-btn { min-height: var(--tc-touch); max-width: 100%; white-space: normal; } #match-panel-heading:focus-visible { outline: 3px solid var(--tc-focus); outline-offset: -3px; } @container tc (max-width: 767px) { :is(.tc-dms, .tc-hrms) .tc-stepper--sm .tc-stepper__btn { width: var(--tc-touch); min-width: var(--tc-touch); min-height: var(--tc-touch); } }'}</style>
    <div className="tc-sr-only" role="status" aria-live="polite" aria-atomic="true">Tuần {Math.max(1, state.round)} · {phaseLabel} · {screenLabel}</div>
    <div className="tc-match-hud"><Hud week={Math.max(1, state.round)} totalWeeks={matchWeeks(state)} phase={phaseLabel} secondsLeft={secondsLeft} cash={hasTech ? state.company.cash : report?.kpi.cash ?? state.company.cash} profit={report?.kpi.profitLastWeek ?? 0} marketShare={(report?.kpi.marketShareBps ?? 0) / 100} stockDays={report?.kpi.stockDays ?? 0} alertCount={alertCount} onAlerts={() => navigate('dms')} />
      {hasTech && <div className="tc-tech-hud" aria-label="Công nghệ và tiền mặt dự thảo"><div aria-live="polite" aria-busy={techDraft.pending}><TechDraftCash cash={state.company.cash} draftCash={techDraft.state?.company.cash} />{techDraft.pending && <small> · Đang kiểm tra…</small>}{techDraft.error && <small> · Chưa xác thực bản nháp</small>}</div><TechShopShortcut onOpen={openShop} /></div>}
    </div>
    {state.room && <div hidden={state.phase !== 'PREPARE' || seatReady} className="tc-page" style={{ paddingTop: 'var(--tc-space-2)', paddingBottom: 0 }}><TakeoverNotice seconds={10} /></div>}
    {operationalPhase && <div className="tc-subbar"><AppTabs active={tab} onChange={changeTab} alerts={{ dms: alertCount > 0 }} /><div className="tc-subbar__end"><span className="tc-subbar__hint">Hết giờ: lệnh đã xác nhận tự chốt</span><ReadyButton state={readyState} onToggle={() => { void submit() }} /></div></div>}
    <main className={`tc-main${state.room ? ' tc-pvp-match' : ''}`} id="main">
      {(hasRiskPanel || hasDataPanel || hasSectorPanel) && <nav className="tc-page tc-row tc-row--wrap tc-match-panels" aria-label="Dữ liệu, rủi ro và chuyển ngành">
        {hasRiskPanel && <button type="button" className="tc-btn" aria-pressed={showingExtraPanel && extraPanel === 'risk'} onClick={() => openPanel('risk')}>Rủi ro và bảo hiểm</button>}
        {hasDataPanel && <button type="button" className="tc-btn" aria-pressed={showingExtraPanel && extraPanel === 'data'} onClick={() => openPanel('data')}>Dữ liệu và nghiên cứu</button>}
        {hasSectorPanel && <button type="button" className="tc-btn" aria-pressed={showingExtraPanel && extraPanel === 'sector'} onClick={() => openPanel('sector')}>Chuyển ngành</button>}
      </nav>}
      {hasSectorPanel && !(showingExtraPanel && extraPanel === 'sector') && (route === 'dms' || route === 'erp' || route === 'report') && <div className="tc-page"><SectorSwitchStatus {...sectorProps} /></div>}
      {(state.phase === 'PREPARE' || state.phase === 'LOCKED') && matchWeeks(state) > 12 && <details className="tc-page"><summary className="tc-btn">Lịch mùa vụ {matchWeeks(state)} tuần</summary><SeasonCalendar state={state} content={content} /></details>}
      {!state.room && Boolean(error) && <ErrorState title="Không thể cập nhật trận đấu" text={error instanceof Error ? error.message : 'Vui lòng thử lại.'} onRetry={() => { void refresh().catch(() => {}) }} />}
      {state.room && (errorCount >= 2 || waiting || (state.phase === 'SETUP' && ownSeat?.ready) || state.phase === 'REPORT') && <div className="tc-page" style={{ paddingBottom: 0 }}>
        {errorCount >= 2 && <ConnectionAlert retrying={retrying} onRetry={() => { void retryConnection() }} />}
        {state.phase === 'SETUP' && ownSeat?.ready && <section aria-label="Chờ người chơi khác"><h2 className="tc-card__title">Đã chốt khu và ngành — chờ người chơi khác</h2><ReadyWaitPanel seats={state.room.seats} phase="PREPARE" secondsLeft={secondsLeft ?? 0} /></section>}
        {waiting && <ReadyWaitPanel seats={state.room.seats.map(seat => seat.you && seatReady ? { ...seat, ready: true } : seat)} phase={resolving ? 'RESOLVING' : 'PREPARE'} secondsLeft={secondsLeft ?? 0} />}
        {state.phase === 'REPORT' && <ReportAckBar seats={state.room.seats} acknowledged={Boolean(ownSeat?.ready) || acknowledgedRound === state.round} secondsLeft={secondsLeft ?? 0} busy={ackBusy} onAck={() => { void acknowledge() }} />}
      </div>}
      {resolving && !state.room && <div className="tc-page" role="status">Đang chạy 7 ngày…</div>}
      {/* The report screen is separately owned; suppress its PvE-only action at the shell boundary. */}
      {state.room && <style>{'.tc-pvp-match .tc-report-next { display: none; }'}</style>}
      {!showingExtraPanel && route === 'report' && state.phase !== 'FINISHED' && (reportLoading || reportError) ? <div className="tc-page">{reportError ? <ErrorState title="Không tải được báo cáo" text={reportError instanceof Error ? reportError.message : 'Vui lòng thử lại.'} onRetry={() => { setReportError(null); setReportLoading(true); setReportAttempt(n => n + 1) }} /> : <LoadingState title="Đang tải báo cáo…" />}</div> : operationalPhase ? <fieldset disabled={draftLocked && !showingChannels && !showingExtraPanel} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <ScreenErrorBoundary key={showingExtraPanel ? extraPanel : showingShop ? 'tech' : route}>{screen}</ScreenErrorBoundary>
      </fieldset> : <ScreenErrorBoundary key={showingExtraPanel ? extraPanel : showingShop ? 'tech' : route}>{screen}</ScreenErrorBoundary>}
    </main>
    {operationalPhase && <div className="tc-bottom"><div className="tc-dock"><ReadyButton state={readyState} onToggle={() => { void submit() }} /></div><BottomTabBar active={tab} onChange={changeTab} alerts={{ dms: alertCount > 0 }} /></div>}
    <ToastRegion toasts={toasts.filter(toast => !isDraftToast(toast.title) || mayShowDraftToast(state.phase))} dismiss={dismiss} />
  </div></div>
}
