import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ResearchHistoryRowSchema, ResearchOwnerViewSchema, TechContentSchema, TechOwnedProductSchema } from '@tc/contracts'
import { formatVnd } from '@tc/ui'
import DataPanels, { type DataPanel, type DataPanelsProps } from '../src/screens/data-panels/index.tsx'
import HistoryChart, { type HistoryChartProps } from '../src/screens/data-panels/chart.tsx'
import { dataHistory, dataPanelsFixture, dataPanelsStates, dataProduct, historyFixture } from '../src/screens/data-panels/fixtures.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks, useId: () => 'data-test' }))
type Props = Record<string, any>
function elements(node: ReactNode, match: (node: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(child => elements(child, match))
  if (!isValidElement<Props>(node)) return []
  const children = node.type === HistoryChart ? null : typeof node.type === 'function' ? (node.type as (props: Props) => ReactNode)(node.props) : node.props.children
  return [...(match(node) ? [node] : []), ...Children.toArray(children).flatMap(child => elements(child, match))]
}
function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(text).join('')
  if (!isValidElement<Props>(node) || node.props['aria-hidden'] || node.type === HistoryChart) return ''
  return text(typeof node.type === 'function' ? (node.type as (props: Props) => ReactNode)(node.props) : node.props.children)
}
function one(tree: ReactNode, match: (node: ReactElement<Props>) => boolean) {
  const result = elements(tree, match); expect(result).toHaveLength(1); return result[0]!
}
const button = (tree: ReactNode, label: string) => one(tree, node => node.type === 'button' && text(node) === label)
const panel = (tree: ReactNode, name: string) => one(tree, node => node.type === 'section' && node.props['aria-label'] === name)
const draw = (props: DataPanelsProps) => DataPanels(props)
function props(extra: Partial<DataPanelsProps> = {}): DataPanelsProps {
  return { ...dataPanelsFixture(), onWindowChange: vi.fn(), onRetry: vi.fn(), onOpenShop: vi.fn(), onDiagnosisAction: vi.fn(), onAnalyze: vi.fn(), onOpenEffects: vi.fn(), onHistoryTableToggle: vi.fn(), ...extra }
}
function click(control: ReactElement<Props>) { expect(control.props.disabled).not.toBe(true); control.props.onClick() }
function locked(tree: ReactNode, label: string, reason: string) {
  const control = button(tree, label)
  expect(control.props.disabled).toBe(true)
  expect(control.props['aria-disabled']).toBe(true)
  expect(text(one(tree, node => node.type === 'span' && node.props.id === control.props['aria-describedby']))).toContain(reason)
}
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=9`); resetHooks() })

describe('W06 fixture states and screen sections', () => {
  it('uses schema-valid contract fixtures', () => {
    const p = props()
    expect(TechContentSchema.parse(p.content).products).toHaveLength(76)
    p.products.forEach(product => expect(TechOwnedProductSchema.safeParse(product).success).toBe(true))
    expect(ResearchOwnerViewSchema.parse(p.history).history).toHaveLength(8)
    expect(ResearchHistoryRowSchema.parse(p.previousWeek).round).toBe(8)
  })
  it.each(Object.keys(dataPanelsStates()))('renders %s fixture without a boundary error or real vendor name', state => {
    const tree = draw(props(dataPanelsStates()[state]))
    expect(text(tree)).not.toContain('Dữ liệu không hợp lệ')
    expect(text(tree)).not.toMatch(/viettel|vnpt|\bfpt\b|\bcmc\b|misa|\bvin\b|bkav|\bvng\b/i)
    expect(renderToStaticMarkup(tree)).not.toContain('NaN')
  })
  it('renders all normal mockup sections, confidence, summaries, band values and ROI variants', () => {
    const tree = draw(props())
    for (const name of ['Lịch sử của bạn', 'Dự báo của AI Forecast', 'Chẩn đoán của BI', 'Hoàn vốn công nghệ']) expect(panel(tree, name)).toBeDefined()
    for (const label of ['Lịch sử 12 tuần', 'Chẩn đoán mức 2/3', 'Sai số −10%', 'Trung bình 4 tuần', '1.480 gói', '±6%', '2 lần', '1.600 gói', '1.470 – 1.730', 'Khoảng dự báo (rộng dần theo thời gian)', 'Chưa có dữ liệu', 'Thưởng mốc vendor Sao Khuê chưa có tác dụng', 'Không đo được', 'Chưa đo được', '≈ 60 tuần', 'dài hơn trận 52 tuần']) expect(text(tree)).toContain(label)
    expect(elements(tree, node => node.type === 'table')).toHaveLength(2)
    expect(elements(tree, node => node.props.className === 'tc-pips')).toHaveLength(6)
    expect(elements(tree, node => node.type === 'caption')).toHaveLength(2)
    locked(tree, 'Phân tích sâu nguyên nhân', 'Cần BI 3★ (đang 2★)')
    expect(elements(panel(tree, 'Hoàn vốn công nghệ'), node => node.type === 'tbody')[0]!.props.children).toHaveLength(5)
  })
  it('renders free public data without DWH and locks paid windows', () => {
    const tree = draw(props(dataPanelsStates().free))
    for (const label of ['Dữ liệu cơ bản luôn miễn phí', '1.520 gói', 'Đối thủ đang hoạt động', '95–108%', 'Kỳ trước miễn phí']) expect(text(tree)).toContain(label)
    const radios = elements(tree, node => node.type === 'input' && node.props.type === 'radio')
    expect(radios.map(node => node.props.disabled)).toEqual([false, true, true, true])
    expect(radios[0]!.props.checked).toBe(true)
    expect(one(tree, node => node.type === HistoryChart).props.rows).toEqual([{ round: 8, packsSold: 1560 }])
    locked(tree, 'Xem dự báo', 'Cần DWH đang trang bị')
  })
  it('honors 4/12/52 windows and emits exact window payloads without mutating the owner', () => {
    const p = props({ ...dataPanelsStates()['dwh-three'] })
    const before = structuredClone(p.history)
    const tree = draw(p)
    const radios = elements(tree, node => node.type === 'input' && node.props.type === 'radio')
    for (const radio of radios) radio.props.onChange()
    expect(vi.mocked(p.onWindowChange).mock.calls).toEqual([[0], [4], [12], [52]])
    expect(p.history).toEqual(before)
    expect(one(tree, node => node.type === HistoryChart).props.windowWeeks).toBe(52)
  })
  it('never dispatches a locked history window even if its handler is called', () => {
    const p = props(dataPanelsStates()['dwh-one'])
    const tree = draw(p)
    const radios = elements(tree, node => node.type === 'input' && node.props.type === 'radio')
    expect(radios.map(node => node.props.disabled)).toEqual([false, false, true, true])
    radios[2]!.props.onChange(); radios[3]!.props.onChange()
    expect(p.onWindowChange).not.toHaveBeenCalled()
    expect(one(tree, node => node.type === HistoryChart).props.rows.map((row: Props) => row.round)).toEqual([5, 6, 7, 8])
  })
  it('hides stale history after DWH removal rather than silently falling back', () => {
    const p = props({ products: props().products.filter(product => product.familyId !== 'dwh'), roi: { status: 'ready', rows: [] } })
    const tree = draw(p)
    expect(text(tree)).toContain('Cửa sổ lịch sử đã khóa')
    expect(elements(tree, node => node.type === HistoryChart)).toHaveLength(0)
    expect(elements(panel(tree, 'Lịch sử của bạn'), node => node.type === 'table')).toHaveLength(0)
  })
  it('renders week-one empty without a chart or fabricated zeros', () => {
    const tree = draw(props(dataPanelsStates().empty))
    expect(text(tree)).toContain('Chưa có tuần nào đã đóng')
    expect(elements(tree, node => node.type === HistoryChart)).toHaveLength(0)
    expect(text(tree)).not.toContain('0 gói')
  })
  it.each(['loading', 'error'])('does not render history points while %s', state => {
    const p = props(dataPanelsStates()[state]); const tree = draw(p)
    const history = panel(tree, 'Lịch sử của bạn')
    expect(elements(history, node => node.type === HistoryChart)).toHaveLength(0)
    if (state === 'loading') expect(one(history, node => node.props['aria-busy'] === true)).toBeDefined()
    else { expect(text(history)).toContain('Sổ cái vẫn an toàn'); click(button(history, 'Thử lại')); expect(p.onRetry).toHaveBeenCalledExactlyOnceWith('history') }
  })
  it('emits every navigation, diagnosis and disclosure callback with exact payloads', () => {
    const p = props(); const tree = draw(p)
    click(button(tree, 'Mở Shop công nghệ'))
    click(button(tree, 'Sửa ở Kênh bán')); click(button(tree, 'Xem giới hạn giao'))
    click(button(tree, 'Xem tác động từng công nghệ'))
    const details = one(tree, node => node.type === 'details')
    details.props.onToggle({ currentTarget: { open: true } }); details.props.onToggle({ currentTarget: { open: false } })
    expect(p.onOpenShop).toHaveBeenCalledExactlyOnceWith()
    expect(vi.mocked(p.onDiagnosisAction!).mock.calls).toEqual([[{ diagnosisId: 'small-orders', target: 'channels' }], [{ diagnosisId: 'delivery-cap', target: 'delivery' }]])
    expect(p.onOpenEffects).toHaveBeenCalledExactlyOnceWith()
    expect(vi.mocked(p.onHistoryTableToggle!).mock.calls).toEqual([[true], [false]])
  })
  it('only enables deep analysis at BI 3 stars', () => {
    const p = props(dataPanelsStates()['bi-three']); const tree = draw(p)
    click(button(tree, 'Phân tích sâu nguyên nhân')); expect(p.onAnalyze).toHaveBeenCalledExactlyOnceWith()
    const low = props(); button(draw(low), 'Phân tích sâu nguyên nhân').props.onClick()
    expect(low.onAnalyze).not.toHaveBeenCalled()
  })
  it('visibly disables diagnosis actions and deep analysis when callbacks are unavailable', () => {
    const tree = draw(props({ ...dataPanelsStates()['bi-three'], onAnalyze: undefined, onDiagnosisAction: undefined, onHistoryTableToggle: undefined }))
    locked(tree, 'Phân tích sâu nguyên nhân', 'Máy chủ chưa cung cấp phân tích sâu')
    locked(tree, 'Sửa ở Kênh bán', 'Chưa có điều hướng cho chẩn đoán này')
    locked(tree, 'Xem giới hạn giao', 'Chưa có điều hướng cho chẩn đoán này')
    expect(one(tree, node => node.type === 'details').props.onToggle).toBeUndefined()
  })
  it('renders honest BI absent and insufficient states', () => {
    locked(draw(props(dataPanelsStates()['bi-none'])), 'Xem chẩn đoán', 'Cần BI 1★')
    const tree = draw(props(dataPanelsStates()['bi-empty']))
    for (const label of ['Chưa có kết luận BI', 'Chưa có kết luận hoặc bằng chứng chẩn đoán', 'Không suy đoán nguyên nhân']) expect(text(tree)).toContain(label)
    expect(text(panel(tree, 'Chẩn đoán của BI'))).not.toContain('Dựa trên: 0 tuần')
  })
  it.each(['forecast', 'diagnoses', 'roi'] as DataPanel[])('renders %s loading and errors and retries only that panel', name => {
    const p = props(); const key = name as 'forecast' | 'diagnoses' | 'roi'
    p[key].status = 'loading'
    expect(elements(draw(p), node => node.props['aria-busy'] === true)).toHaveLength(1)
    p[key].status = 'error'; p[key].error = 'Lỗi thử nghiệm'
    const tree = draw(p); expect(text(tree)).toContain('Lỗi thử nghiệm')
    click(button(tree, 'Thử lại')); expect(p.onRetry).toHaveBeenCalledExactlyOnceWith(name)
    expect(p.onWindowChange).not.toHaveBeenCalled()
  })
})

describe('forecast prerequisites and honest estimates', () => {
  it.each(['dwh', 'ai_forecast', 'history', 'suspended', 'bench'])('hides all forecast numbers when missing %s', reason => {
    const p = props()
    if (reason === 'dwh') { p.products = p.products.filter(product => product.familyId !== 'dwh'); p.roi.rows = [] }
    if (reason === 'ai_forecast') { p.products = p.products.filter(product => product.familyId !== 'ai_forecast'); p.roi.rows = [] }
    if (reason === 'history') p.forecast.observedWeeks = 2
    if (reason === 'suspended' || reason === 'bench') p.products = p.products.map(product => product.familyId === 'ai_forecast' ? { ...product, suspendedFromWeek: reason === 'suspended' ? 9 : null, equipped: reason !== 'bench' } : product)
    const tree = draw(p)
    expect(text(panel(tree, 'Dự báo của AI Forecast'))).not.toContain('1.600')
    const chart = elements(tree, node => node.type === HistoryChart)[0]
    if (chart) expect(chart.props.forecast).toEqual([])
    expect(text(panel(tree, 'Lịch sử của bạn'))).not.toContain('1.600')
  })
  it('shows progress and remaining weeks as text, not just color', () => {
    const tree = draw(props(dataPanelsStates()['forecast-wait']))
    locked(tree, 'Xem dự báo', 'Cần 4 tuần dữ liệu · còn 2 tuần')
    const bar = one(tree, node => node.props.role === 'progressbar')
    expect(bar.props['aria-valuenow']).toBe(2)
    expect(bar.props['aria-valuetext']).toBe('2 trên 4 tuần dữ liệu')
    expect(bar.props.children.props.style.width).toBe('50%')
  })
  it('never shows a benefit or payback estimate for recently equipped technology', () => {
    const tree = draw(props(dataPanelsStates()['roi-wait']))
    expect(text(tree)).toContain('mới trang bị 1 tuần')
    expect(text(tree)).toContain('chưa đủ 4 tuần (1/4)')
    expect(text(panel(tree, 'Hoàn vốn công nghệ'))).not.toContain('3,9 tr')
    expect(text(panel(tree, 'Hoàn vốn công nghệ'))).not.toContain('≈ 15')
  })
  it('renders honest empty states for ready forecast and diagnoses without results', () => {
    const p = props({ forecast: { status: 'ready', observedWeeks: 8, points: [] }, diagnoses: { status: 'ready', rows: [] } })
    const tree = draw(p)
    expect(text(panel(tree, 'Dự báo của AI Forecast'))).toContain('Chưa có dự báo')
    expect(text(panel(tree, 'Chẩn đoán của BI'))).toContain('Chưa có kết luận BI')
    expect(elements(panel(tree, 'Chẩn đoán của BI'), node => node.type === 'table')).toHaveLength(0)
    expect(one(tree, node => node.type === HistoryChart).props.forecast).toEqual([])
  })
  it('does not invent forecast points when eligible but no projection is provided', () => {
    const tree = draw(props(dataPanelsStates()['forecast-empty']))
    expect(text(panel(tree, 'Dự báo của AI Forecast'))).toContain('Chưa có dự báo')
    expect(one(tree, node => node.type === HistoryChart).props.forecast).toEqual([])
  })
  it('formats Vietnamese money through the shared integer helper', () => {
    expect(formatVnd(1_800_000_000)).toBe('1,8 tỷ')
    expect(formatVnd(10_500)).toBe('10.500đ')
    expect(text(draw(props()))).toContain('150.000đ')
  })
  it.each(['foreign', 'future', 'overflow', 'fractional-money', 'bad-band', 'four-weeks', 'confidence', 'bad-roi'])('fails closed on %s data', invalid => {
    const p = props()
    if (invalid === 'foreign') p.history = { ...p.history!, companyId: 'other' }
    if (invalid === 'future') p.history = { ...p.history!, throughRound: 9 }
    if (invalid === 'overflow') p.history = { ...p.history!, history: [{ ...dataHistory[7]!, sectors: [{ ...dataHistory[7]!.sectors[0]!, packsSold: Number.MAX_SAFE_INTEGER }, { ...dataHistory[7]!.sectors[0]!, categoryId: 'other', packsSold: 1 }] }] }
    if (invalid === 'fractional-money') p.roi.rows[0]!.paidVnd = 0.5
    if (invalid === 'bad-band') p.forecast.points[0]!.lowerPacks = 9999
    if (invalid === 'four-weeks') p.forecast.points.push({ round: 12, packsSold: 1700, lowerPacks: 1400, upperPacks: 2000 })
    if (invalid === 'confidence') p.diagnoses.rows[0]!.confidence = 4 as any
    if (invalid === 'bad-roi') p.roi.rows[0]!.result = { kind: 'estimate', weeks: Infinity }
    const tree = draw(p)
    expect(text(tree)).toContain('Dữ liệu không hợp lệ')
    expect(elements(tree, node => node.type === HistoryChart || node.type === 'table')).toHaveLength(0)
    click(button(tree, 'Thử lại')); expect(p.onRetry).toHaveBeenCalledExactlyOnceWith('history')
  })
  it('narrows a supplied 52-week owner projection to the selected 4-week view', () => {
    const tree = draw(props({ selectedWindow: 4, history: historyFixture(52) }))
    expect(one(tree, node => node.type === HistoryChart).props.rows.map((row: Props) => row.round)).toEqual([5, 6, 7, 8])
  })
})

const chartProps = (): HistoryChartProps => ({ windowWeeks: 12, throughRound: 8, rows: dataHistory.map(row => ({ round: row.round, packsSold: row.sectors[0]!.packsSold })), forecast: props().forecast.points })
const chart = (p: HistoryChartProps) => renderHooks(() => HistoryChart(p))
describe('dynamic history chart geometry and interaction', () => {
  it('renders desktop and phone from the same data, all points, uncertainty bands and missing window', () => {
    const tree = chart(chartProps())
    expect(elements(tree, node => node.type === 'svg').map(node => node.props.viewBox)).toEqual(['0 0 720 300', '0 0 340 280'])
    expect(elements(tree, node => node.props.className === 'tc-chart__dot')).toHaveLength(16)
    expect(elements(tree, node => node.props.className === 'tc-chart__fdot')).toHaveLength(6)
    expect(elements(tree, node => node.props.className === 'tc-chart__band')).toHaveLength(2)
    expect(renderToStaticMarkup(tree)).toContain('Chưa có dữ liệu (4 tuần)')
    expect(elements(tree, node => node.props.className === 'tc-chart__grid')).toHaveLength(6)
  })
  it('does not connect missing observations or zero-fill them', () => {
    const p = chartProps(); p.rows = p.rows.filter(row => row.round !== 4)
    const tree = chart(p)
    for (const path of elements(tree, node => node.type === 'path' && node.props.className === 'tc-chart__line')) expect(path.props.d.match(/M/g)).toHaveLength(2)
    expect(elements(tree, node => node.props.className === 'tc-chart__hit' && node.props['aria-label'] === 'Tuần 4: chưa có dữ liệu')).toHaveLength(2)
  })
  it('shows the same readout on focus and nearest-X pointer interaction', () => {
    const p = chartProps()
    let tree = chart(p)
    elements(tree, node => node.props.className === 'tc-chart__hit' && node.props['aria-label'].startsWith('Tuần 9:'))[0]!.props.onFocus()
    tree = chart(p)
    expect(text(one(tree, node => node.props.className === 'tc-chart__readout'))).toContain('1.600 góiDự báo · 1.470 – 1.730 gói')
    elements(tree, node => node.type === 'svg')[0]!.props.onPointerMove({ clientX: 720, currentTarget: { getBoundingClientRect: () => ({ width: 720, left: 0 }) } })
    tree = chart(p)
    expect(text(one(tree, node => node.props.className === 'tc-chart__readout'))).toContain('1.680 gói')
    elements(tree, node => node.type === 'svg')[0]!.props.onPointerLeave()
    elements(tree, node => node.props.className === 'tc-chart__hit')[0]!.props.onBlur()
    expect(text(chart(p))).toContain('Trỏ hoặc dùng phím Tab')
  })
  it.each(['ArrowRight', 'ArrowLeft', 'Home', 'End'])('supports %s keyboard navigation', key => {
    const tree = chart(chartProps())
    const zone = elements(tree, node => node.props.className === 'tc-chart__hit')[5]!
    const focuses = Array.from({ length: 15 }, () => ({ focus: vi.fn() }))
    const event = { key, preventDefault: vi.fn(), currentTarget: { parentElement: { querySelectorAll: () => focuses } } }
    zone.props.onKeyDown(event)
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(focuses[{ ArrowRight: 6, ArrowLeft: 4, Home: 0, End: 14 }[key]!]!.focus).toHaveBeenCalledOnce()
  })
  it.each([0, 1, Number.MAX_SAFE_INTEGER])('keeps zero, flat and large series geometry finite: %s', packsSold => {
    const tree = chart({ windowWeeks: 4, throughRound: 8, rows: [{ round: 8, packsSold }], forecast: [] })
    expect(renderToStaticMarkup(tree)).not.toMatch(/NaN|Infinity/)
  })
  it('ships scoped container layouts, 44px controls, visible focus and reduced-motion rules', () => {
    const css = readFileSync(new URL('../src/screens/data-panels/styles.css', import.meta.url), 'utf8')
    const chartCss = readFileSync(new URL('../src/screens/data-panels/chart.css', import.meta.url), 'utf8')
    for (const rule of ['@container tc (max-width: 767px)', 'min-height: 44px', ':focus-visible', 'prefers-reduced-motion', 'content: attr(data-label)']) expect(css).toContain(rule)
    expect(chartCss).toContain('forced-colors: active')
    expect(chartCss).toContain('.tc-chart-box--phone { display: block; }')
  })
})
