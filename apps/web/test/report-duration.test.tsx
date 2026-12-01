import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, type MatchWeeks, type OwnerMatchState, type WeeklyReport } from '@tc/contracts'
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
