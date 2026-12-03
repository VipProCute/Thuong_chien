import { OwnerMatchStateSchema, TechContentSchema, type OwnerMatchState, type TechContent } from '@tc/contracts'
import type { DataPanelsProps, HistoryWindow, RoiRow } from '../screens/data-panels/types.ts'

/** Owner-only display data. No forecast, diagnosis or counterfactual saving is synthesized. */
export function researchPanelData(input: OwnerMatchState, publicTech: TechContent, selectedWindow: HistoryWindow) {
  const state = OwnerMatchStateSchema.parse(input)
  const content = TechContentSchema.parse(publicTech)
  const history = state.research
  if (!history) throw new Error('Research is not active')
  const completedRound = ['REPORT', 'FINISHED'].includes(state.phase) ? state.round : Math.max(0, state.round - 1)
  if (history.throughRound > completedRound) throw new Error('Research contains unresolved rounds')
  const products = state.tech?.company.products ?? []
  for (const owned of products) {
    if (!content.products.some(product => product.id === owned.productId)) throw new Error('Unknown research technology')
  }
  const equipped = (familyId: 'bi' | 'ai_forecast') => products.find(product => product.familyId === familyId && product.equipped
    && (product.suspendedFromWeek === null || product.suspendedFromWeek > state.round)
    && content.families.some(family => family.id === familyId && family.enabled)
    && content.products.some(item => item.id === product.productId && item.enabled)
    && content.vendors.some(vendor => vendor.id === product.vendorId && vendor.enabled))
  const configuredEffect = (familyId: 'bi' | 'ai_forecast', metric: 'diagnosis' | 'forecast_error') => {
    const product = equipped(familyId)
    const family = content.families.find(family => family.id === familyId)
    return product && family?.kind === 'PASSIVE' ? family.stars[product.stars - 1].effects.find(effect => effect.metric === metric)?.value : undefined
  }
  const roi: RoiRow[] = products.filter(product => product.equipped).map(product => {
    const family = content.families.find(family => family.id === product.familyId)!
    return {
      productId: product.productId,
      paidVnd: product.purchasePaymentsVnd.reduce((total, value) => total + value, 0),
      weeklyFeeVnd: family.stars[product.stars - 1].weeklyFeeVnd,
      benefit: 'Chưa có số liệu lợi ích đo được trong dữ liệu máy chủ.',
      confidence: null,
      result: { kind: 'unmeasured' },
    }
  })
  return {
    week: state.round, weeksTotal: state.weeks ?? 12, companyId: state.company.id,
    content, products, selectedWindow: selectedWindow === 1 ? 0 : selectedWindow,
    history, previousWeek: history.history.find(row => row.round === history.throughRound) ?? null,
    historyState: { status: 'ready' },
    forecast: { status: 'ready', observedWeeks: history.history.length, points: [] },
    diagnoses: { status: 'ready', rows: [] },
    roi: { status: 'ready', rows: roi, note: 'Đã bỏ ra là tổng thanh toán mua/nâng cấp; phí/tuần là phí niêm yết trước ưu đãi. Máy chủ chưa cung cấp lợi ích đo được, thời điểm trang bị hoặc hoàn vốn.' },
    live: {
      windowWeeks: history.windowWeeks, throughRound: history.throughRound,
      diagnosisLevel: configuredEffect('bi', 'diagnosis') ?? 0,
      forecastReductionBps: configuredEffect('ai_forecast', 'forecast_error') ?? null,
      vendorEffects: (state.tech?.vendors ?? []).flatMap(vendor => vendor.effects.filter(effect => effect.metric === 'forecast_error').map(effect => ({
        name: content.vendors.find(row => row.id === vendor.vendorId)?.publicName ?? 'Nhà cung cấp', reductionBps: effect.value,
      }))),
    },
  } satisfies Pick<DataPanelsProps, 'week' | 'weeksTotal' | 'companyId' | 'content' | 'products' | 'selectedWindow' | 'history' | 'previousWeek' | 'historyState' | 'forecast' | 'diagnoses' | 'roi' | 'live'>
}
