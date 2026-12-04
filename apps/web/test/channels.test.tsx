import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChannelCommandSchemas, OwnerChannelStateSchema, PublicChannelContentSchema, type OwnerOnlineOrder } from '@tc/contracts'
import Channels, { type ChannelsProps } from '../src/screens/channels/index.tsx'
import { channelsFixture, channelFixtureStates } from '../src/screens/channels/fixtures.ts'
import { Action, NumberControl, pct, sumVnd } from '../src/screens/channels/presentation.tsx'

type Props = Record<string, any>
function elements(node: ReactNode, match: (element: ReactElement<Props>) => boolean): ReactElement<Props>[] {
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
const draw = (p: ChannelsProps) => Channels(p)
const action = (tree: ReactNode, id: string) => one(one(tree, n => n.type === Action && n.props.id === id), n => n.type === 'button')
const select = (tree: ReactNode, label: string) => one(tree, n => n.type === 'select' && n.props['aria-label'] === label)
const number = (tree: ReactNode, label: string) => one(tree, n => n.type === NumberControl && n.props.label === label)
const panel = (tree: ReactNode, title: string) => one(tree, n => n.type === 'section' && n.props['aria-label'] === title)
const caseId = 'preview-noodle-case'
function props(state = 'ready', extra: Partial<ChannelsProps> = {}): ChannelsProps {
  return { ...channelsFixture(state), onCommand: vi.fn(), onViewChange: vi.fn(), onSelectSite: vi.fn(), onRentChange: vi.fn(), onSelectSku: vi.fn(), onPriceKindChange: vi.fn(), onProductOnlineChange: vi.fn(), onOverflowChange: vi.fn(), onUndoDraft: vi.fn(), onRetry: vi.fn(), onRetrySites: vi.fn(), onOpenRegions: vi.fn(), onOpenTechShop: vi.fn(), ...extra }
}
function transitLot(order: OwnerOnlineOrder, unitCostVnd: number, costRemainderVnd = 0): NonNullable<OwnerOnlineOrder['transitLots']>[number] {
  const allocation = order.allocations[0]!
  return {
    id: allocation.lotId, skuId: allocation.skuId, qty: allocation.qty,
    owner: { kind: 'COMPANY', companyId: order.companyId },
    location: { kind: 'WAREHOUSE', companyId: order.companyId, regionId: 'industrial' },
    supplierCompanyId: null, unitCostVnd, costRemainderVnd, receivedDay: 1, expiryDay: 300,
  }
}
function click(button: ReactElement<Props>) {
  expect(button.props.disabled).not.toBe(true)
  button.props.onClick()
}
function locked(tree: ReactNode, id: string, reason: string) {
  const control = action(tree, id)
  expect(control.props.disabled).toBe(true)
  expect(control.props['aria-disabled']).toBe(true)
  expect(control.props['aria-describedby']).toBe(`${id}-reason`)
  expect(text(one(tree, n => n.props.id === `${id}-reason`))).toContain(reason)
}
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=9`) })

describe('channels fixtures and complete screen states', () => {
  it.each(channelFixtureStates)('renders fixture %s with valid content, safe owner projection and no real vendors', state => {
    const p = props(state)
    expect(PublicChannelContentSchema.safeParse(p.content).success).toBe(true)
    if (p.owner) expect(OwnerChannelStateSchema.safeParse(p.owner).success).toBe(state !== 'invalid-mix')
    const html = renderToStaticMarkup(draw(p))
    expect(html).toContain('Kênh bán')
    expect(html).not.toMatch(/Viettel|VNPT|MISA|FPT|Shopee|Lazada|Tiki|TikTok/i)
    expect(html).not.toMatch(/NaN|Infinity|undefined/)
  })
  it('ports every DMS mockup section, channel cards, site facts, break-even and cash preview', () => {
    const tree = draw(props())
    for (const title of ['Ba kênh bán', 'Chia hàng và công suất nhặt', 'Mở cửa hàng riêng', 'Cửa hàng và công trình đã ký', 'Bản nháp tuần này', 'Gian hàng trên sàn · Chợ Mạng Sen', 'Web riêng (D2C)', 'Sản phẩm bán online', 'Nhóm hàng không bán online', 'Một đơn online, ví dụ minh họa']) expect(panel(tree, title)).toBeDefined()
    for (const value of ['77%', '1.840/2.400', '1 đang bán', '1 đang xây', 'Chốt mặt bằng KCN-03', '410 đơn/tuần', '188 tr → 124 tr', '2 công ty cùng chào', 'Trùng 35%', 'Công suất nhặt hàng dùng chung', '14.400đ', '17.600đ', '625 đơn/tuần', 'Cần CRM 1★', 'Chợ Mạng Sen']) expect(text(tree)).toContain(value)
    expect(elements(tree, n => n.type === 'article')).toHaveLength(3)
    expect(elements(tree, n => n.type === 'table')).toHaveLength(2)
    expect(elements(tree, n => n.type === 'caption')).toHaveLength(2)
    expect(text(tree)).toContain('chỉ quy cách lớn nhất')
  })
  it('ports every ERP mockup section and distinguishes revenue, fees and cash', () => {
    const tree = draw(props('erp'))
    for (const title of ['Từ doanh thu đến tiền mặt', 'Theo kênh, tuần 8', 'Tiền sẽ về khi nào', 'Hàng nằm ở đâu', 'Đơn online và đối soát', 'Bản nháp tuần này']) expect(panel(tree, title)).toBeDefined()
    for (const value of ['192,2 tr', '9,1 tr', '183,1 tr', '121,6 tr', '61,5 tr', '7 ngày', '2 ngày', 'sau giao · đang đo', 'chưa ghi doanh thu']) expect(text(tree)).toContain(value)
    expect(elements(tree, n => n.type === 'table')).toHaveLength(2)
  })
  it('loading/error/owner-empty do not expose economic controls and retry has no arguments', () => {
    for (const state of ['loading', 'owner-empty']) expect(elements(draw(props(state)), n => n.type === 'button')).toHaveLength(0)
    const loading = draw(props('loading'))
    expect(one(loading, n => String(n.props['aria-busy']) === 'true').props.role).toBe('status')
    const p = props('error')
    expect(text(one(draw(p), n => n.props.role === 'alert'))).toContain('Không tải được kênh bán')
    click(action(draw(p), 'channels-retry'))
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith()
  })
  it('site loading/error preserve allocation and drafts, suppress stale confirmation and retry locally', () => {
    for (const state of ['sites-loading', 'sites-error']) {
      const p = props(state, { selectedSiteId: 'KCN-03' })
      const tree = draw(p)
      expect(text(panel(tree, 'Bản nháp tuần này'))).toContain('15% → 20%')
      expect(panel(tree, 'Chia hàng và công suất nhặt')).toBeDefined()
      expect(elements(tree, n => n.type === Action && n.props.id === 'open-site')).toHaveLength(0)
      expect(elements(tree, n => n.type === 'input' && n.props.name === 'channel-site')).toHaveLength(0)
      if (state === 'sites-error') {
        click(action(tree, 'site-retry'))
        expect(p.onRetrySites).toHaveBeenCalledExactlyOnceWith()
      } else expect(text(one(tree, n => String(n.props['aria-busy']) === 'true'))).toContain('Đang tải mặt bằng và giá thuê')
    }
  })
  it('empty/no eligible sites link to regions and missing products/content remain useful', () => {
    const p = props('sites-empty')
    const tree = draw(p)
    expect(text(tree)).toContain('Chưa có mặt bằng nào chọn được')
    click(action(tree, 'channel-regions'))
    expect(p.onOpenRegions).toHaveBeenCalledExactlyOnceWith()
    expect(elements(tree, n => n.type === 'input' && n.props.name === 'channel-site').every(n => n.props.disabled)).toBe(true)
    for (const state of ['empty-content', 'empty-products']) {
      const tree = draw(props(state))
      expect(text(tree)).toContain('Chưa có sản phẩm bán online.')
      expect(text(tree)).toContain('Chưa có dữ liệu chia hàng')
      expect(text(tree)).toContain('Chưa có thay đổi trong bản nháp.')
    }
    const erp = draw(props('empty-content', { view: 'erp' }))
    expect(text(erp)).toContain('Chưa có báo cáo tiền thu')
    expect(text(erp)).toContain('đang đo')
    expect(text(draw(props('empty-content')))).toContain('Lãi đóng góp: đang đo.')
  })
  it.each([['locked-tms', 'TMS'], ['downgraded-erp', 'ERP']])('shows %s reason while existing stores and buildings survive', (state, family) => {
    const p = props(state)
    const tree = draw(p)
    locked(tree, 'open-site', `Cần ${family} 2★ (đang 1★)`)
    expect(text(tree)).toContain('Cửa hàng và công trình đã ký vẫn chạy')
    expect(text(panel(tree, 'Cửa hàng và công trình đã ký'))).toContain('Đang xây · tuần 10')
    expect(elements(tree, n => n.type === 'input' && n.props.name === 'channel-site').every(n => n.props.disabled)).toBe(true)
    click(action(tree, 'channel-tech'))
    expect(p.onOpenTechShop).toHaveBeenCalledExactlyOnceWith()
    click(action(tree, 'close-site-KDC-01'))
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'CLOSE_RETAIL_SITE', siteId: 'KDC-01' })
  })
  it('renders invalid 105% draft as an alert and repairs it via a validated preset', () => {
    const p = props('invalid-mix')
    expect(text(draw(p))).toContain('Tổng 105%')
    expect(text(one(draw(p), n => n.props.role === 'alert'))).toContain('Tổng chia hàng sai')
    click(one(draw(p), n => n.type === 'button' && text(n).startsWith('Cân bằng')))
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'SET_CHANNEL_MIX', skuId: caseId, gtBps: 4000, ownedStoreBps: 4000, marketplaceBps: 2000, d2cBps: 0 })
  })
  it('locks marketplace for missing packing staff but allows manual ERP at zero stars', () => {
    locked(draw(props('marketplace-locked')), 'online-MARKETPLACE', 'Thiếu nhân sự kho đóng gói')
    const p = props('marketplace-manual')
    click(action(draw(p), 'online-MARKETPLACE'))
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    locked(draw(p), 'online-D2C', 'Cần CRM 1★')
  })
  it.each([['d2c-open', 'Đang bán'], ['d2c-building', 'Đang xây · tuần 10']])('renders %s lifecycle without presenting another opening', (state, label) => {
    const p = props(state)
    expect(text(panel(draw(p), 'Web riêng (D2C)'))).toContain(label)
    click(action(draw(p), 'online-D2C'))
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'CLOSE_ONLINE_CHANNEL', kind: 'D2C' })
  })
  it.each([['ready', 'Đã đặt'], ['order-in-transit', 'Đang giao'], ['order-delivered', 'Giao thành công'], ['order-refused', 'Từ chối nhận'], ['order-returned', 'Đã hoàn hàng'], ['order-cancelled', 'Đã hủy']])('renders %s order and correct settlement availability', (state, label) => {
    const tree = draw(props(state, { view: 'erp' }))
    const orders = panel(tree, 'Đơn online và đối soát')
    expect(text(orders)).toContain(label)
    expect(text(orders).includes('Ngày 58')).toBe(['order-delivered', 'order-returned'].includes(state))
    if (state === 'order-delivered') { expect(text(orders)).toContain('120.000đ'); expect(text(orders)).toContain('86.400đ') }
    if (state === 'order-returned') expect(text(orders)).toContain('0đ')
  })
  it('O02 renders both opening gates and a surviving D2C after CRM removal', () => {
    for (const family of ['DMS', 'CRM'] as const) {
      const p = props('d2c-ready'); p.activeStars[family] = 0
      const html = renderToStaticMarkup(draw(p))
      expect(html).toContain(`Cần ${family} 1★`)
      expect(html).toContain('disabled')
      locked(draw(p), 'online-D2C', `Cần ${family} 1★`)
    }
    const p = props('d2c-open'); p.activeStars.CRM = 0
    const html = renderToStaticMarkup(draw(p))
    expect(html).toContain('Đang bán')
    expect(html).toContain('Cố định mỗi tuần')
    expect(html).toContain('Phí thanh toán')
    expect(html).toContain('Hiệu ứng giữ khách không hoạt động')
    expect(html).toContain('Web riêng vẫn hoạt động và chịu phí')
    expect(action(draw(p), 'online-D2C').props.disabled).not.toBe(true)
  })
  it('O03 renders freight loss on a delivered small order and online exclusions', () => {
    const p = props('order-delivered', { view: 'erp' })
    const order = p.owner!.onlineOrders[0]!
    order.lines[0]!.qty = 1; order.lines[0]!.unitPriceVnd = 7000
    order.grossVnd = 7000; order.recognizedRevenueVnd = 7000
    order.fees.platformVnd = 0; order.fees.sellerShippingVnd = 12000
    order.transitLots = [transitLot(order, 4000)]
    order.settlement = { dueDay: 58, amountVnd: 0, outstandingVnd: 0 }
    expect(OwnerChannelStateSchema.safeParse(p.owner).success).toBe(true)
    const html = renderToStaticMarkup(draw(p))
    expect(html).toContain('Đơn Sàn · Chợ Mạng Sen · ngày 49 lỗ trước giá vốn')
    expect(html).not.toContain('lỗ sau giá vốn') // the fees-only warning already covers it
    expect(html).not.toContain('chưa rõ giá vốn')
    expect(html).toContain('12.000đ')
    expect(html).toContain('7.000đ')
    const dms = renderToStaticMarkup(draw({ ...p, view: 'dms' }))
    for (const label of ['Hàng mát (C06)', 'Hàng đông lạnh (C14)', 'Hàng tươi (C15)', 'bảo quản lạnh hoặc tươi', 'Mua dùng ngay (nước uống tại chỗ, mì ly giữa ca)', 'độ phủ 0']) expect(dms).toContain(label)
  })
  it.each(['MARKETPLACE', 'D2C'] as const)('O03 T333 renders loss after COGS from multiple lot snapshots for %s', kind => {
    const p = props('order-delivered', { view: 'erp' })
    const order = p.owner!.onlineOrders[0]!
    order.kind = kind
    if (kind === 'D2C') {
      order.payment = 'PREPAID'
      order.fees.paymentVnd = order.fees.platformVnd; order.fees.platformVnd = 0
      p.owner!.onlineChannels.push({ companyId: order.companyId, kind, status: 'OPEN', openedWeek: 1, activationWeek: 2, closedWeek: null })
    }
    order.lines[0]!.qty = 3; order.lines[0]!.unitPriceVnd = 40_000
    order.allocations.push({ ...order.allocations[0]!, lotId: 'second-lot', qty: 2 })
    order.transitLots = [transitLot(order, 36_400, 7), { ...transitLot(order, 25_000), id: 'second-lot', qty: 2 }]
    expect(OwnerChannelStateSchema.safeParse(p.owner).success).toBe(true)
    const html = renderToStaticMarkup(draw(p))
    const channel = kind === 'MARKETPLACE' ? 'Sàn · Chợ Mạng Sen' : 'Web riêng'
    expect(html).toContain(`Đơn ${channel} · ngày 49 lỗ sau giá vốn`)
    expect(html).toContain('Phí và cước 33.600đ + giá vốn 86.407đ vượt doanh thu ghi sổ 120.000đ')
    expect(html).not.toContain('lỗ trước giá vốn')
    expect(html).not.toContain('chưa rõ giá vốn')
    expect(html).not.toContain(`Đơn ${order.id} lỗ`)
    expect(html).toContain(`<td>${order.id}</td>`)
  })
  it.each([false, true])('O03 T333 renders unknown legacy COGS and preserves fees-only warning feesExceedRevenue=%s', feesExceedRevenue => {
    const p = props('order-delivered', { view: 'erp' })
    const order = p.owner!.onlineOrders[0]!
    if (feesExceedRevenue) order.fees.sellerShippingVnd = 130_000
    expect(order.transitLots).toBeUndefined()
    const parsed = OwnerChannelStateSchema.parse(p.owner)
    expect(parsed.onlineOrders[0]).not.toHaveProperty('transitLots')
    const html = renderToStaticMarkup(draw({ ...p, owner: parsed }))
    expect(html.includes('Đơn Sàn · Chợ Mạng Sen · ngày 49 chưa rõ giá vốn')).toBe(!feesExceedRevenue)
    if (!feesExceedRevenue) expect(html).toContain('Giá vốn chưa xác định: đơn cũ không có bản chụp giá vốn lô hàng. Phí và cước 33.600đ; doanh thu ghi sổ 120.000đ')
    expect(html.includes('lỗ trước giá vốn')).toBe(feesExceedRevenue)
    expect(html).not.toContain('ngày 49 lỗ sau giá vốn')
  })
  it.each([86_399, 86_400])('O03 T333 does not warn for profitable or break-even delivered cost=%i', unitCostVnd => {
    const p = props('order-delivered', { view: 'erp' })
    const order = p.owner!.onlineOrders[0]!
    order.transitLots = [transitLot(order, unitCostVnd)]
    expect(OwnerChannelStateSchema.safeParse(p.owner).success).toBe(true)
    const html = renderToStaticMarkup(draw(p))
    expect(html).not.toContain('lỗ sau giá vốn')
    expect(html).not.toContain('lỗ trước giá vốn')
    expect(html).not.toContain('chưa rõ giá vốn')
  })
  it.each(['order-in-transit', 'order-returned', 'order-refused', 'order-cancelled'])('O03 T333 only evaluates delivered orders, not %s', state => {
    const html = renderToStaticMarkup(draw(props(state, { view: 'erp' })))
    expect(html).not.toContain('lỗ sau giá vốn')
    expect(html).not.toContain('lỗ trước giá vốn')
    expect(html).not.toContain('chưa rõ giá vốn')
  })
  it('O03 T333 compares fees plus COGS beyond the safe integer limit and shows overflowing COGS as unknown', () => {
    const p = props('order-delivered', { view: 'erp' })
    const order = p.owner!.onlineOrders[0]!
    order.transitLots = [transitLot(order, Number.MAX_SAFE_INTEGER)]
    expect(OwnerChannelStateSchema.safeParse(p.owner).success).toBe(true)
    expect(renderToStaticMarkup(draw(p))).toContain('ngày 49 lỗ sau giá vốn')
    order.lines[0]!.qty = 2; order.lines[0]!.unitPriceVnd = 60_000
    order.allocations.push({ ...order.allocations[0]!, lotId: 'second-lot' })
    order.transitLots.push({ ...transitLot(order, 1), id: 'second-lot' })
    expect(OwnerChannelStateSchema.safeParse(p.owner).success).toBe(true)
    expect(renderToStaticMarkup(draw(p))).toContain('ngày 49 chưa rõ giá vốn')
  })
  it('no-orders is explicitly empty rather than inventing a settlement', () => {
    expect(text(draw(props('no-orders', { view: 'erp' })))).toContain('Chưa có đơn online hoặc khoản đối soát.')
    expect(text(draw(props('no-orders', { view: 'dms' })))).toContain('0 đơn')
  })
})

describe('channels callbacks and validation', () => {
  it('sends each view, selection, rent, overflow, undo and navigation callback payload', () => {
    const p = props()
    const tree = draw(p)
    click(action(tree, 'channel-view')); expect(p.onViewChange).toHaveBeenCalledExactlyOnceWith('erp')
    const erp = props('erp'); click(action(draw(erp), 'channel-view')); expect(erp.onViewChange).toHaveBeenCalledExactlyOnceWith('dms')
    one(tree, n => n.type === 'input' && n.props.name === 'channel-site' && n.props.value === 'CTT-01').props.onChange()
    expect(p.onSelectSite).toHaveBeenCalledWith('CTT-01')
    click(action(tree, 'clear-site')); expect(p.onSelectSite).toHaveBeenLastCalledWith(null)
    click(one(tree, n => n.type === 'button' && n.props['aria-label'] === 'Đóng chốt mặt bằng')); expect(p.onSelectSite).toHaveBeenLastCalledWith(null)
    number(tree, 'Giá thuê cam kết mỗi tuần').props.onChange(6_500_000); expect(p.onRentChange).toHaveBeenCalledExactlyOnceWith(6_500_000)
    select(tree, 'Sản phẩm chia hàng').props.onChange({ target: { value: 'preview-noodle-cup' } }); expect(p.onSelectSku).toHaveBeenCalledExactlyOnceWith('preview-noodle-cup')
    select(tree, 'Kênh đặt giá online').props.onChange({ target: { value: 'D2C' } }); expect(p.onPriceKindChange).toHaveBeenCalledExactlyOnceWith('D2C')
    select(tree, 'Hàng dư ở một kênh').props.onChange({ target: { value: 'KEEP_IN_WAREHOUSE' } }); expect(p.onOverflowChange).toHaveBeenCalledExactlyOnceWith('KEEP_IN_WAREHOUSE')
    click(action(tree, 'undo-mix-initial')); expect(p.onUndoDraft).toHaveBeenCalledExactlyOnceWith('mix-initial')
  })
  it('Escape dismisses non-modal site detail, restores picker focus and leaves the draft alone', () => {
    const p = props()
    const stopPropagation = vi.fn(); const focus = vi.fn()
    const tree = draw(p)
    one(tree, n => n.props.className === 'tc-channel-screen tc-stack').props.onKeyDown({ key: 'Escape', stopPropagation, currentTarget: { querySelector: () => ({ focus }) } })
    expect(p.onSelectSite).toHaveBeenCalledExactlyOnceWith(null)
    expect(p.onUndoDraft).not.toHaveBeenCalled()
    expect(stopPropagation).toHaveBeenCalledOnce(); expect(focus).toHaveBeenCalledOnce()
  })
  it('open site command commits the chosen rent, not the list rent; close site callback is typed', () => {
    const p = props('ready', { rentVnd: 6_500_000 })
    const tree = draw(p)
    click(action(tree, 'open-site'))
    click(action(tree, 'close-site-KCN-01'))
    expect(p.onCommand).toHaveBeenNthCalledWith(1, { type: 'OPEN_RETAIL_SITE', siteId: 'KCN-03', maxWeeklyRentVnd: 6_500_000 })
    expect(p.onCommand).toHaveBeenNthCalledWith(2, { type: 'CLOSE_RETAIL_SITE', siteId: 'KCN-01' })
    expect(text(tree)).toContain('6,5 tr')
    for (const [command] of vi.mocked(p.onCommand).mock.calls) expect(ChannelCommandSchemas.some(schema => schema.safeParse(command).success)).toBe(true)
  })
  it('fails closed for site rent/cash/region/contract/staff/handling and missing availability data', () => {
    for (const rentVnd of [6_399_999, 6_400_000.5, 1_000_000_000_001, Number.NaN]) locked(draw(props('ready', { rentVnd })), 'open-site', 'Giá thuê cam kết')
    locked(draw(props('ready', { cashVnd: 0 })), 'open-site', 'Không đủ vốn')
    for (const [siteId, reason] of [['DTM-05', 'Công ty khác đã ký'], ['VD-02', 'Mở khu Ven Đô'], ['KDC-01', 'Công ty đã ký']]) locked(draw(props('ready', { selectedSiteId: siteId })), 'open-site', reason!)
    for (const field of ['staffReason', 'handlingReason'] as const) {
      const p = props(); p.siteViews = p.siteViews.map(view => view.siteId === 'KCN-03' ? { ...view, [field]: 'Thiếu điều kiện an toàn' } : view)
      locked(draw(p), 'open-site', 'Thiếu điều kiện an toàn')
    }
    locked(draw(props('ready', { siteViews: [] })), 'open-site', 'Chưa có dữ liệu điều kiện')
    locked(draw(props('ready', { week: 52 })), 'open-site', 'Không còn tuần khai trương')
  })
  it.each([[70, 'GT trước', 5600, 2400], [50, 'Cân bằng', 4000, 4000], [30, 'Chuỗi trước', 2400, 5600]])('emits %i/%i preset for the selected SKU', (_, label, gtBps, ownedStoreBps) => {
    const p = props()
    click(one(draw(p), n => n.type === 'button' && text(n).startsWith(String(label))))
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'SET_CHANNEL_MIX', skuId: caseId, gtBps, ownedStoreBps, marketplaceBps: 2000, d2cBps: 0 })
  })
  it('online reservation keeps the MARKETPLACE/D2C split and all integer allocations sum to 10000', () => {
    const p = props('d2c-open')
    const mix = p.owner!.channelMix.find(row => row.skuId === caseId)!
    mix.marketplaceBps = 1000; mix.d2cBps = 1000
    number(draw(p), 'Phần hàng dành cho online').props.onChange(25)
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'SET_CHANNEL_MIX', skuId: caseId, gtBps: 3750, ownedStoreBps: 3750, marketplaceBps: 1250, d2cBps: 1250 })
    number(draw(p), 'Phần hàng dành cho online').props.onChange(101)
    expect(p.onCommand).toHaveBeenCalledTimes(1)
  })
  it('zero online reserve starts with marketplace, zero remaining can recover to balanced', () => {
    const p = props()
    let mix = p.owner!.channelMix.find(row => row.skuId === caseId)!
    mix.gtBps = 5000; mix.ownedStoreBps = 5000; mix.marketplaceBps = 0
    number(draw(p), 'Phần hàng dành cho online').props.onChange(20)
    expect(p.onCommand).toHaveBeenLastCalledWith({ type: 'SET_CHANNEL_MIX', skuId: caseId, gtBps: 4000, ownedStoreBps: 4000, marketplaceBps: 2000, d2cBps: 0 })
    mix.gtBps = 0; mix.ownedStoreBps = 0; mix.marketplaceBps = 10000
    number(draw(p), 'Phần hàng dành cho online').props.onChange(95)
    expect(p.onCommand).toHaveBeenLastCalledWith({ type: 'SET_CHANNEL_MIX', skuId: caseId, gtBps: 250, ownedStoreBps: 250, marketplaceBps: 9500, d2cBps: 0 })
  })
  it('online commands cover opening/closing both kinds and insufficient D2C setup cash', () => {
    const p = props('d2c-ready')
    click(action(draw(p), 'online-D2C')); click(action(draw(p), 'online-MARKETPLACE'))
    expect(p.onCommand).toHaveBeenNthCalledWith(1, { type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
    expect(p.onCommand).toHaveBeenNthCalledWith(2, { type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' })
    locked(draw(props('d2c-ready', { cashVnd: 0 })), 'online-D2C', 'Không đủ vốn')
    locked(draw(props('d2c-ready', { week: 52 })), 'online-D2C', 'Không còn tuần khai trương')
  })
  it('product eligibility cannot be enabled; eligible products toggle and prices carry SKU and channel', () => {
    const p = props()
    const tree = draw(p)
    locked(tree, 'product-preview-noodle-cup', 'Dùng ngay: độ phủ online 0')
    locked(tree, 'product-preview-noodle-six', 'Chỉ quy cách lớn nhất')
    click(action(tree, `product-${caseId}`)); expect(p.onProductOnlineChange).toHaveBeenCalledExactlyOnceWith(caseId, false)
    number(tree, 'Giá online Thùng mì 30 gói').props.onChange(120_000)
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'SET_ONLINE_PRICE', skuId: caseId, kind: 'MARKETPLACE', priceVnd: 120_000 })
    p.priceKind = 'D2C'
    number(draw(p), 'Giá online Thùng mì 30 gói').props.onChange(126_000)
    expect(p.onCommand).toHaveBeenLastCalledWith({ type: 'SET_ONLINE_PRICE', skuId: caseId, kind: 'D2C', priceVnd: 126_000 })
    number(tree, 'Giá online Thùng mì 30 gói').props.onChange(1.5)
    expect(p.onCommand).toHaveBeenCalledTimes(2)
    p.products.find(row => row.skuId === caseId)!.onlineEnabled = false
    click(action(draw(p), `product-${caseId}`)); expect(p.onProductOnlineChange).toHaveBeenLastCalledWith(caseId, true)
  })
  it('phase lock disables economics and undo with visible reasons', () => {
    const p = props('locked'); const tree = draw(p)
    for (const id of ['open-site', 'online-MARKETPLACE', 'online-D2C', `product-${caseId}`, 'close-site-KDC-01', 'undo-mix-initial']) locked(tree, id, p.lockedReason!)
    expect(select(tree, 'Hàng dư ở một kênh').props.disabled).toBe(true)
    expect(select(tree, 'Sản phẩm chia hàng').props.disabled).toBe(true)
    expect(number(tree, 'Phần hàng dành cho online').props.reason).toBe(p.lockedReason)
  })
  it('allocates online stock to D2C explicitly, without changing the online reserve', () => {
    const p = props('d2c-open')
    number(draw(p), 'Phần hàng online dành cho web riêng').props.onChange(10)
    expect(p.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'SET_CHANNEL_MIX', skuId: caseId, gtBps: 4000, ownedStoreBps: 4000, marketplaceBps: 1000, d2cBps: 1000 })
    expect(number(draw(props()), 'Phần hàng online dành cho web riêng').props.reason).toBe('Web riêng chưa khai trương')
  })
  it('does not allocate new online stock to an ineligible SKU or unopened channel', () => {
    const p = props('ready', { selectedSkuId: 'preview-noodle-cup' })
    expect(number(draw(p), 'Phần hàng dành cho online').props.reason).toContain('không đủ điều kiện')
    const closed = props('marketplace-manual')
    expect(number(draw(closed), 'Phần hàng dành cho online').props.reason).toContain('Mở một kênh online')
    const d2c = props('d2c-open')
    d2c.owner!.onlineChannels = d2c.owner!.onlineChannels.filter(row => row.kind === 'D2C')
    const mix = d2c.owner!.channelMix.find(row => row.skuId === caseId)!
    mix.gtBps = 5000; mix.ownedStoreBps = 5000; mix.marketplaceBps = 0
    number(draw(d2c), 'Phần hàng dành cho online').props.onChange(20)
    expect(d2c.onCommand).toHaveBeenCalledExactlyOnceWith({ type: 'SET_CHANNEL_MIX', skuId: caseId, gtBps: 4000, ownedStoreBps: 4000, marketplaceBps: 0, d2cBps: 2000 })
  })
  it('supports radio-group keyboard navigation and exposes switch states', () => {
    const tree = draw(props())
    const group = one(tree, node => node.props.role === 'radiogroup' && node.props['aria-label'] === 'Chia GT và chuỗi riêng')
    const buttons = [0, 1, 2].map(() => ({ focus: vi.fn(), click: vi.fn() }))
    for (const [key, next] of [['ArrowRight', 2], ['ArrowLeft', 0], ['Home', 0], ['End', 2]] as const) {
      const preventDefault = vi.fn()
      group.props.onKeyDown({ key, target: buttons[1], currentTarget: { querySelectorAll: () => buttons }, preventDefault })
      expect(preventDefault).toHaveBeenCalledOnce()
      expect(buttons[next]!.focus).toHaveBeenCalled()
      expect(buttons[next]!.click).toHaveBeenCalled()
    }
    expect(action(tree, `product-${caseId}`).props.role).toBe('switch')
    expect(action(tree, `product-${caseId}`).props['aria-checked']).toBe(true)
    expect(action(tree, 'product-preview-noodle-cup').props['aria-checked']).toBe(false)
  })
  it('returned orders do not misreport cancelled settlement balances as collected cash', () => {
    const tree = draw(props('order-returned'))
    const orders = panel(tree, 'Đơn online và đối soát')
    expect(text(orders)).not.toContain('86.400đ')
  })
  it('negative incremental D2C margin never promises a break-even volume', () => {
    const p = props(); p.example = { ...p.example!, marketingVnd: 120_000 }
    expect(text(panel(draw(p), 'Một đơn online, ví dụ minh họa'))).not.toContain('625 đơn/tuần')
  })
  it('NumberControl rejects fractions, overflow and bounds, and buttons move by exact integer increments', () => {
    const onChange = vi.fn()
    const tree = NumberControl({ label: 'test', value: 6_400_000, min: 6_400_000, max: 6_600_000, step: 100_000, unit: 'đ', onChange })
    one(tree, n => n.type === 'button' && n.props['aria-label'] === 'Tăng test').props.onClick()
    expect(onChange).toHaveBeenCalledExactlyOnceWith(6_500_000)
    const input = one(tree, n => n.type === 'input')
    for (const value of ['', '-1', '6400000.5', '6600001', '9007199254740992']) input.props.onChange({ target: { value } })
    expect(onChange).toHaveBeenCalledTimes(1)
    const lockedControl = NumberControl({ label: 'locked', value: 20, max: 100, unit: '%', reason: 'Lệnh đã khóa', onChange })
    one(lockedControl, n => n.type === 'input').props.onChange({ target: { value: '25' } })
    expect(onChange).toHaveBeenCalledTimes(1)
  })
  it('money arithmetic and Vietnamese percentages stay safe and localized', () => {
    expect(sumVnd([188_000_000, -64_000_000])).toBe(124_000_000)
    expect(sumVnd([Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER])).toBe(0)
    expect(() => sumVnd([Number.MAX_SAFE_INTEGER, 1])).toThrow(RangeError)
    expect(() => sumVnd([Number.MIN_SAFE_INTEGER, -1])).toThrow(RangeError)
    expect(() => sumVnd([0.5])).toThrow(RangeError)
    expect(pct(1250)).toBe('12,5%')
  })
  it('scopes S4 styling, container breakpoints, stacked tables, reduced motion and 44px targets', () => {
    const css = readFileSync(new URL('../src/screens/channels/styles.css', import.meta.url), 'utf8')
    for (const value of ['@container tc (max-width: 767px)', '@container tc (max-width: 1023px)', 'min-height: 44px', 'min-width: 44px', ':focus-visible', '.tc-table--stack td::before', 'prefers-reduced-motion', 'forced-colors', 'repeating-linear-gradient', 'radial-gradient']) expect(css).toContain(value)
  })
})
