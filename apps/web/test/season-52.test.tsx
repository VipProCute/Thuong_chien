import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FinalRankedResultSchema, SectorOwnerViewSchema, type RankedCompany } from '@tc/contracts'
import Season52, { type Season52Props } from '../src/screens/season-52/index.tsx'
import { renderHooks, resetHooks } from './hook-runtime.ts'

let nextId = 0
vi.mock('react', async importOriginal => {
  const { hooks } = await import('./hook-runtime.ts')
  return { ...await importOriginal<typeof import('react')>(), ...hooks, useId: () => hooks.useState(() => `s52-test-${++nextId}`)[0] }
})

function ranked(companyId: string, rank: number, overrides: Partial<RankedCompany> = {}): RankedCompany {
  return { companyId, rank, insolvent: false, equityVnd: 1120000000, technologyLiquidationVnd: 0, cumulativeProfitVnd: 206500000,
    lastFourWeekShareBps: 2140, mandatoryOpex4WeeksVnd: 20000000, operatingCashFlow4WeeksVnd: 30000000, debtServiceDue4WeeksVnd: 0,
    cashCoverageBps: 10000, debtServiceBps: 10000, componentsBps: { equity: 10000, profit: 10000, marketShare: 10000, resilience: 10000 },
    weightedPartsBps: { equity: 4500, profit: 3000, marketShare: 1500, resilience: 1000 }, scoreBps: 10000, tieBreakReason: null, ...overrides }
}
const props = (): Season52Props => ({
  week: 23, weeksTotal: 52, startWeekOfYear: 1,
  seasons: [{ id: 'hot', name: 'Nắng nóng', fromWeek: 17, toWeek: 24, scope: {}, effects: [{ target: 'demand', bps: 11000 }] }] as Season52Props['seasons'],
  events: [
    { news: { kind: 'EVENT', id: 'storm', name: 'Bão', text: 'Tuyến Ven Đô có thể kẹt.', regionIds: [], categoryIds: [], weeksLeft: 3 }, fromWeek: 30, toWeek: 32 },
    { news: { kind: 'EVENT', id: 'moon', name: 'Trung thu', text: 'Bánh kẹo, trà tăng.', regionIds: [], categoryIds: [], weeksLeft: 1 }, fromWeek: 36, toWeek: 36 },
    { news: { kind: 'EVENT', id: 'sale', name: 'Cuối năm', text: 'Ưu đãi cuối năm.', regionIds: [], categoryIds: [], weeksLeft: 1 }, fromWeek: 44, toWeek: 47 },
  ],
  summary: { state: 'ready', result: { round: 52, rankings: [ranked('b', 1), ranked('a', 2), ...Array.from({ length: 5 }, (_, i) => ranked(`npc-${i}`, i + 3)), ranked('out', 8, { insolvent: true })] },
    playerCompanyId: 'a', names: { a: 'Vạn Tín', b: 'Lục Hà', out: 'Kim Ngân', ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`npc-${i}`, `Đối thủ ${i + 1}`])) },
    initialEquityVnd: 500000000, quarterlyProfit: [
      { quarter: 'Q1', profitVnd: 38400000, medianVnd: 30000000, note: 'Bán hết hàng quà' },
      { quarter: 'Q2', profitVnd: 71200000, medianVnd: 52000000, note: 'Chuyển ngành' },
      { quarter: 'Q3', profitVnd: -12100000, medianVnd: 41000000, note: 'Bão làm kẹt tuyến' },
      { quarter: 'Q4', profitVnd: 109000000, medianVnd: 64000000, note: 'Mở cửa hàng' },
    ], moments: [
      { week: 8, title: 'Bán hết hàng quà', text: 'Dự báo đúng nhu cầu.', tone: 'good' },
      { week: 17, title: 'Chuyển ngành', text: 'Chuẩn bị ngành mới.', tone: 'info' },
      { week: 31, title: 'Bão', text: 'Kẹt tuyến Ven Đô.', tone: 'bad' },
      { week: 36, title: 'Mở cửa hàng', text: 'Đủ điều kiện.', tone: 'good' },
      { week: 44, title: 'Đối thủ chuyển ngành', text: 'Cạnh tranh trực tiếp.', tone: 'info' },
      { week: 49, title: 'Lên hạng 2', text: 'Nợ về 0.', tone: 'good' },
    ] },
  sector: { state: 'ready', view: { matchId: 'm', companyId: 'a', day: 161,
    sector: { companyId: 'a', currentCategoryId: 'c1', activeProject: null, lastCompletedDay: null, recognition: [{ categoryId: 'c1', recognitionBps: 1000, lastActiveDay: 161, evaluatedDay: 161 }] },
    quotes: [
      { fromCategoryId: 'c1', toCategoryId: 'c2', kind: 'FAR', switchFeeVnd: 24000000, refitVnd: 18000000, storageVnd: 3600000, openingStockVnd: 31500000, twoWeekOperatingVnd: 6200000, twoWeekCashRequiredVnd: 83300000, readyDay: 175, blockers: [] },
      { fromCategoryId: 'c1', toCategoryId: 'c3', kind: 'NEAR', switchFeeVnd: 12000000, refitVnd: 0, storageVnd: 0, openingStockVnd: 0, twoWeekOperatingVnd: 0, twoWeekCashRequiredVnd: 12000000, readyDay: 168, blockers: [] },
    ] }, names: { c1: 'Mì ăn liền', c2: 'Sữa chua', c3: 'Nước uống' }, selectedCategoryId: 'c2', dialogOpen: true,
    cashVnd: 286000000, stayProfitVnd: 14200000, paybackWeeks: 17,
    descriptions: { c2: 'Chỉ bán ở điểm có bảo quản lạnh' },
    estimate: { netGainVnd: 49400000, lines: [{ label: 'Lợi nhuận tăng thêm', valueVnd: 129600000 }, { label: 'Hai tuần chuẩn bị', valueVnd: -28400000 }, { label: 'Phí và chi phí khác', valueVnd: -51800000 }], note: 'Ước tính theo số liệu ERP.' },
    impacts: [
      { label: 'Tồn kho mì', text: 'Kệ cũ vẫn bán nốt, lô cũ giữ ngành.', icon: 'box', status: 'Bán nốt', tone: 'warn' },
      { label: 'Đơn đặt hàng (PO)', text: 'PO đã ký vẫn nhận và thanh toán.', icon: 'truck', status: 'Giữ nguyên', tone: 'ok' },
      { label: 'Công nợ và phải thu', text: 'Không xóa nợ.', icon: 'cash', status: 'Giữ nguyên', tone: 'ok' },
      { label: 'Điểm bán, kho, đại lý', text: 'Chỉ bán ở điểm có năng lực bảo quản phù hợp.', icon: 'store', status: 'Cần xử lý', tone: 'warn' },
      { label: 'Nhân sự', text: 'Nhân sự và lương không đổi.', icon: 'users', status: 'Giữ nguyên', tone: 'ok' },
      { label: 'Công nghệ và sao', text: 'License Vạn Tín, Lục Hà, Mộc Lam và sao giữ nguyên.', icon: 'chart', status: 'Giữ nguyên', tone: 'ok' },
      { label: 'Uy tín với người mua', text: 'Tối đa 15% × độ phù hợp vùng.', icon: 'trend', status: 'Giảm', tone: 'info' },
    ] },
  onRetrySummary: vi.fn(), onViewCalendar: vi.fn(), onViewReport: vi.fn(), onNewMatch: vi.fn(), onSelectSector: vi.fn(), onOpenSwitch: vi.fn(),
  onCloseSwitch: vi.fn(), onRetrySwitch: vi.fn(), onConfirmSwitch: vi.fn(), onUndoSwitch: vi.fn(), onViewSwitchDetails: vi.fn(),
  onStaySector: vi.fn(), onOpenDms: vi.fn(), onOpenErp: vi.fn(),
})
type ElementProps = Record<string, any>
function elements(node: ReactNode, match: (element: ReactElement<ElementProps>) => boolean): ReactElement<ElementProps>[] {
  if (!isValidElement<ElementProps>(node)) return []
  if (typeof node.type === 'function') return elements((node.type as (props: ElementProps) => ReactNode)(node.props), match)
  return [...(match(node) ? [node] : []), ...Children.toArray(node.props.children).flatMap(child => elements(child, match))]
}
const screen = (p: Season52Props) => renderHooks(() => Season52(p))
const html = (p: Season52Props) => renderToStaticMarkup(screen(p))
function button(tree: ReactNode, text: string) {
  const found = elements(tree, node => node.type === 'button' && renderToStaticMarkup(node).includes(text))[0]
  expect(found, `Missing button ${text}`).toBeDefined()
  return found!
}
const classElements = (tree: ReactNode, name: string) => elements(tree, node => String(node.props.className ?? '').split(' ').includes(name))
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=23`)
  resetHooks(); vi.unstubAllGlobals()
})

describe('season 52 fixtures and mockup sections', () => {
  it('uses valid current ranking and sector owner DTO fixtures', () => {
    const p = props()
    expect(FinalRankedResultSchema.safeParse(p.summary.result).success).toBe(true)
    expect(SectorOwnerViewSchema.safeParse(p.sector.view).success).toBe(true)
  })
  it('renders progress, phases, 52 weeks, quarter frames, event legend and three upcoming items', () => {
    const p = props(), tree = screen(p), text = renderToStaticMarkup(tree)
    expect(text).toContain('Tuần 23/52')
    expect(classElements(tree, 's52-qline__seg')).toHaveLength(4)
    expect(classElements(tree, 's52-qline__seg')[1]!.props['aria-current']).toBe('step')
    expect(classElements(tree, 's52-qline__fill')[1]!.props.style.width).toBe(`${10 / 13 * 100}%`)
    expect(classElements(tree, 's52-phases')).toHaveLength(1)
    expect(classElements(tree, 's52-q')).toHaveLength(4)
    expect(classElements(tree, 's52-q--now')).toHaveLength(1)
    expect(elements(tree, n => n.props['aria-label']?.startsWith('Tuần ') && n.type === 'li')).toHaveLength(52)
    expect(elements(tree, n => n.props['aria-label'] === 'Tuần 23, hiện tại, Nắng nóng')[0]!.props.className).toContain('s52-wk--ev')
    expect(classElements(tree, 's52-wk-legend')).toHaveLength(1)
    const next = classElements(tree, 's52-next')[0]!
    expect(elements(next, n => n.type === 'li')).toHaveLength(3)
    expect(renderToStaticMarkup(next)).toContain('Còn 2 tuần')
    expect(renderToStaticMarkup(next)).toContain('Sau 7 tuần')
    expect(renderToStaticMarkup(next)).not.toContain('Cuối năm')
  })
  it.each([1, 23, 52])('renders the compact progress at week %i', week => {
    const p = props(); p.week = week
    const tree = screen(p), segments = classElements(tree, 's52-qline__seg')
    expect(segments.filter(n => n.props['aria-current'] === 'step')).toHaveLength(1)
    expect(classElements(tree, 's52-qline__fill').at(-1)!.props.style.width).toBe(week === 52 ? '100%' : '0%')
  })
  it.each([12, 26, 52] as const)('renders exactly %i match weeks without inventing phase bands for shorter formats', weeksTotal => {
    const p = props(); p.weeksTotal = weeksTotal; p.week = 1
    const tree = screen(p)
    expect(elements(tree, n => n.props['aria-label']?.startsWith('Tuần ') && n.type === 'li')).toHaveLength(weeksTotal)
    expect(classElements(tree, 's52-phases')).toHaveLength(weeksTotal === 52 ? 1 : 0)
  })
  it('converts calendar seasons to match weeks, including year wrap, and never labels them with wrong calendar weeks', () => {
    const p = props(); p.startWeekOfYear = 50; p.seasons[0]!.fromWeek = 51; p.seasons[0]!.toWeek = 2; p.seasons[0]!.name = 'Mùa qua năm'
    const tree = screen(p)
    expect(elements(tree, n => n.props['aria-label'] === 'Tuần 2, đã qua, Mùa qua năm')).toHaveLength(1)
    expect(elements(tree, n => n.props['aria-label'] === 'Tuần 5, đã qua, Mùa qua năm')).toHaveLength(1)
    expect(elements(tree, n => n.props['aria-label'] === 'Tuần 6, đã qua')).toHaveLength(1)
    expect(renderToStaticMarkup(classElements(tree, 's52-events')[0]!)).toContain('T2–5')
    expect(elements(tree, n => n.props['aria-label'] === 'Tuần 1, đã qua')).toHaveLength(1)
  })
  it('renders rank banner, four KPIs, eight responsive rows, weighted score bars, chart/table and six moments', () => {
    const p = props(), tree = screen(p), text = renderToStaticMarkup(tree)
    expect(text).toContain('Hạng 2')
    expect(text).toContain('Điểm cuối: 100 / 200')
    expect(classElements(tree, 'tc-kpi')).toHaveLength(4)
    expect(classElements(tree, 's52-rank__row')).toHaveLength(8)
    expect(classElements(tree, 's52-rank__bar')).toHaveLength(8)
    expect(classElements(tree, 's52-seg')).toHaveLength(32)
    expect(classElements(tree, 's52-seg')[0]!.props.style.width).toBe('22.5%')
    expect(text).toContain('Lợi nhuận theo quý, bạn và trung vị đối thủ')
    expect(classElements(tree, 's52-chart-hit')).toHaveLength(4)
    expect(classElements(tree, 's52-bar-neg')).toHaveLength(1)
    expect(classElements(tree, 's52-bar-best')).toHaveLength(4)
    expect(classElements(tree, 's52-moment')).toHaveLength(6)
    expect(classElements(tree, 's52-impact__row')).toHaveLength(7)
    expect(classElements(tree, 's52-step')).toHaveLength(4)
    expect(text).toContain('Đủ, còn 202,7 tr')
    expect(text).toContain('49,4 tr')
    expect(text).not.toMatch(/Viettel|VNPT|MISA|FPT|SAP|Oracle|Microsoft/i)
    expect(text).not.toContain('Mua 5 tủ lạnh')
    expect(text).not.toMatch(/fetch\(|NaN|Infinity/)
  })
  it('uses server scores/tie order rather than recomputing and places insolvent companies last', () => {
    const p = props(); p.summary.result!.rankings = [ranked('out', 3, { insolvent: true, scoreBps: 20000 }), ranked('a', 2), ranked('b', 1, { scoreBps: 10000, weightedPartsBps: { equity: 1000, profit: 5000, marketShare: 2000, resilience: 2000 } })]
    const text = html(p)
    expect(text.indexOf('Lục Hà')).toBeLessThan(text.indexOf('Vạn Tín'))
    expect(text.indexOf('Vạn Tín')).toBeLessThan(text.indexOf('Kim Ngân'))
    expect(text).toContain('Cấu thành điểm: Vốn chủ 10, Lãi lũy kế 50, Thị phần 20, Chống chịu 20; tổng 100 trên 200')
  })
  it('renders the DTO scale endpoints without double-weighting', () => {
    const p = props(); p.summary.result!.rankings = [ranked('a', 1, { scoreBps: 20000, componentsBps: { equity: 20000, profit: 20000, marketShare: 20000, resilience: 20000 }, weightedPartsBps: { equity: 9000, profit: 6000, marketShare: 3000, resilience: 2000 } })]
    expect(html(p)).toContain('Điểm cuối: 200 / 200')
  })
  it.each(['S', 'A', 'B', 'C', 'D'] as const)('renders the server v2 tier %s, ratio and weighted parts with keyboard-accessible names', tier => {
    const p = props()
    p.summary.result!.rankings = [ranked('a', 1, { scoreBps: 11425, v2: {
      tier, parProfitVnd: 200000000, profitVsParBps: 11025, seatShareBps: 7500, evaVnd: 180000000,
      componentsBps: { profitVsPar: 11000, seatShare: 12000, capital: 9000, resilience: 14500 },
      weightedPartsBps: { profitVsPar: 5500, seatShare: 2400, capital: 1350, resilience: 2175 },
    } })]
    expect(FinalRankedResultSchema.safeParse(p.summary.result).success).toBe(true)
    const tree = screen(p), text = renderToStaticMarkup(tree)
    const badge = elements(tree, n => n.props['aria-label'] === `Hạng ${tier}`)[0]!
    expect(badge.props.role).toBe('img')
    expect(badge.props.tabIndex).toBe(0)
    expect(renderToStaticMarkup(classElements(tree, 's52-rank__total')[0]!)).toContain(`>${tier}</span>`)
    expect(text).toContain('Lợi nhuận / điểm chuẩn: <strong>110,25%</strong>')
    expect(text).toContain('Điểm cuối: 114,25 / 200')
    expect(renderToStaticMarkup(classElements(tree, 's52-rank__total')[0]!)).toContain('114,25')
    expect(renderToStaticMarkup(classElements(tree, 'tc-kpi')[3]!)).toContain('>145</span>')
    expect(text).toContain('Cấu thành điểm: Lợi nhuận so chuẩn 55, Thị phần trong ghế 24, Hiệu quả vốn 13,5, Sức chống chịu 21,75; tổng 114,25 trên 200')
    expect(classElements(tree, 's52-seg').map(n => n.props.style.width)).toEqual(['27.5%', '12%', '6.75%', '10.875%'])
    for (const [label, weight, score] of [['Lợi nhuận so chuẩn', 50, '55'], ['Thị phần trong ghế', 20, '24'], ['Hiệu quả vốn', 15, '13,5'], ['Sức chống chịu', 15, '21,75']]) {
      const part = elements(tree, n => n.props.role === 'group' && n.props['aria-label']?.startsWith(`${label}, đã nhân trọng số ${weight}%: ${score};`))[0]!
      expect(part.props.tabIndex).toBe(0)
    }
    expect(text).not.toContain('45% vốn chủ')
    expect(text).not.toContain('Lãi lũy kế, đã nhân trọng số')
  })
  it('retains the v1 breakdown without tier or par and labels mixed-version rows individually', () => {
    const p = props()
    const legacy = html(p)
    expect(legacy).toContain('45% vốn chủ + 30% lãi lũy kế + 15% thị phần + 10% chống chịu')
    expect(legacy).not.toContain('s52-tier')
    expect(legacy).not.toContain('Lợi nhuận / điểm chuẩn')
    p.summary.result!.rankings[0]!.v2 = { tier: 'B', parProfitVnd: 200000000, profitVsParBps: 10000, seatShareBps: 5000, evaVnd: 180000000,
      componentsBps: { profitVsPar: 10000, seatShare: 10000, capital: 10000, resilience: 10000 },
      weightedPartsBps: { profitVsPar: 5000, seatShare: 2000, capital: 1500, resilience: 1500 } }
    const tree = screen(p), rows = classElements(tree, 's52-rank__row')
    expect(classElements(tree, 's52-rank--mixed')).toHaveLength(1)
    expect(renderToStaticMarkup(rows[0]!)).toContain('Lợi nhuận so chuẩn')
    expect(renderToStaticMarkup(rows[1]!)).toContain('Vốn chủ, đã nhân trọng số 45%')
    expect(classElements(tree, 's52-tier')).toHaveLength(1)
  })
  it('renders chart zero, all-negative, extreme and missing-median data without invalid geometry', () => {
    for (const value of [0, -30000000, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]) {
      const p = props(); p.summary.quarterlyProfit = [{ quarter: 'Q1', profitVnd: value }]
      const tree = screen(p), text = renderToStaticMarkup(tree)
      expect(text).not.toMatch(/NaN|Infinity/)
      expect(classElements(tree, 's52-bar-best')).toHaveLength(0)
      expect(classElements(tree, 's52-chart-hit')[0]!.props.tabIndex).toBe(0)
      expect(text).toContain('trung vị đối thủ chưa có')
      expect(text).toContain('s52-chart-tooltip')
    }
  })
  it('renders empty calendar, ranking, profit, impacts, moments and sector/quote states', () => {
    const p = props(); p.seasons = []; p.events = []; p.summary.result = null; p.sector.view = null
    let text = html(p)
    expect(text).toContain('Chưa có mùa hoặc sự kiện')
    expect(text).toContain('Chưa có sự kiện được công bố')
    expect(text).toContain('Chưa có bảng xếp hạng')
    expect(text).toContain('Chưa có ngành để chuyển')
    expect(text).toContain('Chưa có ước tính cho ngành này')
    p.summary.result = { round: 52, rankings: [ranked('b', 1)] }; p.summary.quarterlyProfit = []; p.summary.moments = []
    p.sector = { ...props().sector, impacts: [], estimate: undefined, cashVnd: undefined, paybackWeeks: undefined }
    text = html(p)
    expect(text).toContain('Hạng —')
    expect(text).toContain('Chưa có dữ liệu lợi nhuận')
    expect(text).toContain('Chưa có khoảnh khắc được ghi nhận')
    expect(text).toContain('Chưa có thông tin tác động')
    expect(text).toContain('Chưa có ước tính lợi ích')
    expect(text).toContain('Chưa thể đối chiếu tiền mặt')
  })
})

describe('season 52 action states and payloads', () => {
  it('reports the result round and starts a new match', () => {
    const p = props(), tree = screen(p)
    button(tree, 'Xem báo cáo tuần 52').props.onClick()
    button(tree, 'Trận đấu mới').props.onClick()
    expect(p.onViewReport).toHaveBeenCalledExactlyOnceWith(52)
    expect(p.onNewMatch).toHaveBeenCalledExactlyOnceWith()
  })
  it('opens, selects a sector, keeps the current sector and confirms the exact command', () => {
    const p = props(), tree = screen(p)
    button(tree, 'Xem dự toán chi tiết').props.onClick()
    const radio = elements(tree, n => n.type === 'input' && n.props.value === 'c3')[0]!
    radio.props.onChange()
    button(tree, 'Giữ ngành, chỉnh giá và vùng').props.onClick()
    button(tree, 'Đưa vào kế hoạch').props.onClick()
    expect(p.onOpenSwitch).toHaveBeenCalledExactlyOnceWith()
    expect(p.onSelectSector).toHaveBeenCalledExactlyOnceWith('c3')
    expect(p.onStaySector).toHaveBeenCalledExactlyOnceWith()
    expect(p.onConfirmSwitch).toHaveBeenCalledExactlyOnceWith({ type: 'SWITCH_SECTOR', targetCategoryId: 'c2' })
    expect(p.sector.draft).toBeUndefined()
  })
  it('shows the near quote cost, one-week preparation and target command', () => {
    const p = props(); p.sector.selectedCategoryId = 'c3'
    const tree = screen(p), text = renderToStaticMarkup(tree)
    expect(text).toContain('Chuẩn bị 7 ngày (1 tuần)')
    expect(text).toContain('12 tr trong 2 tuần')
    button(tree, 'Đưa vào kế hoạch').props.onClick()
    expect(p.onConfirmSwitch).toHaveBeenCalledExactlyOnceWith({ type: 'SWITCH_SECTOR', targetCategoryId: 'c3' })
  })
  it.each(['loading', 'error'] as const)('renders %s and disables confirmation with a visible reason', state => {
    const p = props(); p.summary.state = state; p.sector.state = state
    const tree = screen(p), text = renderToStaticMarkup(tree), confirm = button(tree, 'Đưa vào kế hoạch')
    expect(confirm.props.disabled).toBe(true)
    expect(text).toContain(state === 'loading' ? 'Đang tính kết quả' : 'Không tải được bảng tổng kết')
    expect(text).toContain(state === 'loading' ? 'Đang tính ước tính' : 'Không thể tính ước tính')
    expect(text).toContain(confirm.props['aria-describedby'])
    confirm.props.onClick()
    expect(p.onConfirmSwitch).not.toHaveBeenCalled()
    if (state === 'error') {
      button(tree, 'Thử lại tổng kết').props.onClick(); button(tree, 'Thử lại ngành').props.onClick(); button(tree, 'Thử lại dự toán').props.onClick()
      expect(p.onRetrySummary).toHaveBeenCalledExactlyOnceWith()
      expect(p.onRetrySwitch).toHaveBeenCalledTimes(2)
      expect(p.onRetrySwitch).toHaveBeenNthCalledWith(1)
      expect(p.onRetrySwitch).toHaveBeenNthCalledWith(2)
    } else expect(classElements(tree, 'tc-skeleton').length).toBeGreaterThan(0)
  })
  it('renders caller errors without changing or dropping a draft', () => {
    const p = props(); p.summary.state = 'error'; p.summary.error = 'Lỗi tổng kết riêng'; p.sector.state = 'error'; p.sector.error = 'Lỗi dự toán riêng'; p.sector.draft = { type: 'SWITCH_SECTOR', targetCategoryId: 'c2' }
    const text = html(p)
    expect(text).toContain('Lỗi tổng kết riêng'); expect(text).toContain('Lỗi dự toán riêng'); expect(text).toContain('Bản nháp · 1 thay đổi')
    expect(p.onUndoSwitch).not.toHaveBeenCalled()
  })
  it('opens the calendar while unfinished', () => {
    const p = props(); p.summary.state = 'unfinished'
    const tree = screen(p)
    expect(renderToStaticMarkup(tree)).toContain('Trận đấu chưa kết thúc')
    button(tree, 'Xem lịch mùa giải').props.onClick()
    expect(p.onViewCalendar).toHaveBeenCalledExactlyOnceWith()
    expect(classElements(tree, 's52-rank__row')).toHaveLength(0)
  })
  it.each(['PROJECT_IN_PROGRESS', 'COOLDOWN', 'INSUFFICIENT_CASH'] as const)('shows %s, blocks confirmation, and offers DMS/ERP callbacks', blocker => {
    const p = props(); p.sector.view!.quotes[0]!.blockers = [blocker]
    if (blocker === 'COOLDOWN') p.sector.view!.sector.lastCompletedDay = 154
    const tree = screen(p), confirm = button(tree, 'Đưa vào kế hoạch'), text = renderToStaticMarkup(tree)
    expect(confirm.props.disabled).toBe(true)
    expect(confirm.props['aria-describedby']).toContain('-reasons')
    expect(text).toContain(blocker === 'PROJECT_IN_PROGRESS' ? 'Đang có dự án chuyển ngành' : blocker === 'COOLDOWN' ? 'Chuyển lại từ ngày 168' : 'Không đủ tiền mặt cho hai tuần')
    confirm.props.onClick(); expect(p.onConfirmSwitch).not.toHaveBeenCalled()
    button(tree, 'Mở DMS').props.onClick(); button(tree, 'Mở ERP').props.onClick()
    expect(p.onOpenDms).toHaveBeenCalledExactlyOnceWith(); expect(p.onOpenErp).toHaveBeenCalledExactlyOnceWith()
  })
  it('shows combined blockers and a concrete shortage without hiding the quote', () => {
    const p = props(); p.sector.cashVnd = 56000000; p.sector.view!.quotes[0]!.blockers = ['INSUFFICIENT_CASH', 'PROJECT_IN_PROGRESS']
    const tree = screen(p), text = renderToStaticMarkup(tree)
    expect(classElements(tree, 's52-reason')).toHaveLength(2)
    expect(text).toContain('Thiếu 27,3 tr')
    expect(text).toContain('Chi phí và vốn cần')
    expect(button(tree, 'Đưa vào kế hoạch').props.disabled).toBe(true)
  })
  it('handles zero cash without Infinity or NaN', () => {
    const p = props(); p.sector.cashVnd = 0; p.sector.view!.quotes[0]!.blockers = ['INSUFFICIENT_CASH']
    const text = html(p)
    expect(text).toContain('Thiếu 83,3 tr'); expect(text).not.toMatch(/NaN|Infinity/)
  })
  it('locks target choices when the week is committed, with visible associated reasons', () => {
    const p = props(); p.sector.lockedReason = 'Chỉ đổi ở pha Chuẩn bị.'
    const tree = screen(p), text = renderToStaticMarkup(tree), radio = elements(tree, n => n.type === 'input' && n.props.value === 'c3')[0]!
    expect(radio.props.disabled).toBe(true)
    expect(text).toContain(radio.props['aria-describedby'])
    expect(text).toContain('Tuần đã chốt, chỉ xem')
    radio.props.onChange(); button(tree, 'Đưa vào kế hoạch').props.onClick()
    expect(p.onSelectSector).not.toHaveBeenCalled(); expect(p.onConfirmSwitch).not.toHaveBeenCalled()
  })
  it('disables storage-incompatible sectors with a reason and cannot confirm a stale incompatible selection', () => {
    const p = props(); p.sector.unavailableReasons = { c2: 'Điểm bán không có bảo quản lạnh.' }
    const tree = screen(p), text = renderToStaticMarkup(tree)
    const radio = elements(tree, n => n.type === 'input' && n.props.value === 'c2')[0]!
    expect(radio.props.disabled).toBe(true); expect(text).toContain('Điểm bán không có bảo quản lạnh.')
    expect(button(tree, 'Đưa vào kế hoạch').props.disabled).toBe(true)
  })
  it('shows missing-selection reasons for preview and confirmation, without emitting actions', () => {
    const p = props(); p.sector.selectedCategoryId = null
    const tree = screen(p), preview = button(tree, 'Xem dự toán chi tiết'), confirm = button(tree, 'Đưa vào kế hoạch')
    expect(preview.props.disabled).toBe(true); expect(confirm.props.disabled).toBe(true)
    expect(renderToStaticMarkup(tree)).toContain(preview.props['aria-describedby'])
    confirm.props.onClick(); expect(p.onConfirmSwitch).not.toHaveBeenCalled()
  })
  it.each([32, 51])('warns but permits late switching at week %i including the equality boundary', week => {
    const p = props(); p.week = week; p.sector.paybackWeeks = 18
    p.sector.estimate!.netGainVnd = -65800000
    const tree = screen(p), text = renderToStaticMarkup(tree)
    expect(text).toContain('Bạn vẫn có thể chuyển ngành')
    expect(text).toContain('s52-gain--neg')
    expect(button(tree, 'Đưa vào kế hoạch').props.disabled).toBe(false)
    button(tree, 'Đưa vào kế hoạch').props.onClick()
    expect(p.onConfirmSwitch).toHaveBeenCalledExactlyOnceWith({ type: 'SWITCH_SECTOR', targetCategoryId: 'c2' })
  })
  it('does not warn before the late boundary or invent a payback period', () => {
    const p = props(); p.week = 31; p.sector.paybackWeeks = 18
    expect(html(p)).not.toContain('Bạn vẫn có thể chuyển ngành')
    p.week = 52; p.sector.paybackWeeks = undefined
    expect(html(p)).not.toContain('Bạn vẫn có thể chuyển ngành')
    expect(html(p)).toContain('Chưa có ước tính hoàn vốn')
  })
  it('renders active-project progress and opens details; draft undo and undo-all have no payload', () => {
    const p = props(); p.sector.view!.sector.activeProject = { id: 'project', fromCategoryId: 'c1', toCategoryId: 'c2', kind: 'FAR', committedDay: 154, readyDay: 168, chargedFeeVnd: 24000000, initialRecognitionBps: 1500 }
    p.sector.draft = { type: 'SWITCH_SECTOR', targetCategoryId: 'c2' }
    const tree = screen(p), text = renderToStaticMarkup(tree)
    expect(text).toContain('Đã qua 50% thời gian chuẩn bị')
    expect(text).toContain('Còn 7 ngày chuẩn bị')
    button(tree, 'Xem chi tiết').props.onClick(); button(tree, 'Hoàn tác hết').props.onClick(); button(tree, '>Hoàn tác<').props.onClick()
    expect(p.onViewSwitchDetails).toHaveBeenCalledExactlyOnceWith()
    expect(p.onUndoSwitch).toHaveBeenCalledTimes(2)
    expect(p.onUndoSwitch).toHaveBeenNthCalledWith(1); expect(p.onUndoSwitch).toHaveBeenNthCalledWith(2)
  })
  it('closes by cancel, close icon and Escape, restores focus, and does not trap Tab', () => {
    const p = props(), tree = screen(p), dialog = elements(tree, n => n.props.role === 'dialog')[0]!, preview = button(tree, 'Xem dự toán chi tiết')
    const focus = vi.fn(); preview.props.ref.current = { focus }
    const tab = { key: 'Tab', preventDefault: vi.fn(), stopPropagation: vi.fn() }
    dialog.props.onKeyDown(tab)
    expect(tab.preventDefault).not.toHaveBeenCalled(); expect(tab.stopPropagation).not.toHaveBeenCalled()
    const escape = { key: 'Escape', stopPropagation: vi.fn() }
    dialog.props.onKeyDown(escape); button(tree, 'Hủy').props.onClick(); button(tree, 'Đóng hộp thoại').props.onClick()
    expect(escape.stopPropagation).toHaveBeenCalledExactlyOnceWith()
    expect(p.onCloseSwitch).toHaveBeenCalledTimes(3); expect(focus).toHaveBeenCalledTimes(3)
    p.sector.dialogOpen = false
    expect(elements(screen(p), n => n.props.role === 'dialog')).toHaveLength(0)
    expect(focus).toHaveBeenCalledTimes(4)
  })
  it('focuses the non-modal dialog on opening and restores the opener on controlled closure', () => {
    const p = props(); p.sector.dialogOpen = false
    let tree = screen(p), openFocus = vi.fn(), dialogFocus = vi.fn()
    button(tree, 'Xem dự toán chi tiết').props.ref.current = { focus: openFocus }
    p.sector.dialogOpen = true
    tree = screen(p)
    const dialog = elements(tree, n => n.props.role === 'dialog')[0]!
    dialog.props.ref.current = { focus: dialogFocus }
    p.sector.dialogOpen = false; screen(p)
    p.sector.dialogOpen = true; screen(p)
    expect(dialogFocus).toHaveBeenCalledExactlyOnceWith()
    expect(openFocus).toHaveBeenCalledExactlyOnceWith()
    expect(dialog.props['aria-modal']).toBe('false')
  })
})
