import { ResearchHistoryRowSchema, ResearchOwnerViewSchema, TechContentSchema, TechOwnedProductSchema, type TechOwnedProduct } from '@tc/contracts'
import { betaTech } from '../../../../../packages/content/src/beta-tech.ts'
import type { DataPanelsProps, HistoryWindow } from './types.ts'

// Screen 19's numbers are illustrative fixtures, not engine estimates or balance inputs.
export const dataContent = TechContentSchema.parse(betaTech)
export function dataProduct(id: string, stars: TechOwnedProduct['stars'] = 1, extra: Partial<TechOwnedProduct> = {}): TechOwnedProduct {
  const product = dataContent.products.find(product => product.id === id)!
  const family = dataContent.families.find(family => family.id === product.familyId)!
  return TechOwnedProductSchema.parse({ productId: id, familyId: product.familyId, vendorId: product.vendorId, stars, equipped: true, purchasePaymentsVnd: Array.from({ length: stars }, (_, i) => family.basePriceVnd * (i + 1)), lastUpkeepWeek: 8, suspendedFromWeek: null, arrears: [], ...extra })
}
export const dataHistory = [1180, 1240, 1310, 1290, 1420, 1480, 1390, 1560].map((packsSold, i) => ResearchHistoryRowSchema.parse({ companyId: 'company-1', round: i + 1, sectors: [{ categoryId: 'instant-noodles', packsSold, revenueVnd: 60_000_000, contributionVnd: 20_000_000 }], cashVnd: 142_000_000, inventoryCostVnd: 50_000_000, receivablesVnd: 10_000_000, payablesVnd: 5_000_000, wagesVnd: 8_000_000, profitVnd: 12_600_000 }))
export function historyFixture(windowWeeks: HistoryWindow = 12, throughRound = 8) {
  return ResearchOwnerViewSchema.parse({ matchId: 'match-1', companyId: 'company-1', throughRound, windowWeeks, history: dataHistory.filter(row => row.round <= throughRound && row.round > throughRound - windowWeeks) })
}
export function dataPanelsFixture(): DataPanelsProps {
  const noop = () => {}
  return {
    week: 9, weeksTotal: 52, companyId: 'company-1', content: dataContent,
    products: [dataProduct('viettel_dwh', 2), dataProduct('vnpt_bi', 2), dataProduct('fpt_ai_forecast'), dataProduct('viettel_wms', 2), dataProduct('viettel_tms', 2), dataProduct('bkav_anti_ddos')],
    selectedWindow: 12, history: historyFixture(), previousWeek: dataHistory[7]!, historyState: { status: 'ready' },
    basic: { demandPacks: 1520, activeCompetitors: 6, priceRange: '95–108%' },
    summary: { averagePacks: 1480, averagePeriod: 'tuần 5 đến 8', variationPercent: 6, variationPeriod: 'độ lệch trong 8 tuần', stockouts: 2, stockoutPeriod: 'tuần 4 và tuần 7' },
    forecast: { status: 'ready', observedWeeks: 8, points: [{ round: 9, packsSold: 1600, lowerPacks: 1470, upperPacks: 1730 }, { round: 10, packsSold: 1640, lowerPacks: 1450, upperPacks: 1830 }, { round: 11, packsSold: 1680, lowerPacks: 1420, upperPacks: 1940 }], vendorNotice: { title: 'Thưởng mốc vendor Sao Khuê chưa có tác dụng', text: 'Mốc 2 giảm thêm 5% sai số dự báo, nhưng stack mới có 1 family hợp lệ. Cần thêm một family Sao Khuê đang trang bị.' } },
    diagnoses: { status: 'ready', rows: [
      { id: 'small-orders', title: 'Đơn online dưới 80.000đ đang lỗ', confidence: 3, coverage: '8/8 tuần', explanation: 'Cước cố định mỗi đơn lớn hơn lãi đóng góp ở đơn nhỏ. Bán theo lốc hoặc thùng sẽ có lãi.', evidence: '38 đơn nhỏ trên sàn, lỗ trung bình 4.100đ/đơn', action: { label: 'Sửa ở Kênh bán', target: 'channels' } },
      { id: 'delivery-cap', title: 'Mì ly hết trên kệ cụm Nhà Máy dù kho còn tồn', confidence: 2, coverage: '3/4 tuần gần nhất', explanation: 'Nguyên nhân có khả năng nhất: giới hạn giao 130 ly/ngày thấp hơn lượng đại lý đặt (khoảng 170 ly/ngày).', evidence: '4 tuần giao hàng, 3 lần hết hàng, tồn kho còn 400 ly', action: { label: 'Xem giới hạn giao', target: 'delivery' } },
      { id: 'profit-drop', title: 'Lợi nhuận tuần 8 giảm 12%', confidence: 1, coverage: '1 tuần', explanation: 'Hai nguyên nhân cùng có khả năng: phí sàn và giá vốn. Chưa đủ dữ liệu để chọn một. Cần thêm 2 tuần.', evidence: 'chỉ 1 tuần sau khi mở sàn' },
    ] },
    roi: { status: 'ready', rows: [
      { productId: 'viettel_wms', paidVnd: 60_000_000, weeklyFeeVnd: 1_000_000, benefit: 'giảm hao hụt 3,9 tr/tuần', confidence: 2, result: { kind: 'estimate', weeks: 15 } },
      { productId: 'viettel_tms', paidVnd: 40_000_000, weeklyFeeVnd: 800_000, benefit: 'cước −2,6 tr/tuần', confidence: 2, result: { kind: 'estimate', weeks: 22 } },
      { productId: 'fpt_ai_forecast', paidVnd: 60_000_000, weeklyFeeVnd: 1_000_000, benefit: 'giảm hụt kho khoảng 1,1 tr/tuần', confidence: 1, result: { kind: 'estimate', weeks: 60 } },
      { productId: 'viettel_dwh', paidVnd: 80_000_000, weeklyFeeVnd: 1_400_000, benefit: 'giá trị là thông tin, không tạo tiền trực tiếp', confidence: null, result: { kind: 'unmeasurable' } },
      { productId: 'bkav_anti_ddos', paidVnd: 10_000_000, weeklyFeeVnd: 150_000, benefit: 'chưa có sự cố nào để đo', confidence: null, result: { kind: 'unmeasured' } },
    ], note: 'AI Forecast hoàn vốn ≈ 60 tuần, dài hơn trận 52 tuần. Phòng thủ không có hoàn vốn đo được khi chưa có sự cố: giá trị của nó là tránh thiệt hại, không phải thu nhập.' },
    onWindowChange: noop, onRetry: noop, onOpenShop: noop, onDiagnosisAction: noop, onAnalyze: noop, onOpenEffects: noop, onHistoryTableToggle: noop,
  }
}
export function dataPanelsStates(): Record<string, Partial<DataPanelsProps>> {
  const base = dataPanelsFixture()
  const without = (family: TechOwnedProduct['familyId']) => base.products.filter(product => product.familyId !== family)
  return {
    ready: {},
    free: { products: without('dwh'), selectedWindow: 0, history: historyFixture(0), roi: { ...base.roi, rows: base.roi.rows.filter(row => row.productId !== 'viettel_dwh') } },
    'dwh-one': { products: base.products.map(product => product.familyId === 'dwh' ? dataProduct(product.productId, 1) : product), selectedWindow: 4, history: historyFixture(4), summary: undefined },
    'dwh-three': { products: base.products.map(product => product.familyId === 'dwh' ? dataProduct(product.productId, 3) : product), selectedWindow: 52, history: historyFixture(52), summary: undefined },
    empty: { week: 1, history: historyFixture(12, 0), previousWeek: null, forecast: { status: 'ready', observedWeeks: 0, points: [] }, diagnoses: { status: 'ready', rows: [] }, roi: { status: 'ready', rows: [] }, summary: undefined },
    loading: { historyState: { status: 'loading' } }, error: { historyState: { status: 'error' } },
    'forecast-wait': { forecast: { status: 'ready', observedWeeks: 2, points: [] } },
    'forecast-no-dwh': { products: without('dwh'), selectedWindow: 0, history: historyFixture(0), roi: { ...base.roi, rows: base.roi.rows.filter(row => row.productId !== 'viettel_dwh') } },
    'forecast-none': { products: without('ai_forecast'), roi: { status: 'ready', rows: [] } },
    'forecast-loading': { forecast: { status: 'loading', observedWeeks: 8, points: [] } },
    'forecast-error': { forecast: { status: 'error', observedWeeks: 8, points: [] } },
    'forecast-empty': { forecast: { status: 'ready', observedWeeks: 8, points: [] } },
    'bi-none': { products: without('bi') }, 'bi-empty': { diagnoses: { status: 'ready', rows: [] } },
    'bi-three': { week: 10, previousWeek: null, forecast: { status: 'ready', observedWeeks: 8, points: [] }, products: base.products.map(product => product.familyId === 'bi' ? dataProduct(product.productId, 3) : product) },
    'bi-loading': { diagnoses: { status: 'loading', rows: [] } }, 'bi-error': { diagnoses: { status: 'error', rows: [] } },
    'roi-empty': { roi: { status: 'ready', rows: [] } },
    'roi-wait': { roi: { status: 'ready', rows: [{ ...base.roi.rows[0]!, result: { kind: 'waiting', observedWeeks: 1 } }] } },
    'roi-loading': { roi: { status: 'loading', rows: [] } }, 'roi-error': { roi: { status: 'error', rows: [] } },
  }
}
