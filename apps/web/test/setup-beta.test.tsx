import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fixtureContentMini } from '@tc/contracts'
import { anPhuBeta } from '../../../packages/content/src/an-phu-beta.ts'
import { publicContent } from '../../../packages/content/src/public.ts'
import { SEAT_UNAVAILABLE_REASON } from '@tc/contracts'
import { setupBetaFacts, setupSeatPar } from '../src/screens/setup-beta/selectors.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'
import SetupBeta, { type SetupBetaProps } from '../src/screens/setup-beta/index.tsx'

vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks, useId: () => 'setup-test' }))
type ElementProps = Record<string, any>
function elements(node: ReactNode, match: (node: ReactElement<ElementProps>) => boolean): ReactElement<ElementProps>[] {
  if (!isValidElement<ElementProps>(node)) return []
  return [...(match(node) ? [node] : []), ...Children.toArray(node.props.children).flatMap(child => elements(child, match))]
}
function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!isValidElement<ElementProps>(node) || node.type === 'kbd') return ''
  return Children.toArray(node.props.children).map(text).join('')
}
function button(tree: ReactNode, label: string) {
  const result = elements(tree, node => node.type === 'button' && text(node) === label)
  expect(result).toHaveLength(1)
  return result[0]!
}
const radios = (tree: ReactNode) => elements(tree, node => node.type === 'input' && node.props.type === 'radio')
const radio = (tree: ReactNode, id: string) => radios(tree).find(node => node.props.value === id)!
const mapRegions = (tree: ReactNode) => elements(tree, node => node.type === 'g' && node.props.role === 'button')
const html = (tree: ReactNode) => renderToStaticMarkup(tree)
const draw = (p: SetupBetaProps) => renderHooks(() => SetupBeta(p))
const search = (tree: ReactNode, value: string) => elements(tree, node => node.type === 'input' && node.props.type === 'search')[0]!.props.onChange({ target: { value } })

// Screen 14's illustrative values, not engine balance data.
function props(): SetupBetaProps {
  const industryRows = [
    ['C01', 'Nước uống đóng chai', 'drink', 'ambient'], ['C02', 'Nước giải khát pha sẵn', 'drink', 'ambient'],
    ['C03', 'Cà phê pha tại nhà', 'drink', 'ambient'], ['C04', 'Trà khô và trà túi lọc', 'drink', 'ambient'],
    ['C05', 'Sữa tiệt trùng, đồ uống dinh dưỡng', 'drink', 'ambient'], ['C06', 'Sữa chua, sữa lên men', 'food', 'chilled'],
    ['C07', 'Mì, phở, bún ăn liền', 'food', 'ambient'], ['C08', 'Gạo đóng gói', 'food', 'ambient'],
    ['C09', 'Nước chấm và gia vị', 'food', 'ambient'], ['C10', 'Dầu ăn', 'food', 'ambient'],
    ['C11', 'Thực phẩm đóng hộp', 'food', 'ambient'], ['C12', 'Bánh quy, bánh kẹo, quà biếu', 'snack', 'ambient'],
    ['C13', 'Đồ ăn vặt đóng gói', 'snack', 'ambient'], ['C14', 'Thực phẩm đông lạnh', 'cold', 'frozen'],
    ['C15', 'Rau củ quả tươi đóng gói', 'cold', 'fresh'], ['C16', 'Giặt xả quần áo', 'home', 'ambient'],
    ['C17', 'Rửa chén, vệ sinh nhà cửa', 'home', 'ambient'], ['C18', 'Chăm sóc tóc và cơ thể', 'home', 'ambient'],
    ['C19', 'Tã và khăn ướt trẻ nhỏ', 'home', 'ambient'], ['C20', 'Giấy tiêu dùng gia đình', 'home', 'ambient'],
  ] as const
  const regionRows = [
    ['residential', 'Khu Dân Cư', 21600, 48, 5000000, 'Kho DC-1'], ['industrial', 'Khu Công Nghiệp', 18400, 34, 4200000, 'Kho KCN-1'],
    ['central_market', 'Chợ Trung Tâm', 15200, 62, 6000000, 'Kho CTT-1'], ['new_urban', 'Đô Thị Mới', 24800, 39, 5500000, 'Kho ĐTM-1'],
    ['suburban', 'Ven Đô', 12300, 41, 2500000, 'Kho VĐ-1'],
  ] as const
  return {
    content: {
      ...fixtureContentMini, startingCashVnd: 500000000, startingOutletCount: 12, startingWarehouseCapacityUnits: 12000,
      regions: regionRows.map(([id, name, households, outletCount, weeklyRentVnd, warehouseName]) => ({
        id, name, households, outletCount, weeklyRentVnd, open: true,
        publicProfile: { purchasingPower: 'MID', warehouseName, deliveryNote: 'Xe tải 2,5 tấn · kẹt giờ ca', customerGroups: [{ name: 'Công nhân theo ca', shareBps: 6200 }, { name: 'Hộ thuê trọ', shareBps: 2800 }, { name: 'Tiểu thương', shareBps: 1000 }], traits: { shiftBuying: 85, priceSensitivity: 55, outletDensity: 80, localSupply: 30 } },
      })),
      categories: industryRows.map(([id, name, , storage]) => ({ id, name, storage, standardUnit: 'gói', publicProfile: { buyingPattern: 'Mua lặp lại', regionFit: { industrial: id === 'C07' ? 'HIGH' : id === 'C04' ? 'LOW' : 'MID', residential: 'MID' } } })),
      clusters: [
        { id: 'factory', regionId: 'industrial', name: 'Nhà Máy', position: { x: 625, y: 158 } },
        { id: 'dorm', regionId: 'industrial', name: 'Ký Túc Xá', position: { x: 735, y: 132 } },
        { id: 'night', regionId: 'industrial', name: 'Chợ Ca Đêm', position: { x: 840, y: 160 } },
        { id: 'morning', regionId: 'residential', name: 'Chợ Sáng', position: { x: 120, y: 255 } },
      ],
      map: { ...fixtureContentMini.map, width: 1000, height: 700 },
      outlets: [['factory', 4], ['dorm', 3], ['night', 3], ['morning', 5]].flatMap(([clusterId, count]) => Array.from({ length: Number(count) }, (_, index) => ({ id: `${clusterId}-${index}`, clusterId: String(clusterId), position: { x: 625, y: 158 }, shelfCapacityPacks: 100, storage: 'ambient' as const, creditLimitVnd: 0, receivableDays: 7 }))),
    },
    industryDetails: Object.fromEntries(industryRows.map(([id, , group, storage]) => [id, { group, storage, ...(id === 'C07' ? { description: 'Gói để trữ, ly cho bữa nhanh, hợp cụm công nhân', risk: 'hết kệ giờ ca' } : {}) }])),
    regionDetails: { industrial: { weeklyPurchasingPowerVnd: 1800000000, storage: [{ label: 'Tủ lạnh', value: 'Ít', percent: 25, tone: 'warn' }, { label: 'Tủ đông', value: 'Chưa có', percent: 0, tone: 'warn' }], traitValueLabels: { shiftBuying: 'Cao', priceSensitivity: 'Vừa', outletDensity: 'Cao', localSupply: 'Thấp' }, marketNote: 'Khách mua theo ca nên hợp mì ly và nước đóng chai. Giờ đổi ca dễ làm hết hàng trên kệ.' } },
    industryLocks: { industrial: { C14: SEAT_UNAVAILABLE_REASON }, suburban: { C06: SEAT_UNAVAILABLE_REASON, C14: SEAT_UNAVAILABLE_REASON } },
    selectedRegionId: 'industrial', selectedIndustryId: 'C07', onSelectRegion: vi.fn(), onSelectIndustry: vi.fn(), onConfirm: vi.fn(), onRetry: vi.fn(),
  }
}

afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name}`); resetHooks(); vi.unstubAllGlobals() })

describe('Beta setup mockup sections', () => {
  it('renders the selection summary, map, three fact panels and picker footer without duplicating the shell', () => {
    const p = props()
    const tree = draw(p)
    const markup = html(tree)
    for (const text of ['52 tuần · 4 quý', '18.400 hộ', '1,8 tỷ/tuần', '4,2 tr/tuần', 'Kho KCN-1', '12.000 đơn vị', 'bạn bắt đầu với 12', 'Nhóm khách', 'Hạ tầng bảo quản tại tạp hóa', 'Quyết định ngành lạnh', 'Đặc điểm thị trường', 'Thẻ khu', 'Khách mua theo ca', 'Số liệu minh họa', '20/20 ngành', 'Ngành bị khóa luôn ghi lý do', 'Rủi ro: hết kệ giờ ca']) expect(markup).toContain(text)
    expect(elements(tree, n => n.type === 'header' && n.props.className === 'tc-hud')).toHaveLength(0)
    expect(elements(tree, n => n.type === 'main')).toHaveLength(0)
    expect(mapRegions(tree)).toHaveLength(5)
    expect(radios(tree)).toHaveLength(20)
    expect(radio(tree, 'C07').props.checked).toBe(true)
    expect(button(tree, 'Sẵn sàng').props.disabled).toBe(false)
    expect(markup).toContain('aria-label="Công nhân theo ca: 62% (62%)"')
    expect(markup).toContain('style="width:62%"')
    expect(markup).toContain('aria-label="Tủ đông: Chưa có (0%)"')
    expect(markup).toContain('style="width:0%"')
    expect(markup).toContain('aria-label="Mua theo ca: Cao (85%)"')
    expect(markup).toContain('style="width:85%"')
    expect(markup).toContain('Cụm tạp hóa (số tạp hóa)')
    expect(elements(tree, n => n.props.className === 'tc-kho')).toHaveLength(5)
  })

  it('shows only selected-region cluster pins and updates facts and fit badges on controlled rerender', () => {
    const p = props()
    let tree = draw(p)
    expect(html(tree)).toContain('Cụm Nhà Máy, 4 tạp hóa')
    expect(html(tree)).toContain('translate(625 158)')
    expect(html(tree)).not.toContain('Cụm Chợ Sáng')
    expect(html(elements(tree, n => n.type === 'label' && html(n).includes('Mì, phở'))[0])).toContain('Hợp khu này')
    p.selectedRegionId = 'residential'
    tree = draw(p)
    expect(html(tree)).toContain('Cụm Chợ Sáng, 5 tạp hóa')
    expect(html(tree)).not.toContain('Cụm Nhà Máy')
    expect(html(tree)).toContain('Kho DC-1')
    expect(html(elements(tree, n => n.type === 'label' && html(n).includes('Mì, phở'))[0])).toContain('>Vừa</span>')
    expect(p.onSelectRegion).not.toHaveBeenCalled()
  })

  it('uses outlet centroids when cluster positions are absent and handles missing public facts', () => {
    const p = props()
    p.content.clusters = [{ id: 'factory', regionId: 'industrial', name: 'Nhà Máy' }]
    p.content.regions = p.content.regions.map(r => ({ ...r, publicProfile: undefined }))
    p.regionDetails = {}
    p.industryDetails = {}
    p.content.categories = p.content.categories.map(c => ({ ...c, publicProfile: undefined }))
    const markup = html(draw(p))
    expect(markup).toContain('translate(625 158)')
    expect(markup).toContain('Chưa có dữ liệu')
    expect(markup).not.toContain('undefined')
    expect(markup).not.toContain('NaN')
    p.content.outlets = []
    expect(html(draw(p))).not.toContain('Cụm Nhà Máy')
    delete p.content.clusters
    delete p.content.outlets
    expect(html(draw(p))).toContain('Chưa có dữ liệu')
  })

  it('never renders real vendor names in the fixture states', () => {
    const p = props()
    for (const status of ['ready', 'loading', 'error'] as const) {
      expect(html(draw({ ...p, status }))).not.toMatch(/Viettel|VNPT|MISA|FPT|SAP|Oracle|Shopee|Lazada/i)
    }
  })
})

describe('Beta setup scoring v2 seat par', () => {
  const explanation = 'Hạng cuối trận so lợi nhuận của bạn với điểm chuẩn của đúng ghế này, không so tuyệt đối giữa các ngành'
  const scoringV2: NonNullable<SetupBetaProps['content']['scoringV2']> = {
    costOfCapitalBps: 1000,
    seatPar: [
      { regionId: 'residential', categoryId: 'C07', occupancy: 2, profitVnd: 700_000_000 },
      { regionId: 'industrial', categoryId: 'C01', occupancy: 1, profitVnd: 400_000_000 },
      { regionId: 'industrial', categoryId: 'C07', occupancy: 3, profitVnd: 600_000_000 },
      { regionId: 'residential', categoryId: 'C07', occupancy: 3, profitVnd: 500_000_000 },
      { regionId: 'industrial', categoryId: 'C07', occupancy: 1, profitVnd: 1_800_000_000 },
      { regionId: 'residential', categoryId: 'C07', occupancy: 1, profitVnd: 1_200_000_000 },
      { regionId: 'industrial', categoryId: 'C07', occupancy: 2, profitVnd: 900_000_000 },
    ],
  }
  const parBlock = (tree: ReactNode, categoryId = 'C07') => elements(tree, node => node.props.id === `setup-test-${categoryId}-par`)[0]!
  const parValues = (tree: ReactNode, categoryId = 'C07') => elements(parBlock(tree, categoryId), node => node.props.className === 'tcb-seat-par__row').map(text)

  it('keeps v1 cards unchanged with no par or explanation', () => {
    const p = props()
    delete p.content.scoringV2
    const tree = draw(p)
    expect(html(tree)).not.toContain('Điểm chuẩn ghế')
    expect(html(tree)).not.toContain(explanation)
    expect(radio(tree, 'C07').props['aria-describedby']).toBe('setup-test-C07-meta')
  })

  it('matches region, category and occupancy rather than content order and exposes the exact explanation', () => {
    const p = props()
    p.content.scoringV2 = scoringV2
    let tree = draw(p)
    expect(setupSeatPar(p.content, 'industrial', 'C07')).toEqual([
      { occupancy: 1, profitVnd: 1_800_000_000 }, { occupancy: 2, profitVnd: 900_000_000 }, { occupancy: 3, profitVnd: 600_000_000 },
    ])
    expect(parValues(tree)).toEqual(['1 công ty 1,8 tỷ', '2 công ty 900 tr', '3 công ty 600 tr'])
    expect(parValues(tree, 'C01')).toEqual(['1 công ty 400 tr', '2 công ty Chưa có dữ liệu', '3 công ty Chưa có dữ liệu'])
    expect(text(parBlock(tree))).toContain('Điểm chuẩn ghế')
    expect(text(parBlock(tree))).toContain(explanation)
    expect(radio(tree, 'C07').props['aria-labelledby']).toBe('setup-test-C07-name')
    expect(radio(tree, 'C07').props['aria-describedby'].split(' ')).toContain('setup-test-C07-par')
    p.selectedRegionId = 'residential'
    tree = draw(p)
    expect(parValues(tree)).toEqual(['1 công ty 1,2 tỷ', '2 công ty 700 tr', '3 công ty 500 tr'])
    expect(text(parBlock(tree))).not.toContain('900 tr')
    expect(p.onSelectIndustry).not.toHaveBeenCalled()
  })

  it.each([
    { values: [100, -1, -2], threshold: 2 },
    { values: [100, 0, -2], threshold: 2 },
    { values: [100, 1, 0], threshold: 3 },
    { values: [100, 1, 2], threshold: undefined },
    { values: [0, -1, -2], threshold: undefined },
    { values: [100, undefined, -2], threshold: undefined },
    { values: [100, -1, undefined], threshold: undefined },
  ])('shows only supported crowding warnings for $values', ({ values, threshold }) => {
    const p = props()
    p.content.scoringV2 = { ...scoringV2, seatPar: values.flatMap((profitVnd, index) => profitVnd === undefined ? [] : [{ regionId: 'industrial', categoryId: 'C07', occupancy: (index + 1) as 1 | 2 | 3, profitVnd }]) }
    const tree = draw(p)
    const warningId = 'setup-test-C07-crowding'
    const warning = elements(tree, node => node.props.id === warningId)
    const describedBy = radio(tree, 'C07').props['aria-describedby'].split(' ')
    if (threshold) {
      expect(warning).toHaveLength(1)
      expect(text(warning[0])).toBe(`Ghế dễ chật: khi có từ ${threshold} công ty cùng khu và ngành, mức lãi tham chiếu cả năm là âm. Một mình vẫn có lãi; đây không phải cam kết lợi nhuận.`)
      expect(describedBy).toContain(warningId)
    } else {
      expect(warning).toHaveLength(0)
      expect(describedBy).not.toContain(warningId)
    }
  })

  it('does not invent a seat before selecting a region or show par during loading and errors', () => {
    const p = props()
    p.content.scoringV2 = scoringV2
    expect(setupSeatPar({}, 'industrial', 'C07')).toBeUndefined()
    expect(setupSeatPar(p.content, null, 'C07')).toBeUndefined()
    for (const override of [{ selectedRegionId: null }, { selectedRegionId: 'unknown' }, { status: 'loading' as const }, { status: 'error' as const }]) {
      expect(html(draw({ ...p, ...override }))).not.toContain('Điểm chuẩn ghế')
    }
  })

  it('preserves disabled seats, reasons and blocked actions even with par present', () => {
    const p = props()
    p.selectedIndustryId = 'C14'
    p.content.scoringV2 = { ...scoringV2, seatPar: [
      ...scoringV2.seatPar,
      ...([1, 2, 3] as const).map(occupancy => ({ regionId: 'industrial', categoryId: 'C14', occupancy, profitVnd: 300_000_000 })),
    ] }
    let tree = draw(p)
    expect(parValues(tree, 'C14')).toEqual(['1 công ty 300 tr', '2 công ty 300 tr', '3 công ty 300 tr'])
    const frozen = radio(tree, 'C14')
    expect(frozen.props.disabled).toBe(true)
    expect(frozen.props['aria-disabled']).toBe(true)
    expect(frozen.props.checked).toBe(false)
    expect(frozen.props['aria-describedby'].split(' ')).toEqual(['setup-test-C14-meta', 'setup-test-C14-par', 'setup-test-C14-reason'])
    expect(html(tree)).toContain(SEAT_UNAVAILABLE_REASON)
    expect(button(tree, 'Sẵn sàng').props.disabled).toBe(true)
    frozen.props.onChange()
    button(tree, 'Sẵn sàng').props.onClick()
    expect(p.onSelectIndustry).not.toHaveBeenCalled()
    expect(p.onConfirm).not.toHaveBeenCalled()
    p.content.scoringV2 = scoringV2
    tree = draw(p)
    expect(parValues(tree, 'C14')).toEqual(['1 công ty Chưa có dữ liệu', '2 công ty Chưa có dữ liệu', '3 công ty Chưa có dữ liệu'])
    expect(radio(tree, 'C14').props.disabled).toBe(true)
    expect(html(tree)).not.toMatch(/undefined|NaN/)
  })
})

describe('Beta setup states and locks', () => {
  it('renders loading skeletons without selectable controls while preserving the selection', () => {
    const tree = draw({ ...props(), status: 'loading' })
    expect(html(tree)).toContain('Đang tải dữ liệu khu và ngành')
    expect(html(tree)).toContain('aria-busy="true"')
    expect(elements(tree, n => String(n.props.className).startsWith('tc-skeleton'))).toHaveLength(4)
    expect(radios(tree)).toHaveLength(0)
    expect(html(tree)).toContain('C07 · Mì, phở, bún ăn liền')
    expect(button(tree, 'Sẵn sàng').props.disabled).toBe(true)
  })

  it('renders default and custom errors, keeps the selection, and emits retry', () => {
    const p = { ...props(), status: 'error' as const }
    let tree = draw(p)
    expect(html(tree)).toContain('Lựa chọn khu của bạn vẫn được giữ')
    expect(html(tree)).toContain('C07 · Mì, phở, bún ăn liền')
    expect(radios(tree)).toHaveLength(0)
    button(tree, 'Thử lại').props.onClick()
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith()
    tree = draw({ ...p, error: 'Lỗi tải thử nghiệm' })
    expect(html(tree)).toContain('Lỗi tải thử nghiệm')
    tree = draw({ ...p, onRetry: undefined })
    expect(button(tree, 'Thử lại').props.disabled).toBe(true)
    expect(button(tree, 'Thử lại').props['aria-describedby']).toBe('setup-test-retry')
    expect(html(tree)).toContain('Chưa thể thử lại')
  })

  it('disables confirmation and selection while submitting, then shows the submitted/waiting state', () => {
    const p = { ...props(), pending: true }
    let tree = draw(p)
    expect(button(tree, 'Đang gửi…').props.disabled).toBe(true)
    expect(button(tree, 'Đang gửi…').props['aria-busy']).toBe(true)
    expect(radios(tree).every(node => node.props.disabled)).toBe(true)
    expect(button(tree, 'Đô Thị Mới').props.disabled).toBe(true)
    mapRegions(tree)[0]!.props.onClick()
    radio(tree, 'C01').props.onChange()
    button(tree, 'Đang gửi…').props.onClick()
    expect(p.onSelectRegion).not.toHaveBeenCalled()
    expect(p.onSelectIndustry).not.toHaveBeenCalled()
    expect(p.onConfirm).not.toHaveBeenCalled()
    tree = draw({ ...p, pending: false, submitted: true })
    expect(button(tree, 'Đổi lựa chọn').props['aria-pressed']).toBe(true)
    expect(html(tree)).toContain('chờ người chơi khác')
  })

  it('renders empty content and no-selection states with visible confirmation reasons', () => {
    const p = props()
    p.selectedRegionId = null
    p.selectedIndustryId = null
    let tree = draw(p)
    expect(html(tree)).toContain('Chọn khu để xem chi tiết')
    expect(html(tree)).toContain('Hãy chọn khu')
    expect(button(tree, 'Sẵn sàng').props.disabled).toBe(true)
    p.selectedRegionId = 'industrial'
    expect(html(draw(p))).toContain('Hãy chọn ngành')
    p.content.regions = []
    p.content.categories = []
    tree = draw(p)
    expect(html(tree)).toContain('Chưa có khu vực')
    expect(html(tree)).toContain('Không có ngành phù hợp')
    expect(html(tree)).toContain('Danh sách ngành chưa sẵn sàng')
    button(tree, 'Xóa bộ lọc').props.onClick()
    expect(radios(draw(p))).toHaveLength(0)
  })

  it('renders locked regions as non-interactive images with visible, associated reasons', () => {
    const p = props()
    p.regionLocks = { residential: 'Khu tạm đóng' }
    p.content.regions[4]!.open = false
    let tree = draw(p)
    const locked = elements(tree, n => n.type === 'g' && n.props.role === 'img' && String(n.props.className).includes('region--locked'))
    expect(locked).toHaveLength(2)
    expect(locked.every(n => n.props.tabIndex === undefined && n.props.onClick === undefined)).toBe(true)
    expect(html(tree)).toContain('Khu Dân Cư: Khu tạm đóng')
    expect(html(tree)).toContain('Ven Đô: Khu chưa mở')
    expect(button(tree, 'Khu Dân Cư').props.disabled).toBe(true)
    expect(button(tree, 'Khu Dân Cư').props['aria-describedby']).toBe('setup-test-residential-lock')
    button(tree, 'Khu Dân Cư').props.onClick()
    expect(p.onSelectRegion).not.toHaveBeenCalled()
    p.selectedRegionId = 'residential'
    tree = draw(p)
    expect(button(tree, 'Sẵn sàng').props.disabled).toBe(true)
    button(tree, 'Sẵn sàng').props.onClick()
    expect(p.onConfirm).not.toHaveBeenCalled()
  })

  it('shows a storage lock, blocks its callback and suppresses an invalid selected industry', () => {
    const p = props()
    p.selectedIndustryId = 'C14'
    const tree = draw(p)
    const frozen = radio(tree, 'C14')
    expect(frozen.props.disabled).toBe(true)
    expect(frozen.props.checked).toBe(false)
    expect(frozen.props['aria-describedby']).toContain('setup-test-C14-reason')
    expect(html(tree)).toContain(SEAT_UNAVAILABLE_REASON)
    expect(html(tree)).toContain('Chưa chọn ngành')
    frozen.props.onChange()
    button(tree, 'Sẵn sàng').props.onClick()
    expect(p.onSelectIndustry).not.toHaveBeenCalled()
    expect(p.onConfirm).not.toHaveBeenCalled()
  })

  it('locks exactly the three unavailable Beta seats and keeps the other 97 selectable and keyboard-submittable', () => {
    const content = publicContent(anPhuBeta)
    const p = { ...props(), content, ...setupBetaFacts(content) }
    const lockedSeats = ['industrial/C14', 'suburban/C06', 'suburban/C14']
    const observedLocks: string[] = []
    let availableSeats = 0
    for (const region of content.regions) {
      for (const category of content.categories) {
        vi.mocked(p.onSelectIndustry).mockClear()
        vi.mocked(p.onConfirm).mockClear()
        p.selectedRegionId = region.id
        p.selectedIndustryId = category.id
        const tree = draw(p)
        const input = radio(tree, category.id)
        const locked = lockedSeats.includes(`${region.id}/${category.id}`)
        expect(input.props.disabled).toBe(locked)
        expect(input.props.checked).toBe(!locked)
        expect(button(tree, 'Sẵn sàng').props.disabled).toBe(locked)
        input.props.onChange()
        tree.props.onKeyDown({ key: 'Enter', defaultPrevented: false, repeat: false, altKey: false, ctrlKey: false,
          metaKey: false, shiftKey: false, target: null, nativeEvent: { isComposing: false }, preventDefault: vi.fn() })
        if (locked) {
          observedLocks.push(`${region.id}/${category.id}`)
          expect(input.props['aria-disabled']).toBe(true)
          const reasonId = `setup-test-${category.id}-reason`
          expect(input.props['aria-describedby'].split(' ')).toContain(reasonId)
          const reason = elements(tree, node => node.props.id === reasonId)
          expect(reason).toHaveLength(1)
          expect(text(reason[0])).toBe(SEAT_UNAVAILABLE_REASON)
          expect(text(elements(tree, node => node.props.id === 'setup-test-confirm')[0])).toBe(SEAT_UNAVAILABLE_REASON)
          button(tree, 'Sẵn sàng').props.onClick()
          expect(p.onSelectIndustry).not.toHaveBeenCalled()
          expect(p.onConfirm).not.toHaveBeenCalled()
        } else {
          availableSeats++
          expect(p.onSelectIndustry).toHaveBeenCalledExactlyOnceWith(category.id)
          expect(p.onConfirm).toHaveBeenCalledExactlyOnceWith({ regionId: region.id, categoryId: category.id })
        }
      }
    }
    expect(observedLocks).toEqual(lockedSeats)
    expect(availableSeats).toBe(97)
  })

  it.each([
    { selectedRegionId: 'unknown' }, { selectedIndustryId: 'unknown' },
    { confirmLockReason: 'Đang chờ máy chủ xác nhận' }, { status: 'loading' as const }, { status: 'error' as const },
  ])('blocks confirmation for %j', override => {
    const p = { ...props(), ...override }
    const tree = draw(p)
    expect(button(tree, 'Sẵn sàng').props.disabled).toBe(true)
    expect(button(tree, 'Sẵn sàng').props['aria-describedby']).toBe('setup-test-confirm')
    button(tree, 'Sẵn sàng').props.onClick()
    expect(p.onConfirm).not.toHaveBeenCalled()
    if (override.confirmLockReason) expect(html(tree)).toContain(override.confirmLockReason)
  })
})

describe('Beta setup actions and filters', () => {
  it('emits map pointer, keyboard, phone chip, industry and confirmation payloads', () => {
    const p = props()
    const tree = draw(p)
    mapRegions(tree)[0]!.props.onClick()
    expect(p.onSelectRegion).toHaveBeenLastCalledWith('residential')
    for (const key of ['Enter', ' ']) {
      const preventDefault = vi.fn()
      mapRegions(tree)[2]!.props.onKeyDown({ key, preventDefault })
      expect(preventDefault).toHaveBeenCalledOnce()
      expect(p.onSelectRegion).toHaveBeenLastCalledWith('central_market')
    }
    const count = vi.mocked(p.onSelectRegion).mock.calls.length
    mapRegions(tree)[2]!.props.onKeyDown({ key: 'Escape', preventDefault: vi.fn() })
    expect(p.onSelectRegion).toHaveBeenCalledTimes(count)
    button(tree, 'Đô Thị Mới').props.onClick()
    expect(p.onSelectRegion).toHaveBeenLastCalledWith('new_urban')
    radio(tree, 'C01').props.onChange()
    expect(p.onSelectIndustry).toHaveBeenCalledExactlyOnceWith('C01')
    button(tree, 'Sẵn sàng').props.onClick()
    expect(p.onConfirm).toHaveBeenCalledExactlyOnceWith({ regionId: 'industrial', categoryId: 'C07' })
  })

  it('clears a selected industry when switching to a region that locks it', () => {
    const p = props()
    p.selectedIndustryId = 'C06'
    button(draw(p), 'Ven Đô').props.onClick()
    expect(p.onSelectRegion).toHaveBeenCalledExactlyOnceWith('suburban')
    expect(p.onSelectIndustry).toHaveBeenCalledExactlyOnceWith(null)
  })

  it('supports Enter to confirm without hijacking typing, map keys, buttons or IME', () => {
    class Target {
      interactive: boolean
      constructor(interactive = false) { this.interactive = interactive }
      closest() { return this.interactive ? this : null }
    }
    vi.stubGlobal('Element', Target)
    const p = props()
    const root = draw(p)
    const key = { key: 'Enter', defaultPrevented: false, repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: new Target(), nativeEvent: { isComposing: false }, preventDefault: vi.fn() }
    root.props.onKeyDown(key)
    expect(p.onConfirm).toHaveBeenCalledExactlyOnceWith({ regionId: 'industrial', categoryId: 'C07' })
    for (const change of [{ target: new Target(true) }, { repeat: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }, { defaultPrevented: true }, { nativeEvent: { isComposing: true } }, { key: 'Escape' }]) root.props.onKeyDown({ ...key, ...change })
    expect(p.onConfirm).toHaveBeenCalledOnce()
    draw({ ...p, confirmLockReason: 'Chờ xác nhận' }).props.onKeyDown(key)
    expect(p.onConfirm).toHaveBeenCalledOnce()
  })

  it('searches Vietnamese names and case-insensitive ids without changing the selection', () => {
    const p = props()
    search(draw(p), '  c07  ')
    let tree = draw(p)
    expect(radios(tree).map(n => n.props.value)).toEqual(['C07'])
    expect(html(tree)).toContain('1/20 ngành')
    search(tree, 'SỮA')
    tree = draw(p)
    expect(radios(tree).map(n => n.props.value)).toEqual(['C05', 'C06'])
    expect(html(tree)).toContain('C07 · Mì, phở, bún ăn liền')
    expect(p.onSelectIndustry).not.toHaveBeenCalled()
  })

  it.each([['Đồ uống', 5], ['Thực phẩm', 6], ['Ăn vặt và quà', 2], ['Đông lạnh và tươi', 2], ['Gia dụng và chăm sóc', 5]] as const)('filters group %s', (label, count) => {
    const p = props()
    button(draw(p), label).props.onClick()
    const tree = draw(p)
    expect(radios(tree)).toHaveLength(count)
    expect(button(tree, label).props['aria-pressed']).toBe(true)
    button(tree, 'Tất cả').props.onClick()
    expect(radios(draw(p))).toHaveLength(20)
  })

  it.each([['Khô thường', 17], ['Giữ mát', 1], ['Đông lạnh', 1], ['Tươi', 1]] as const)('toggles storage filter %s', (label, count) => {
    const p = props()
    button(draw(p), label).props.onClick()
    const tree = draw(p)
    expect(radios(tree)).toHaveLength(count)
    expect(button(tree, label).props['aria-pressed']).toBe(true)
    button(tree, label).props.onClick()
    expect(radios(draw(p))).toHaveLength(20)
  })

  it('combines storage filters as a union and intersects group and search, then clears all filters', () => {
    const p = props()
    button(draw(p), 'Giữ mát').props.onClick()
    button(draw(p), 'Đông lạnh').props.onClick()
    let tree = draw(p)
    expect(radios(tree).map(n => n.props.value)).toEqual(['C06', 'C14'])
    expect(radio(tree, 'C14').props.disabled).toBe(true)
    button(tree, 'Thực phẩm').props.onClick()
    expect(radios(draw(p)).map(n => n.props.value)).toEqual(['C06'])
    search(draw(p), 'không tồn tại')
    tree = draw(p)
    expect(html(tree)).toContain('Không có ngành phù hợp')
    expect(html(tree)).toContain('Thử bỏ bớt bộ lọc')
    expect(html(tree)).toContain('0/20 ngành')
    button(tree, 'Xóa bộ lọc').props.onClick()
    tree = draw(p)
    expect(radios(tree)).toHaveLength(20)
    expect(button(tree, 'Tất cả').props['aria-pressed']).toBe(true)
    expect(button(tree, 'Giữ mát').props['aria-pressed']).toBe(false)
    expect(button(tree, 'Đông lạnh').props['aria-pressed']).toBe(false)
    expect(elements(tree, n => n.type === 'input' && n.props.type === 'search')[0]!.props.value).toBe('')
    expect(radio(tree, 'C07').props.checked).toBe(true)
    expect(p.onSelectRegion).not.toHaveBeenCalled()
    expect(p.onSelectIndustry).not.toHaveBeenCalled()
  })
})
