import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RiskCommandSchema, RiskOwnerProjectionSchema } from '@tc/contracts'
import RiskScreen from '../src/screens/risk/index.tsx'
import { riskContentFixture, riskFixtures, riskOwnerFixture, riskPropsFixture } from '../src/screens/risk/fixtures.ts'
import { Action, money, totalVnd } from '../src/screens/risk/presentation.tsx'
import type { CardId, RiskScreenProps } from '../src/screens/risk/types.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
type Props = Record<string, any>
function elements(node: ReactNode, match: (node: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(child => elements(child, match))
  if (!isValidElement<Props>(node)) return []
  const children = typeof node.type === 'function' ? (node.type as (props: Props) => ReactNode)(node.props) : node.props.children
  return [...(match(node) ? [node] : []), ...Children.toArray(children).flatMap(child => elements(child, match))]
}
function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(text).join('')
  if (!isValidElement<Props>(node) || node.props['aria-hidden']) return ''
  return text(typeof node.type === 'function' ? (node.type as (props: Props) => ReactNode)(node.props) : node.props.children)
}
function one(tree: ReactNode, match: (node: ReactElement<Props>) => boolean) {
  const matches = elements(tree, match)
  expect(matches).toHaveLength(1)
  return matches[0]!
}
const draw = (props: RiskScreenProps) => renderHooks(() => RiskScreen(props))
const button = (tree: ReactNode, label: string) => one(tree, node => node.type === 'button' && text(node) === label)
const control = (tree: ReactNode, id: string) => one(tree, node => node.type === 'button' && node.props.id === id)
const switchControl = (tree: ReactNode, label: string) => one(one(tree, node => node.type === 'label' && text(node) === label), node => node.type === 'input')
function click(node: ReactElement<Props>) { expect(node.props.disabled).not.toBe(true); node.props.onClick({ type: 'click' }) }
function disabled(tree: ReactNode, id: string, reason: string) {
  const node = control(tree, id)
  expect(node.props.disabled).toBe(true)
  expect(node.props['aria-disabled']).toBe(true)
  expect(text(one(tree, row => row.props.id === node.props['aria-describedby']))).toContain(reason)
}
function props(overrides: Partial<RiskScreenProps> = {}): RiskScreenProps {
  return riskPropsFixture({ onCommand: vi.fn(), onUndoCard: vi.fn(), onPeaceChange: vi.fn(), onRetry: vi.fn(), onRetryTargets: vi.fn(), onViewDraft: vi.fn(), onOpenChannels: vi.fn(), onBack: vi.fn(), ...overrides })
}
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=10`); resetHooks(); vi.unstubAllGlobals() })

describe('risk fixtures and every mockup state', () => {
  it('omits the channel navigation link when its callback is unavailable', () => {
    const p = props({ initialView: 'incidents', onOpenChannels: undefined })
    expect(text(draw(p))).toContain('Sự kiện thị trường')
    expect(text(draw(p))).not.toContain('Xem lại giá online · DMS Kênh bán')
    p.onOpenChannels = vi.fn()
    click(button(draw(p), 'Xem lại giá online · DMS Kênh bán'))
    expect(p.onOpenChannels).toHaveBeenCalledOnce()
  })
  it('renders every fixture, using schema-valid owner/content and fictional public names', () => {
    for (const [name, p] of Object.entries(riskFixtures())) {
      resetHooks()
      if (p.owner) expect(RiskOwnerProjectionSchema.safeParse(p.owner).success, name).toBe(true)
      const tree = draw(p)
      const html = renderToStaticMarkup(tree)
      expect(html, name).not.toMatch(/Viettel|VNPT|MISA|FPT|CMC|Cốc Cốc/i)
      expect(text(tree).length, name).toBeGreaterThan(20)
    }
    expect(riskContentFixture.cards).toHaveLength(4)
  })
  it.each([
    ['cards', ['Thẻ trên tay', 'Phòng thủ của bạn', 'Cửa sổ phòng thủ', 'Trần tiền thẻ vòng này', 'Nhịp độ', 'Khiên của bạn', 'Dải phòng thủ công khai', 'Không có ở PvP xếp hạng']],
    ['picker', ['Chọn mục tiêu', 'Minh Phát', 'Khánh Vy', '3 công ty khác', 'Trước khi bấm', 'Có thể bị truy vết', 'Luật chống dồn mục tiêu', '94 tr → 88 tr', '18 tr']],
    ['incidents', ['Cảnh báo tuần 11', 'Khu Công Nghiệp', 'Đô Thị Mới', 'Khu Dân Cư', 'Ngập kho', 'Sự cố máy trạm', 'Sự cố ngẫu nhiên', 'Sự cố hạ tầng dữ liệu', 'Sự kiện thị trường', '7,68 tr', 'không được bảo hiểm', 'được cứu']],
    ['insurance', ['Yêu cầu bồi thường', 'Chờ chi trả', 'Đã chi', '7,68 tr', '3,2 tr', 'Phí bảo hiểm tuần này', '540.000đ', 'Ví dụ một lần mất hàng', 'Hợp đồng của bạn', 'Không có trong Beta', 'Bảo hiểm là một lựa chọn']],
    ['report', ['Bạn dùng thẻ', 'Bạn bị ảnh hưởng', 'Cách tính thẻ lên bạn', '70% → 49%', 'Bản tin tuần', 'Số Việt bị truy vết', '36 tr']],
    ['early', ['Thẻ đối kháng mở từ tuần 8', 'còn 2 tuần']],
    ['peace', ['Hòa bình đang bật', 'Tutorial/Casual']],
    ['cooldown', ['Còn 2 vòng', 'Dùng thẻ ở tuần 9']],
    ['cap', ['Vượt trần tiền thẻ 3,8 tr']],
    ['short', ['Không đủ tiền mặt sau các lệnh nháp']],
    ['locked', ['Pha chuẩn bị đã kết thúc']],
    ['pending', ['Đang xử lý lệnh']],
    ['no-targets', ['Không có đối thủ nhắm được', '7 công ty khác']],
    ['targets-loading', ['Đang tải danh sách mục tiêu công khai']],
    ['targets-error', ['Không tải được mục tiêu', 'Thử lại mục tiêu']],
    ['rejected', ['Chưa thêm được thẻ', 'Chọn lại mục tiêu', 'Lệnh nháp không đổi']],
    ['draft', ['Đã thêm thẻ vào lệnh nháp', 'Hoàn tác thẻ']],
    ['quiet', ['Chưa có sự cố nào']],
    ['storm', ['Bão ngập', 'Tuyến giao hàng', 'Đang phục hồi']],
    ['power', ['Mất điện', 'Khu Công Nghiệp', 'Đang phục hồi']],
    ['insurance-off', ['Chưa bật', 'không có bồi thường']],
    ['insurance-short', ['Không đủ tiền mặt đóng phí', '310.000đ', 'Xem lệnh nháp']],
    ['insurance-error', ['Chưa bật được bảo hiểm']],
    ['claim-rejected', ['Không bồi thường', 'Bảo hiểm chưa bật lúc xảy ra', '0đ']],
    ['claims-empty', ['Chưa có yêu cầu']],
    ['report-empty', ['Bạn chưa dùng thẻ tuần này', 'Không có thẻ tác động tuần này', 'Chưa có bản tin tuần']],
    ['report-success', ['thành công', 'Bạn bị truy vết']],
    ['report-refund', ['hoàn tiền', '+6 tr hoàn / −6 tr trả · ròng 0đ']],
  ] as const)('renders %s state', (name, labels) => {
    const tree = draw(riskFixtures()[name]!)
    for (const label of labels) expect(text(tree)).toContain(label)
  })
  it('loading has no action controls, error retries and missing owner is empty', () => {
    const fixtures = riskFixtures()
    let tree = draw(fixtures.loading!)
    expect(one(tree, node => node.props.role === 'status').props['aria-busy']).toBe('true')
    expect(elements(tree, node => node.type === 'button')).toHaveLength(0)
    const p = props({ error: 'Lỗi kết nối' })
    tree = draw(p)
    click(button(tree, 'Thử lại'))
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith()
    expect(text(tree)).toContain('Lệnh nháp của bạn vẫn được giữ')
    tree = draw(fixtures.empty!)
    expect(text(tree)).toContain('Rủi ro chưa sẵn sàng')
    expect(elements(tree, node => node.type === 'button')).toHaveLength(0)
  })
  it('invalid boundary DTOs and unsafe money fail closed', () => {
    const p = props()
    expect(text(draw({ ...p, owner: { ...p.owner!, asOfRound: 53 } }))).toContain('Dữ liệu rủi ro không hợp lệ')
    expect(text(draw({ ...p, openingCashVnd: Number.MAX_SAFE_INTEGER + 1 }))).toContain('Dữ liệu rủi ro không hợp lệ')
    expect(text(draw({ ...p, draftCashVnd: -1 }))).toContain('Dữ liệu rủi ro không hợp lệ')
    expect(text(draw({ ...p, content: { ...p.content, cards: [] } }))).toContain('Dữ liệu rủi ro không hợp lệ')
    expect(text(draw({ ...p, incidentDetails: { flood: { lostRevenueVnd: 0.5 } } }))).toContain('Dữ liệu rủi ro không hợp lệ')
  })
  it('locks each unavailable card with a visible described reason', () => {
    for (const [name, reason] of [['early', 'Mở từ tuần 8'], ['peace', 'Hòa bình đang bật'], ['cooldown', 'còn 2 vòng'], ['cap', 'Vượt trần'], ['short', 'Không đủ tiền'], ['locked', 'Pha chuẩn bị'], ['pending', 'Đang xử lý'], ['draft', 'Đã có thẻ']] as const) {
      resetHooks()
      const tree = draw(riskFixtures()[name]!)
      for (const card of riskContentFixture.cards) disabled(tree, `risk-pick-${card.id}`, name === 'short' && card.id === 'data_lock' ? 'Vượt trần tiền thẻ' : reason)
    }
    resetHooks()
    disabled(draw(props()), 'risk-pick-data_lock', 'Vượt trần tiền thẻ 9,4 tr')
  })
})

describe('risk actions, authoritative payloads and privacy', () => {
  it.each(['channel_jam', 'web_break', 'malware', 'data_lock'] as CardId[])('selects %s and dispatches exactly its command without changing economics', cardId => {
    const p = props({ openingCashVnd: 180_000_000, draftCashVnd: 180_000_000 })
    const before = JSON.stringify(p.owner)
    let tree = draw(p)
    click(control(tree, `risk-pick-${cardId}`))
    tree = draw(p)
    expect(control(tree, `risk-pick-${cardId}`).props['aria-pressed']).toBe(true)
    disabled(tree, 'risk-add-card', 'Chọn một mục tiêu hợp lệ')
    const radio = elements(tree, node => node.type === 'input' && node.props.type === 'radio')[0]!
    radio.props.onChange()
    tree = draw(p)
    click(control(tree, 'risk-add-card'))
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'PLAY_DISRUPTION_CARD', cardId, targetCompanyId: radio.props.value })
    expect(RiskCommandSchema.safeParse((p.onCommand as ReturnType<typeof vi.fn>).mock.calls[0]![0]).success).toBe(true)
    expect(JSON.stringify(p.owner)).toBe(before)
  })
  it('only renders legal targets and aggregate hidden count, never individual locked reasons', () => {
    const p = props({ initialCardId: 'channel_jam' })
    p.companies.secret = { name: 'Không được lộ tên', kind: 'NPC' }
    p.targetOptions.channel_jam = { hiddenCount: 3, targets: [p.owner!.targets[0]!, { ...p.owner!.targets[1]!, companyId: 'secret', shieldThroughRound: 12 }] }
    const tree = draw(p)
    expect(text(tree)).toContain('Minh Phát')
    expect(text(tree)).toContain('4 công ty khác')
    expect(text(tree)).not.toContain('Không được lộ tên')
    expect(elements(tree, node => node.type === 'input' && node.props.type === 'radio')).toHaveLength(1)
  })
  it('never shows raw owner targets when the legal-target projection is absent', () => {
    const p = props({ initialCardId: 'channel_jam', targetOptions: {} })
    const tree = draw(p)
    disabled(tree, 'risk-add-card', 'Chưa có danh sách mục tiêu hợp lệ')
    expect(text(tree)).not.toContain('Minh Phát')
    click(button(tree, 'Thử lại mục tiêu'))
    expect(p.onRetryTargets).toHaveBeenCalledExactlyOnceWith('channel_jam')
  })
  it('rejects duplicate, invalid and out-of-range legal-target projections', () => {
    const p = props({ initialCardId: 'channel_jam' })
    for (const option of [
      { targets: p.owner!.targets, hiddenCount: -1 },
      { targets: p.owner!.targets, hiddenCount: 4 },
      { targets: [p.owner!.targets[0]!, p.owner!.targets[0]!], hiddenCount: 3 },
      { targets: [{ ...p.owner!.targets[0]!, shieldThroughRound: -1 }], hiddenCount: 6 },
    ]) {
      const tree = draw({ ...p, targetOptions: { channel_jam: option } })
      disabled(tree, 'risk-add-card', 'Chưa có danh sách mục tiêu hợp lệ')
      expect(elements(tree, node => node.type === 'input' && node.props.type === 'radio')).toHaveLength(0)
      expect(text(tree)).not.toContain('Minh Phát')
    }
  })
  it('blocks loading/error target submissions and retries the selected card', () => {
    const p = props({ initialCardId: 'channel_jam', targetsStatus: { channel_jam: { error: 'Lỗi' } } })
    let tree = draw(p)
    disabled(tree, 'risk-add-card', 'Chưa có danh sách')
    click(button(tree, 'Thử lại mục tiêu'))
    expect(p.onRetryTargets).toHaveBeenCalledExactlyOnceWith('channel_jam')
    tree = draw({ ...p, targetsStatus: { channel_jam: { loading: true } } })
    disabled(tree, 'risk-add-card', 'Đang tải mục tiêu')
    expect(elements(tree, node => node.type === 'input' && node.props.type === 'radio')).toHaveLength(0)
  })
  it('revalidates a selected target after refresh and clears selection on card/round change', () => {
    const p = props({ initialCardId: 'channel_jam' })
    let tree = draw(p)
    elements(tree, node => node.type === 'input' && node.props.type === 'radio')[0]!.props.onChange()
    tree = draw({ ...p, targetOptions: { channel_jam: { targets: [], hiddenCount: 7 } } })
    disabled(tree, 'risk-add-card', 'Chọn một mục tiêu hợp lệ')
    expect(p.onCommand).not.toHaveBeenCalled()
    click(control(tree, 'risk-pick-web_break'))
    tree = draw(p)
    disabled(tree, 'risk-add-card', 'Chọn một mục tiêu hợp lệ')
    const next = props({ owner: riskOwnerFixture({ asOfRound: 11, asOfDay: 70, counterWindow: { resolveRound: 11, equipmentThroughRound: 10, counters: [] }, warnings: [] }) })
    draw(next)
    tree = draw(next)
    expect(elements(tree, node => node.props['aria-label'] === 'Chọn mục tiêu')).toHaveLength(0)
  })
  it('server rejection chooses again without dispatching or spending', () => {
    const p = props({ initialCardId: 'channel_jam', actionError: 'Mục tiêu không còn hợp lệ' })
    let tree = draw(p)
    elements(tree, node => node.type === 'input' && node.props.type === 'radio')[0]!.props.onChange()
    tree = draw(p)
    click(button(tree, 'Chọn lại mục tiêu'))
    tree = draw(p)
    disabled(tree, 'risk-add-card', 'Chọn một mục tiêu')
    expect(p.onRetryTargets).toHaveBeenCalledExactlyOnceWith('channel_jam')
    expect(p.onCommand).not.toHaveBeenCalled()
  })
  it('undo, back, draft and channels callbacks have no accidental event payload', () => {
    const p = props({ draftCard: { type: 'PLAY_DISRUPTION_CARD', cardId: 'channel_jam', targetCompanyId: 'rival-a' } })
    let tree = draw(p)
    click(control(tree, 'risk-undo-card'))
    expect(p.onUndoCard).toHaveBeenCalledExactlyOnceWith()
    click(button(tree, '← Về điều hành'))
    expect(p.onBack).toHaveBeenCalledExactlyOnceWith()
    click(button(tree, 'Sự cố và thiên tai'))
    tree = draw(p)
    click(button(tree, 'Xem lại giá online · DMS Kênh bán'))
    expect(p.onOpenChannels).toHaveBeenCalledExactlyOnceWith()
    click(button(tree, 'Xem bảo hiểm tồn kho'))
    tree = draw({ ...p, insuranceError: 'Lỗi bật hợp đồng' })
    click(button(tree, 'Xem lệnh nháp'))
    expect(p.onViewDraft).toHaveBeenCalledExactlyOnceWith()
  })
  it('peace toggle emits booleans only in allowed modes and remains controlled', () => {
    const p = props({ peaceAllowed: true })
    let tree = draw(p)
    const peace = switchControl(tree, 'Hòa bình')
    peace.props.onChange({ currentTarget: { checked: true } })
    expect(p.onPeaceChange).toHaveBeenCalledExactlyOnceWith(true)
    tree = draw(p)
    expect(switchControl(tree, 'Hòa bình').props.checked).toBe(false)
    tree = draw({ ...p, peaceAllowed: false })
    const locked = switchControl(tree, 'Hòa bình')
    expect(locked.props.disabled).toBe(true)
    expect(text(one(tree, node => node.props.id === locked.props['aria-describedby']))).toContain('Không có ở PvP xếp hạng')
  })
  it('insurance toggle emits both typed commands and shows next-week activation', () => {
    const p = props({ initialView: 'insurance' })
    let tree = draw(p)
    switchControl(tree, 'Bảo hiểm tồn kho').props.onChange({ currentTarget: { checked: false } })
    expect(p.onCommand).toHaveBeenLastCalledWith({ type: 'SET_INVENTORY_INSURANCE', enabled: false })
    tree = draw({ ...p, draftInsuranceEnabled: false })
    expect(text(tree)).toContain('Chưa bật · bản nháp')
    switchControl(tree, 'Bảo hiểm tồn kho').props.onChange({ currentTarget: { checked: true } })
    expect(p.onCommand).toHaveBeenLastCalledWith({ type: 'SET_INVENTORY_INSURANCE', enabled: true })
    expect(text(tree)).toContain('từ tuần sau khi bật; không bảo hiểm hồi tố')
  })
  it('insufficient premium blocks enrolment but never blocks cancellation', () => {
    const fixtures = riskFixtures()
    const onViewDraft = vi.fn()
    const p = props({ ...fixtures['insurance-short'], onViewDraft })
    let tree = draw(p)
    expect(switchControl(tree, 'Bảo hiểm tồn kho').props.disabled).toBe(true)
    click(button(tree, 'Xem lệnh nháp'))
    expect(onViewDraft).toHaveBeenCalledExactlyOnceWith()
    const enabled = props({ initialView: 'insurance', draftCashVnd: 0 })
    tree = draw(enabled)
    expect(switchControl(tree, 'Bảo hiểm tồn kho').props.disabled).toBe(false)
    switchControl(tree, 'Bảo hiểm tồn kho').props.onChange({ currentTarget: { checked: false } })
    expect(enabled.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'SET_INVENTORY_INSURANCE', enabled: false })
  })
  it('closes by button, deselect and Escape; restores focus to trigger without trapping focus', () => {
    const focus = vi.fn()
    vi.stubGlobal('document', { activeElement: { focus } })
    const p = props()
    let tree = draw(p)
    click(control(tree, 'risk-pick-channel_jam'))
    tree = draw(p)
    click(button(tree, 'Bỏ chọn'))
    expect(focus).toHaveBeenCalledOnce()
    tree = draw(p)
    expect(elements(tree, node => node.props['aria-label'] === 'Chọn mục tiêu')).toHaveLength(0)
    click(control(tree, 'risk-pick-channel_jam'))
    tree = draw(p)
    const panel = one(tree, node => node.props['aria-label'] === 'Chọn mục tiêu')
    expect(panel.props['aria-modal']).toBeUndefined()
    expect(panel.props.tabIndex).toBe(-1)
    click(one(tree, node => node.props['aria-label'] === 'Đóng chọn mục tiêu'))
    tree = draw(p)
    click(control(tree, 'risk-pick-channel_jam'))
    tree = draw(p)
    const stopPropagation = vi.fn()
    one(tree, node => typeof node.props.onKeyDown === 'function').props.onKeyDown({ key: 'Escape', stopPropagation })
    tree = draw(p)
    expect(stopPropagation).toHaveBeenCalledOnce()
    expect(elements(tree, node => node.props['aria-label'] === 'Chọn mục tiêu')).toHaveLength(0)
  })
})

describe('risk money, reporting and responsive accessibility', () => {
  it('formats exact Vietnamese claim amounts and rejects overflow/fractional money', () => {
    expect(money(7_680_000)).toBe('7,68 tr')
    expect(money(10_500)).toBe('10.500đ')
    expect(money(1_800_000_000)).toBe('1,8 tỷ')
    expect(money(-6_000_000)).toBe('−6 tr')
    expect(() => money(0.5)).toThrow(RangeError)
    expect(() => totalVnd([Number.MAX_SAFE_INTEGER, 1])).toThrow(RangeError)
    expect(totalVnd([Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER, 7_680_000])).toBe(7_680_000)
    expect(() => totalVnd([0.1])).toThrow(RangeError)
  })
  it('uses start-of-round cash for cap and current draft cash for affordability', () => {
    const tree = draw(props({ openingCashVnd: 180_000_000, draftCashVnd: 7_000_000 }))
    expect(text(tree)).toContain('18 tr')
    expect(control(tree, 'risk-pick-channel_jam').props.disabled).toBe(false)
    disabled(tree, 'risk-pick-malware', 'Không đủ tiền mặt sau các lệnh nháp')
  })
  it('claims distinguish due, overdue-unpaid and paid without treating due money as paid', () => {
    const p = props({ initialView: 'insurance' })
    const owner = p.owner!
    const tree = draw({ ...p, owner: riskOwnerFixture({ asOfRound: 12, asOfDay: 80, counterWindow: { resolveRound: 12, equipmentThroughRound: 11, counters: [] }, warnings: [], insurance: { ...owner.insurance, coveredRound: 12 } }) })
    expect(text(tree)).toContain('đến hạn, chờ tổng kết')
    expect(text(tree)).toContain('Đang chờ bồi thường7,68 tr')
    expect(text(tree)).toContain('Đã nhận3,2 tr')
  })
  it('does not fabricate probability reductions when detailed calculation is absent', () => {
    const tree = draw(props({ initialView: 'report', incidentDetails: {} }))
    expect(text(tree)).toContain('Không suy đoán')
    expect(text(tree)).not.toContain('70% → 49%')
  })
  it('keeps public trace identity separate from incoming incident attribution', () => {
    const tree = draw(props({ initialView: 'report' }))
    expect(text(tree)).toContain('Bên tấn công chưa rõ')
    expect(text(tree)).toContain('Số Việt bị truy vết')
    expect(text(tree)).not.toContain('Số Việt lên bạn')
  })
  it('shows a calm empty state and missing estimates rather than made-up benefits', () => {
    const p = props({ owner: riskOwnerFixture({ estimates: [], counterWindow: { resolveRound: 10, equipmentThroughRound: 9, counters: [] } }), ownDefenseBand: undefined })
    const tree = draw(p)
    expect(text(tree)).toContain('Chưa có dữ liệu')
    expect(text(tree)).toContain('Chưa có đánh giá')
    expect(text(tree)).toContain('Chưa có phòng thủ')
  })
  it('ships container layouts, nonmodal sheet bounds, visible focus and touch targets', () => {
    const css = readFileSync(new URL('../src/screens/risk/styles.css', import.meta.url), 'utf8')
    expect(css).toContain('@container tc (max-width: 767px)')
    expect(css).toContain('@container tc (max-width: 1023px)')
    expect(css).toContain('min-height: var(--tc-touch)')
    expect(css).toContain(':focus-visible')
    expect(css).toContain('prefers-reduced-motion')
    expect(css).toContain('forced-colors')
    expect(css.includes('position: absolute') && css.includes('var(--tc-bottom-h, 118px)') && css.includes('var(--tc-hud-h, 96px)')).toBe(true)
    const tree = draw(props())
    expect(elements(tree, node => node.type === 'table').every(table => elements(table, node => node.type === 'caption').length > 0)).toBe(true)
    expect(elements(tree, node => node.type === Action)).toHaveLength(4)
  })
})
