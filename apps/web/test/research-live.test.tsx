import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GetStateResponseSchema, ResearchOwnerViewSchema, TechFeatureSchema, TechOwnerProjectionSchema, type OwnerMatchState } from '@tc/contracts'
import { researchPanelData } from '../src/api/research.ts'
import ResearchMatch, { type ResearchMatchProps } from '../src/screens/data-panels/ResearchMatch.tsx'
import HistoryChart from '../src/screens/data-panels/chart.tsx'
import { dataContent, dataHistory, dataProduct, historyFixture } from '../src/screens/data-panels/fixtures.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks, useId: () => 'research-test' }))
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
function owner(windowWeeks: 0 | 1 | 4 | 12 | 52 = 12): OwnerMatchState {
  const stars = windowWeeks === 52 ? 3 : windowWeeks === 12 ? 2 : 1
  const products = [dataProduct('viettel_dwh', stars), dataProduct('vnpt_bi', 2), dataProduct('fpt_ai_forecast')].filter(product => windowWeeks > 1 || product.familyId !== 'dwh')
  return GetStateResponseSchema.parse({ state: {
    matchId: 'match-1', contentVersion: 'an-phu-beta', round: 10, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 2, weeks: 52,
    company: { id: 'company-1', name: 'Công ty của bạn', profile: 'PLAYER', cash: 500_000_000, regionId: 'R1', categoryId: 'C01', partnerOutletIds: [], warehouseCapacityUnits: 0,
      policies: { priceIndexBps: 10_000, prices: [], deliveryLimits: [], replenishment: [] }, workforce: [] },
    competitors: [], inventoryLots: [], purchaseOrders: [], gtOrders: [], receivables: [], payables: [],
    ledgerBalances: { companyId: 'company-1', balances: Object.fromEntries(['cash', 'inventory', 'receivable', 'payable', 'equity', 'revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance'].map(account => [account, 0])) },
    research: historyFixture(windowWeeks),
    tech: TechOwnerProjectionSchema.parse({
      company: { companyId: 'company-1', capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [], products,
        shop: { week: 10, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
          offers: Array.from({ length: 5 }, (_, index) => ({ offerId: `offer-${index}`, slot: index + 1, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) } },
      features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) })), vendors: [],
    }),
  } }).state
}
function props(state = owner()): ResearchMatchProps {
  return { view: { state }, content: { tech: dataContent } as ResearchMatchProps['content'], companyId: state.company.id,
    draft: { commands: [], add: vi.fn(), undo: vi.fn(), clear: vi.fn(), status: 'idle' }, report: null, focusClusterId: null,
    navigate: vi.fn(), refresh: vi.fn().mockResolvedValue(undefined), onBack: vi.fn(), onOpenShop: vi.fn(), onOpenEffects: vi.fn() }
}
const draw = (p: ResearchMatchProps) => renderHooks(() => ResearchMatch(p))
const radios = (tree: ReactNode) => elements(tree, node => node.type === 'input' && node.props.type === 'radio')
const chart = (tree: ReactNode) => elements(tree, node => node.type === HistoryChart)
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=10`); resetHooks() })

describe('W09 live research owner data', () => {
  it.each([0, 1, 4, 12, 52] as const)('honors the authoritative %s-week entitlement', window => {
    const state = owner(window)
    const before = structuredClone(state)
    const p = props(state)
    const tree = draw(p)
    expect(radios(tree).map(node => node.props.disabled)).toEqual([false, window < 4, window < 12, window < 52])
    expect(chart(tree)).toHaveLength(window === 0 ? 0 : 1)
    if (window !== 0) {
      expect(chart(tree)[0]!.props.rows.map((row: Props) => row.round)).toEqual(window === 1 ? [8] : window === 4 ? [5, 6, 7, 8] : [1, 2, 3, 4, 5, 6, 7, 8])
      expect(chart(tree)[0]!.props.forecast).toEqual([])
    }
    expect(text(tree)).not.toContain('Dữ liệu không hợp lệ')
    expect(state).toEqual(before)
    expect(p.draft.add).not.toHaveBeenCalled()
  })
  it('narrows the owner history locally and refuses a locked radio handler', () => {
    const p = props()
    let tree = draw(p)
    radios(tree)[1]!.props.onChange()
    tree = draw(p)
    expect(chart(tree)[0]!.props.rows.map((row: Props) => row.round)).toEqual([5, 6, 7, 8])
    radios(tree)[3]!.props.onChange()
    tree = draw(p)
    expect(chart(tree)[0]!.props.windowWeeks).toBe(4)
  })
  it('hides a selected deep window immediately when server entitlement shrinks', () => {
    const p = props()
    draw(p)
    p.view.state = owner(1)
    const tree = draw(p)
    expect(chart(tree)).toHaveLength(0)
    expect(text(tree)).toContain('Cửa sổ lịch sử đã khóa')
    radios(tree)[0]!.props.onChange()
    expect(chart(draw(p))[0]!.props.rows).toEqual([{ round: 8, packsSold: 1560 }])
  })
  it('uses server entitlement even when equipped DWH suggests a larger window', () => {
    const state = owner()
    state.research = historyFixture(1)
    expect(radios(draw(props(state))).map(node => node.props.disabled)).toEqual([false, true, true, true])
  })
  it('renders absent research and legacy M1 without leaking fixtures or modifying the draft', () => {
    const state = owner()
    delete state.research
    delete state.tech
    const p = props(state)
    const tree = draw(p)
    expect(text(tree)).toContain('chưa hoạt động trong trận này')
    expect(chart(tree)).toHaveLength(0)
    expect(elements(tree, node => node.type === 'table')).toHaveLength(0)
    expect(text(tree)).not.toMatch(/1\.600|38 đơn|60 tuần/)
    expect(p.draft.add).not.toHaveBeenCalled()
  })
  it('distinguishes empty closed history from a system that is off', () => {
    const state = owner()
    state.research = ResearchOwnerViewSchema.parse({ ...state.research, throughRound: 0, history: [] })
    const tree = draw(props(state))
    expect(text(tree)).toContain('Chưa có tuần nào đã đóng')
    expect(text(tree)).not.toContain('0 gói')
    expect(chart(tree)).toHaveLength(0)
  })
  it('renders existing sparse observations, never fills missing weeks with zero', () => {
    const state = owner()
    state.research = ResearchOwnerViewSchema.parse({ ...state.research, history: dataHistory.filter(row => row.round !== 4) })
    const tree = draw(props(state))
    expect(chart(tree)[0]!.props.rows).toHaveLength(7)
    expect(chart(tree)[0]!.props.rows.some((row: Props) => row.round === 4)).toBe(false)
  })
  it.each(['REPORT', 'FINISHED'] as const)('accepts the just-closed round during %s', phase => {
    const state = owner()
    state.round = 8; state.phase = phase; state.phaseDeadline = null
    if (phase === 'FINISHED') state.weeks = undefined
    const tree = draw(props(state))
    expect(text(tree)).not.toContain('Dữ liệu không hợp lệ')
    expect(chart(tree)[0]!.props.throughRound).toBe(8)
    expect(text(tree)).toContain('Dữ liệu đã đóng đến tuần 8')
    expect(text(tree)).not.toContain('đang chuẩn bị')
  })
  it('shows configured BI/forecast effects but no fabricated forecasts, diagnoses or ROI', () => {
    const tree = draw(props())
    for (const label of ['Chẩn đoán mức 2/3 · cấu hình', 'Sai số −10% · cấu hình', 'Chưa có dự báo', 'Chưa có kết luận BI', 'Chưa đo được', 'Máy chủ chưa cung cấp dự báo']) expect(text(tree)).toContain(label)
    expect(chart(tree)[0]!.props.forecast).toEqual([])
    expect(text(tree)).not.toMatch(/38 đơn|đang lỗ|≈|±6%|Lần hết hàng|Trung bình 4 tuần/)
    expect(text(tree)).not.toMatch(/viettel|vnpt|\bfpt\b|misa|bkav/i)
  })
  it.each(['suspended', 'bench', 'disabled'] as const)('does not advertise an unavailable family effect: %s', mode => {
    const state = owner()
    if (mode === 'disabled') {
      const content = structuredClone(dataContent)
      content.families.find(family => family.id === 'ai_forecast')!.enabled = false
      expect(researchPanelData(state, content, 12).live.forecastReductionBps).toBe(null)
    } else {
      for (const product of state.tech!.company.products) {
        if (mode === 'suspended') product.suspendedFromWeek = 10
        else product.equipped = false
      }
      const data = researchPanelData(state, dataContent, 12)
      expect(data.live.diagnosisLevel).toBe(0)
      expect(data.live.forecastReductionBps).toBe(null)
      expect(text(draw(props(state)))).not.toContain('Sai số −10%')
    }
  })
  it('shows owner vendor forecast effects separately, with public names and no additive promise', () => {
    const state = owner()
    state.tech!.company.products[0] = dataProduct('fpt_dwh', 2)
    const effect = dataContent.vendors.find(vendor => vendor.id === 'fpt')!.thresholds[0]!.effects[0]!
    state.tech!.vendors = [{ vendorId: 'fpt', count: 2, activeThreshold: 2, effects: [effect] }]
    const data = researchPanelData(state, dataContent, 12)
    expect(data.live.vendorEffects[0]!.reductionBps).toBe(500)
    const tree = draw(props(state))
    expect(text(tree)).toContain(dataContent.vendors.find(vendor => vendor.id === 'fpt')!.publicName)
    expect(text(tree)).toContain('không phải cộng trực tiếp')
  })
  it.each(['foreign', 'future', 'foreign-match', 'overflow'] as const)('fails closed for %s owner data', invalid => {
    const p = props()
    if (invalid === 'foreign') p.view.state.research!.companyId = 'other'
    if (invalid === 'foreign-match') p.view.state.research!.matchId = 'other'
    if (invalid === 'future') { p.view.state.research!.throughRound = 10; p.view.state.research!.history = [{ ...dataHistory[7]!, round: 10 }] }
    if (invalid === 'overflow') p.view.state.research!.history[0]!.sectors = [{ ...dataHistory[0]!.sectors[0]!, packsSold: Number.MAX_SAFE_INTEGER }, { ...dataHistory[0]!.sectors[0]!, categoryId: 'other', packsSold: 1 }]
    const tree = draw(p)
    expect(text(tree)).toContain('Dữ liệu không hợp lệ')
    expect(chart(tree)).toHaveLength(0)
    expect(elements(tree, node => node.type === 'table')).toHaveLength(0)
  })
  it('provides explicit missing-public-content state, never falls back to fixtures', () => {
    const p = props(); delete p.content.tech
    const tree = draw(p)
    expect(text(tree)).toContain('Chưa có danh mục công nghệ')
    expect(chart(tree)).toHaveLength(0)
  })
  it('wires only real navigation callbacks; missing optional navigation stays disabled', () => {
    const p = props()
    let tree = draw(p)
    for (const label of ['Quay lại điều hành', 'Mở Shop công nghệ', 'Xem tác động từng công nghệ']) elements(tree, node => node.type === 'button' && text(node) === label)[0]!.props.onClick()
    expect(p.onBack).toHaveBeenCalledOnce(); expect(p.onOpenShop).toHaveBeenCalledOnce(); expect(p.onOpenEffects).toHaveBeenCalledOnce()
    p.onOpenShop = undefined; p.onOpenEffects = undefined
    tree = draw(p)
    expect(elements(tree, node => node.type === 'button' && text(node) === 'Mở Shop công nghệ')[0]!.props.disabled).toBe(true)
    expect(elements(tree, node => node.type === 'button' && text(node) === 'Xem tác động từng công nghệ')[0]!.props.disabled).toBe(true)
  })
  it('keeps read-only history usable while the shared draft is Ready-locked', () => {
    const p = props(); p.view.state.phase = 'LOCKED'; p.view.state.phaseDeadline = null
    expect(chart(draw(p))).toHaveLength(1)
    expect(p.draft.add).not.toHaveBeenCalled()
  })
  it('renders loading and a handled refresh rejection on retry', async () => {
    const p = props(); p.companyId = 'foreign'; vi.mocked(p.refresh).mockRejectedValue(new Error('offline'))
    let tree = draw(p)
    elements(tree, node => !!node.props.onClick && text(node) === 'Thử lại')[0]!.props.onClick()
    tree = draw(p)
    expect(text(tree)).toContain('Đang tải dữ liệu nghiên cứu')
    await Promise.resolve()
    tree = draw(p)
    expect(text(tree)).toContain('Không tải được dữ liệu nghiên cứu')
    expect(p.draft.clear).not.toHaveBeenCalled()
  })
  it('clears a failed retry when a later refresh supplies valid research', async () => {
    const p = props(); p.view.state.research!.companyId = 'foreign'; vi.mocked(p.refresh).mockRejectedValue(new Error('offline'))
    elements(draw(p), node => !!node.props.onClick && text(node) === 'Thử lại')[0]!.props.onClick()
    await Promise.resolve()
    expect(text(draw(p))).toContain('Không tải được dữ liệu nghiên cứu')
    p.view.state = owner()
    draw(p)
    const tree = draw(p)
    expect(text(tree)).not.toContain('Không tải được dữ liệu nghiên cứu')
    expect(chart(tree)).toHaveLength(1)
    expect(p.refresh).toHaveBeenCalledOnce()
  })
  it('uses native history disclosure and visibly disables unavailable live analysis', () => {
    const tree = draw(props())
    const details = elements(tree, node => node.type === 'details')[0]!
    expect(details.props.onToggle).toBeUndefined()
    expect(elements(details, node => node.type === 'summary')).toHaveLength(1)
    expect(elements(details, node => node.type === 'tbody')[0]!.props.children[0]).toHaveLength(8)
    const analyze = elements(tree, node => node.type === 'button' && text(node) === 'Phân tích sâu nguyên nhân')[0]!
    expect(analyze.props.disabled).toBe(true)
    expect(elements(tree, node => node.type === 'span' && node.props.id === analyze.props['aria-describedby'])).toHaveLength(1)
    expect(text(tree)).toContain('Chưa có kết luận BI')
    expect(text(tree)).toContain('Chưa có dự báo')
    expect(elements(tree, node => node.type === 'button' && /Sửa ở Kênh bán|Xem giới hạn giao/.test(text(node)))).toHaveLength(0)
  })
  it('keeps entitled history available without an owner tech slice', () => {
    const state = owner(1); delete state.tech
    const tree = draw(props(state))
    expect(chart(tree)[0]!.props.rows).toEqual([{ round: 8, packsSold: 1560 }])
    expect(text(tree)).toContain('Kỳ trước miễn phí')
    expect(text(tree)).toContain('Cần BI 1★')
    expect(text(tree)).not.toContain('Sai số −10%')
  })
  it('describes a history-only chart without promising future projections', () => {
    const tree = renderHooks(() => HistoryChart({ windowWeeks: 4, throughRound: 8, rows: [{ round: 8, packsSold: 1560 }], forecast: [] }))
    const markup = renderToStaticMarkup(tree)
    expect(markup).toContain('Lượng bán của bạn theo các tuần đã đóng')
    expect(markup).toContain('Đã đóng')
    expect(markup).not.toContain('Hiện tại')
    expect(markup).not.toContain('khoảng dự báo')
  })
  it('renders live populated markup without non-finite values', () => {
    expect(renderToStaticMarkup(draw(props()))).not.toMatch(/NaN|Infinity/)
  })
})
