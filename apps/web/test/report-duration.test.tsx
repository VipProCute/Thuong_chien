import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FinalRankedResultSchema, fixtureContentMini, fixtureInventoryCase, type MatchWeeks, type OwnerMatchState, type WeeklyReport } from '@tc/contracts'
import type { ScreenProps } from '../src/screens/types.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

const mocks = vi.hoisted(() => ({ getReport: vi.fn(), nextWeek: vi.fn(), retry: null as (() => void) | null, advance: null as (() => void) | null }))
vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
vi.mock('../src/api/client.ts', async importOriginal => ({ ...await importOriginal<typeof import('../src/api/client.ts')>(), getReport: mocks.getReport, nextWeek: mocks.nextWeek }))
vi.mock('@tc/ui', async importOriginal => {
  const actual = await importOriginal<typeof import('@tc/ui')>()
  return { ...actual,
    ErrorState: (props: Parameters<typeof actual.ErrorState>[0]) => { mocks.retry = props.onRetry; return actual.ErrorState(props) },
    Button: (props: Parameters<typeof actual.Button>[0]) => { mocks.advance = props.onClick as () => void; return <button {...props} /> },
  }
})
import ReportScreen from '../src/screens/report/index.tsx'
import MatchSummary from '../src/screens/report/summary.tsx'

const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
function report(round: number): WeeklyReport {
  return { matchId: snapshot.matchId, companyId: companies[0].id, round, kpi: { cash: round * 100, profitLastWeek: round, marketShareBps: round * 100 },
    alerts: [], clusterSku: [], revenue: 0, shelfValueSold: 0, cashCollected: 0, receivablesOpen: 0, wages: 0, competitors: [] }
}
function props(round: number, weeks?: MatchWeeks, phase: OwnerMatchState['phase'] = 'REPORT'): ScreenProps {
  const state: OwnerMatchState = { ...snapshot, phase, phaseDeadline: null, round, weeks, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
  return { view: { state }, content: fixtureContentMini, companyId: state.company.id, report: report(round), focusClusterId: null,
    draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: vi.fn().mockResolvedValue(undefined) }
}
const rankedIds = ['human-other', companies[0].id, ...Array.from({ length: 6 }, (_, i) => `beta-npc-${i}`)]
function finalResult(weeks: MatchWeeks = 52) {
  return FinalRankedResultSchema.parse({ round: weeks, rankings: rankedIds.map((companyId, i) => {
    const component = i === 0 ? 20_000 : i === 1 ? 10_000 : 0
    return { companyId, rank: i + 1, insolvent: i === 7, equityVnd: 1_000_000_000, technologyLiquidationVnd: 0, cumulativeProfitVnd: 500_000_000,
      lastFourWeekShareBps: 1250, mandatoryOpex4WeeksVnd: 20_000_000, operatingCashFlow4WeeksVnd: 30_000_000, debtServiceDue4WeeksVnd: 0,
      cashCoverageBps: component, debtServiceBps: component, componentsBps: { equity: component, profit: component, marketShare: component, resilience: component },
      weightedPartsBps: { equity: component * .45, profit: component * .30, marketShare: component * .15, resilience: component * .10 }, scoreBps: component,
      tieBreakReason: i === 7 ? null : 'COMPANY_ID' }
  }) })
}
function finishedProps(weeks: MatchWeeks = 52) {
  const p = props(weeks, weeks, 'FINISHED')
  p.view.state.finalResult = finalResult(weeks)
  p.view.state.company = { ...p.view.state.company, name: 'Người chơi Linh' }
  p.view.state.competitors = rankedIds.filter(id => id !== p.companyId).map((companyId, i) => ({ companyId, name: i === 0 ? 'Người chơi An' : `Công ty ${i + 1}`, regionId: null, categoryId: null, observedPrices: [], marketShareBps: null, activeOutletCount: 0 }))
  p.view.state.room = { matchId: snapshot.matchId, weeks, status: 'FINISHED', isHost: false, seats: [
    { name: 'Người chơi An', you: false, connected: true, ready: false }, { name: 'Người chơi Linh', you: true, connected: true, ready: false },
  ] }
  return p
}

type ElementProps = { children?: ReactNode; onChange?: (event: { target: { value: string } }) => void }
function elements(node: ReactNode, type: string): ReactElement<ElementProps>[] {
  if (!isValidElement<ElementProps>(node)) return []
  return [...(node.type === type ? [node] : []), ...Children.toArray(node.props.children).flatMap(child => elements(child, type))]
}
function screen(p: ScreenProps) {
  return renderHooks(() => {
    const controller = ReportScreen(p)
    const tree = (controller.type as (props: typeof controller.props) => ReactNode)(controller.props)
    return { tree, html: renderToStaticMarkup(tree) }
  })
}
const select = (p: ScreenProps, round: number | '') => elements(screen(p).tree, 'select')[0]!.props.onChange!({ target: { value: String(round) } })
const summary = (weeks: MatchWeeks) => renderHooks(() => renderToStaticMarkup(<MatchSummary matchId={snapshot.matchId} startingCash={100} weeks={weeks} />))

beforeEach(() => {
  mocks.getReport.mockReset().mockImplementation(async (_matchId: string, round: number) => ({ report: report(round) }))
  mocks.nextWeek.mockReset().mockResolvedValue(undefined)
  mocks.retry = null
  mocks.advance = null
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=52`)
  resetHooks()
})

describe('T210 duration-aware match summary', () => {
  it.each([12, 26, 52] as const)('loads every report and includes week %i in totals and history', async weeks => {
    expect(summary(weeks)).toContain(`Đang tải báo cáo ${weeks} tuần…`)
    expect(mocks.getReport).toHaveBeenCalledTimes(weeks)
    expect(mocks.getReport.mock.calls.map(call => call[1])).toEqual(Array.from({ length: weeks }, (_, i) => i + 1))
    await vi.waitFor(() => expect(summary(weeks)).toContain(`Tổng lợi nhuận ${weeks} tuần`))
    const html = summary(weeks)
    expect(html).toContain(`${weeks} tuần đã kết thúc`)
    expect(html).toContain(`>+${(weeks * (weeks + 1) / 2).toLocaleString('vi-VN')}đ<`)
    expect(html).toContain(`>${(weeks * 100).toLocaleString('vi-VN')}đ<`)
    expect(html).toContain(`>${weeks}%<`)
    expect(html.match(/<tr(?:\s|>)/g)).toHaveLength(weeks + 1)
    expect(html).toContain(`<td>${weeks}</td>`)
    if (weeks !== 12) expect(html).not.toContain('12 tuần')
  })

  it('does not display partial totals after a failed week and retries the full 52-week history', async () => {
    mocks.getReport.mockImplementation(async (_matchId: string, round: number) => {
      if (round === 40) throw new Error('offline week 40')
      return { report: report(round) }
    })
    summary(52)
    await vi.waitFor(() => expect(summary(52)).toContain('Không thể tải tổng kết trận đấu'))
    expect(summary(52)).toContain('offline week 40')
    expect(summary(52)).not.toContain('Tổng lợi nhuận 52 tuần')
    mocks.getReport.mockImplementation(async (_matchId: string, round: number) => ({ report: report(round) }))
    mocks.retry!()
    expect(summary(52)).toContain('Đang tải báo cáo 52 tuần…')
    await vi.waitFor(() => expect(summary(52)).toContain('Tổng lợi nhuận 52 tuần'))
    expect(mocks.getReport).toHaveBeenCalledTimes(104)
  })
})

describe('T257a live ranked summary', () => {
  it.each([26, 52] as const)('renders all eight final ranks, human names, 0–200 parts and server-weighted contributions for %i weeks', weeks => {
    const p = finishedProps(weeks), html = screen(p).html
    expect(html).toContain(`Tổng kết ${weeks} tuần`)
    expect(html).toContain('Xếp hạng 8 công ty')
    expect(html.match(/class="s52-rank__row /g)).toHaveLength(8)
    expect(html).toContain('Hạng 2')
    expect(html).toContain('Người chơi An')
    expect(html).toContain('Người chơi Linh')
    expect(html).toContain('s52-rank__row--me')
    expect(html).toContain('s52-rank__row--out')
    expect(html).toContain('Mất khả năng thanh toán')
    expect(html).toContain('Điểm cuối: 100 / 200')
    expect(html).toContain('200 / 200')
    expect(html).toContain('Cấu thành điểm: Vốn chủ 90, Lãi lũy kế 60, Thị phần 30, Chống chịu 20; tổng 200 trên 200')
    expect(html).toContain('Cấu thành điểm: Vốn chủ 45, Lãi lũy kế 30, Thị phần 15, Chống chịu 10; tổng 100 trên 200')
    expect(html).toContain('Vốn chủ, đã nhân trọng số 45%: ')
    expect(html).toContain('Lãi lũy kế, đã nhân trọng số 30%: ')
    expect(html).toContain('Thị phần, đã nhân trọng số 15%: ')
    expect(html).toContain('Chống chịu, đã nhân trọng số 10%: ')
    expect(html).not.toContain('Lợi nhuận theo quý')
    expect(html).not.toContain('Khoảnh khắc then chốt')
    expect(mocks.getReport).not.toHaveBeenCalled()
  })

  it.each(['owner', 'report', 'loaded'] as const)('renders v2 tiers and parts through the %s final-result path', async source => {
    const p = finishedProps(), result = p.view.state.finalResult!
    const row = result.rankings.find(row => row.companyId === p.companyId)!
    row.scoreBps = 10875
    row.v2 = { tier: 'A', parProfitVnd: 480000000, profitVsParBps: 10416, seatShareBps: 6000, evaVnd: 450000000,
      componentsBps: { profitVsPar: 10500, seatShare: 11000, capital: 9500, resilience: 13333 },
      weightedPartsBps: { profitVsPar: 5250, seatShare: 2200, capital: 1425, resilience: 2000 } }
    expect(FinalRankedResultSchema.safeParse(result).success).toBe(true)
    if (source !== 'owner') {
      delete p.view.state.finalResult
      if (source === 'report') p.report!.finalResult = result
      else mocks.getReport.mockResolvedValue({ report: { ...report(52), finalResult: result } })
    }
    if (source === 'loaded') {
      expect(screen(p).html).toContain('Đang tải bảng xếp hạng cuối trận…')
      await vi.waitFor(() => expect(screen(p).html).toContain('aria-label="Hạng A"'))
    }
    const html = screen(p).html
    expect(html).toContain('aria-label="Hạng A"')
    expect(html).toContain('Lợi nhuận / điểm chuẩn: <strong>104,16%</strong>')
    expect(html).toContain('Điểm cuối: 108,75 / 200')
    expect(html).toContain('Cấu thành điểm: Lợi nhuận so chuẩn 52,5, Thị phần trong ghế 22, Hiệu quả vốn 14,25, Sức chống chịu 20; tổng 108,75 trên 200')
    expect(html).toContain('aria-label="Lợi nhuận so chuẩn, đã nhân trọng số 50%: 52,5; điểm thành phần 105 trên 200"')
    expect(html).toContain('aria-label="Thị phần trong ghế, đã nhân trọng số 20%: 22;')
    expect(html).toContain('aria-label="Hiệu quả vốn, đã nhân trọng số 15%: 14,25;')
    expect(html).toContain('aria-label="Sức chống chịu, đã nhân trọng số 15%: 20;')
    if (source !== 'loaded') expect(mocks.getReport).not.toHaveBeenCalled()
  })

  it('shows report seasons and only that report’s visible news, not the current owner news', () => {
    const p = props(25, 52)
    p.view.state.startWeekOfYear = 50
    p.view.state.marketNews = [{ kind: 'EVENT', id: 'current', name: 'Tin hiện tại', text: 'Tin hiện tại.', regionIds: [], categoryIds: [], weeksLeft: 1 }]
    p.content = { ...p.content, seasons: [{ id: 'wrap', name: 'Mùa qua năm thật', fromWeek: 51, toWeek: 2, scope: {}, effects: [] }] }
    p.report!.marketNews = [{ kind: 'WARNING', id: 'report', name: 'Tin báo cáo thật', text: 'Tin báo cáo.', regionIds: [], categoryIds: [], weeksLeft: 2 }]
    const html = screen(p).html
    expect(html).toContain('Lịch mùa vụ · Tuần 25/52')
    expect(html).toContain('Mùa qua năm thật')
    expect(html).toContain('Tin báo cáo thật')
    expect(html).not.toContain('Tin hiện tại')
    expect(html).not.toContain('s52-summary')
  })

  it('uses an already loaded final report when the owner view has no result', () => {
    const p = finishedProps()
    p.report!.finalResult = p.view.state.finalResult
    delete p.view.state.finalResult
    expect(screen(p).html).toContain('Xếp hạng 8 công ty')
    expect(mocks.getReport).not.toHaveBeenCalled()
  })

  it('never shows final standings during an unfinished match', () => {
    const p = props(25, 52)
    const html = screen(p).html
    expect(html).toContain('Báo cáo tuần 25/52')
    expect(html).not.toContain('Bảng xếp hạng cuối trận')
    expect(html).not.toContain('s52-win')
    expect(mocks.getReport).not.toHaveBeenCalled()
  })

  it('loads only the final report, shows errors, and retries without computing scores locally', async () => {
    const p = finishedProps()
    const result = p.view.state.finalResult
    delete p.view.state.finalResult
    mocks.getReport.mockRejectedValueOnce(new Error('offline final'))
    expect(screen(p).html).toContain('Đang tải bảng xếp hạng cuối trận…')
    await vi.waitFor(() => expect(screen(p).html).toContain('offline final'))
    expect(screen(p).html).toContain('role="alert"')
    expect(screen(p).html).not.toContain('s52-rank__row')
    mocks.getReport.mockResolvedValue({ report: { ...report(52), finalResult: result } })
    mocks.retry!()
    expect(screen(p).html).toContain('Đang tải bảng xếp hạng cuối trận…')
    await vi.waitFor(() => expect(screen(p).html).toContain('Xếp hạng 8 công ty'))
    expect(mocks.getReport.mock.calls).toEqual([[snapshot.matchId, 52], [snapshot.matchId, 52]])
  })

  it('shows a retryable error rather than inventing standings if the final DTO is missing', async () => {
    const p = finishedProps()
    delete p.view.state.finalResult
    screen(p)
    await vi.waitFor(() => expect(screen(p).html).toContain('Máy chủ chưa trả bảng xếp hạng cuối trận'))
    expect(screen(p).html).not.toContain('s52-rank__row')
  })

  it('keeps the 12-week M1 end state and full weekly totals even when a final result is present', async () => {
    const p = finishedProps(12)
    expect(screen(p).html).toContain('Đang tải báo cáo 12 tuần…')
    await vi.waitFor(() => expect(screen(p).html).toContain('Tổng lợi nhuận 12 tuần'))
    const html = screen(p).html
    expect(html).toContain('Kết quả từng tuần')
    expect(html).not.toContain('Bảng xếp hạng cuối trận')
    expect(html).not.toContain('s52-quarters')
    expect(mocks.getReport).toHaveBeenCalledTimes(12)
  })
})

describe('T210 report history and next-week controls', () => {
  it.each([12, 52] as const)('offers completed history for %i weeks, loading and retry without advancing an old report', async weeks => {
    const p = props(weeks - 1, weeks)
    const initial = screen(p)
    expect(initial.html).toContain(`<label class="tc-field"><span class="tc-field__label">Xem báo cáo</span><select`)
    expect(elements(initial.tree, 'option')).toHaveLength(weeks - 1)
    expect(initial.html).toContain(`Báo cáo tuần ${weeks - 1}/${weeks}`)
    expect(initial.html).toContain('Tuần tiếp')
    expect(mocks.getReport).not.toHaveBeenCalled()
    mocks.getReport.mockRejectedValueOnce(new Error('offline history'))
    select(p, 1)
    expect(screen(p).html).toContain('Đang tải báo cáo tuần 1…')
    expect(screen(p).html).not.toContain('Tuần tiếp')
    await vi.waitFor(() => expect(screen(p).html).toContain('Không thể tải báo cáo tuần 1'))
    expect(screen(p).html).toContain('role="alert"')
    mocks.retry!()
    expect(screen(p).html).toContain('Đang tải báo cáo tuần 1…')
    await vi.waitFor(() => expect(screen(p).html).toContain(`Báo cáo tuần 1/${weeks}`))
    expect(screen(p).html).not.toContain('Tuần tiếp')
    expect(mocks.getReport).toHaveBeenNthCalledWith(2, snapshot.matchId, 1)
    select(p, '')
    expect(screen(p).html).toContain(`Báo cáo tuần ${weeks - 1}/${weeks}`)
    expect(screen(p).html).toContain('Tuần tiếp')
    await mocks.advance!()
    expect(mocks.nextWeek).toHaveBeenCalledExactlyOnceWith(snapshot.matchId, weeks - 1)
    expect(p.refresh).toHaveBeenCalledOnce()
  })

  it.each([12, 26, 52] as const)('never advances the final report at week %i', weeks => {
    expect(screen(props(weeks, weeks)).html).not.toContain('Tuần tiếp')
    expect(mocks.nextWeek).not.toHaveBeenCalled()
  })

  it('keeps legacy duration at 12 and accepts a room duration when owner weeks are absent', () => {
    const p = props(12)
    expect(screen(p).html).toContain('Báo cáo tuần 12/12')
    expect(screen(p).html).not.toContain('Tuần tiếp')
    resetHooks()
    p.view.state.room = { matchId: snapshot.matchId, status: 'ACTIVE', isHost: true, weeks: 52, seats: [{ name: 'An', you: true, connected: true, ready: false }] }
    expect(screen(p).html).toContain('Báo cáo tuần 12/52')
    expect(screen(p).html).toContain('Tuần tiếp')
  })

  it('makes the final week available from finished-match history without a next-week action', async () => {
    const p = props(52, 52, 'FINISHED')
    const initial = screen(p)
    expect(elements(initial.tree, 'option')).toHaveLength(53)
    expect(initial.html).toContain('Tổng kết trận đấu')
    select(p, 52)
    expect(screen(p).html).toContain('Đang tải báo cáo tuần 52…')
    await vi.waitFor(() => expect(screen(p).html).toContain('Báo cáo tuần 52/52'))
    expect(screen(p).html).not.toContain('Tuần tiếp')
    expect(mocks.nextWeek).not.toHaveBeenCalled()
  })

  it('ignores a late history response after the player returns to the latest report', async () => {
    let complete!: (value: { report: WeeklyReport }) => void
    mocks.getReport.mockReturnValueOnce(new Promise(resolve => { complete = resolve }))
    const p = props(51, 52)
    select(p, 1)
    screen(p)
    select(p, '')
    expect(screen(p).html).toContain('Báo cáo tuần 51/52')
    complete({ report: report(1) })
    await Promise.resolve()
    expect(screen(p).html).toContain('Báo cáo tuần 51/52')
    expect(screen(p).html).toContain('Tuần tiếp')
  })
})
