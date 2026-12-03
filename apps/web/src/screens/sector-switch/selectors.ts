import type { OwnerMatchState, SectorOwnerView, SectorSwitchQuote, WeeklyReport } from '@tc/contracts'
import type { PublicContent } from '../types.ts'

export const storageLabels = { ambient: 'Khô thường', chilled: 'Tủ lạnh', frozen: 'Tủ đông', fresh: 'Bảo quản tươi' }
export const sectorName = (content: PublicContent, id: string) => content.categories.find(row => row.id === id)?.name ?? id
export const simulationDate = (day: number) => `ngày ${day} · tuần ${Math.max(1, Math.ceil(day / 7))}`
export function quoteReasons(quote: SectorSwitchQuote, owner: SectorOwnerView) {
  return quote.blockers.flatMap(blocker => blocker === 'PROJECT_IN_PROGRESS' ? ['Còn một dự án chuyển đang chạy. Doanh nghiệp chỉ có một dự án chuyển cùng lúc.']
    : blocker === 'COOLDOWN' ? [owner.sector.lastCompletedDay === null ? 'Máy chủ đang chặn chuyển lại trong thời gian chờ 14 ngày.'
      : `Đang chờ 14 ngày sau lần chuyển trước. Chuyển lại được từ ${simulationDate(owner.sector.lastCompletedDay + 14)}.`] : [])
}
export function sectorTargets(content: PublicContent, regionId: string | null, owner: SectorOwnerView) {
  return content.categories.filter(category => category.id !== owner.sector.currentCategoryId
    && content.sector?.profiles.some(profile => profile.categoryId === category.id)).map(category => {
    const regions = content.regions.filter(region => region.open).map(region => {
      const clusters = new Set(content.clusters.filter(row => row.regionId === region.id).map(row => row.id))
      const outlets = content.outlets.filter(row => clusters.has(row.clusterId))
      const compatible = outlets.filter(row => row.storageCapabilities ? row.storageCapabilities[category.storage] : row.storage === category.storage).length
      return { id: region.id, name: region.name, compatible, total: outlets.length }
    })
    const quote = owner.quotes.find(row => row.toCategoryId === category.id) ?? null
    const local = regions.find(row => row.id === regionId)
    const reason = quote ? quoteReasons(quote, owner).join(' ') : local && local.compatible === 0
      ? `Vùng hiện tại chưa có hạ tầng ${storageLabels[category.storage].toLocaleLowerCase('vi')}. Không có tùy chọn mua tủ trong Beta.`
      : 'Máy chủ chưa cấp dự toán cho ngành này tại vùng hiện tại.'
    return { category, quote, regions, reason }
  })
}

export function sectorImpact(state: OwnerMatchState, content: PublicContent, owner: SectorOwnerView) {
  const own = state.company.id
  const sourceSkus = new Set(content.skus.filter(row => row.categoryId === owner.sector.currentCategoryId).map(row => row.id))
  const packs = state.inventoryLots.filter(row => sourceSkus.has(row.skuId)
    && (row.owner.kind === 'COMPANY' ? row.owner.companyId === own : row.supplierCompanyId === own)).reduce((sum, row) => sum + BigInt(row.qty), 0n)
  const sumMoney = (rows: Array<{ outstandingVnd: number }>) => rows.reduce((sum, row) => sum + BigInt(row.outstandingVnd), 0n)
  const safe = (value: bigint) => value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null
  return {
    packs: safe(packs), purchaseOrders: state.purchaseOrders.filter(row => row.companyId === own).length,
    payableVnd: safe(sumMoney(state.payables.filter(row => row.companyId === own))),
    receivableVnd: safe(sumMoney(state.receivables.filter(row => row.companyId === own))),
    staff: state.company.workforce.reduce((sum, row) => sum + row.headcount, 0), outlets: state.company.partnerOutletIds.length,
  }
}

export function sectorReportNews(report: WeeklyReport | null) {
  return report?.marketNews?.filter(row => row.id === `sector_status_${report.companyId}_w${report.round}`
    || row.id === `sector_warning_${report.companyId}_w${report.round}`) ?? []
}
