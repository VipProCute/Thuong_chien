import type { SetupBetaProps } from './index.tsx'
import type { PublicContent } from '../types.ts'
import { seatAvailable, SEAT_UNAVAILABLE_REASON, sectorOutletAccepts } from '@tc/contracts'

// Filter groups are presentation taxonomy; names, storage and fit always come from public content.
const industryGroups: Record<string, SetupBetaProps['industryDetails'][string]['group']> = Object.fromEntries([
  ...['C01', 'C02', 'C03', 'C04', 'C05'].map(id => [id, 'drink'] as const),
  ...['C06', 'C07', 'C08', 'C09', 'C10', 'C11'].map(id => [id, 'food'] as const),
  ...['C12', 'C13'].map(id => [id, 'snack'] as const),
  ...['C14', 'C15'].map(id => [id, 'cold'] as const),
  ...['C16', 'C17', 'C18', 'C19', 'C20'].map(id => [id, 'home'] as const),
])
const storageLabels = { ambient: 'Khô thường', chilled: 'Tủ lạnh', frozen: 'Tủ đông', fresh: 'Bảo quản tươi' }

export function setupSeatPar(content: Pick<PublicContent, 'scoringV2'>, regionId: string | null, categoryId: string) {
  if (!content.scoringV2 || !regionId) return undefined
  return ([1, 2, 3] as const).map(occupancy => ({
    occupancy,
    profitVnd: content.scoringV2?.seatPar.find(row => row.regionId === regionId && row.categoryId === categoryId && row.occupancy === occupancy)?.profitVnd,
  }))
}

export function setupBetaFacts(content: PublicContent) {
  const industryDetails: SetupBetaProps['industryDetails'] = Object.fromEntries(content.categories.map(category => [category.id, {
    group: industryGroups[category.id], storage: category.storage,
  }]))
  const industryLocks: NonNullable<SetupBetaProps['industryLocks']> = {}
  const regionDetails: NonNullable<SetupBetaProps['regionDetails']> = {}
  for (const region of content.regions) {
    const clusterIds = new Set(content.clusters.filter(cluster => cluster.regionId === region.id).map(cluster => cluster.id))
    const outlets = content.outlets.filter(outlet => clusterIds.has(outlet.clusterId))
    const counts = Object.fromEntries((Object.keys(storageLabels) as Array<keyof typeof storageLabels>).map(storage => [storage,
      outlets.filter(outlet => sectorOutletAccepts(outlet, { storage })).length,
    ]))
    regionDetails[region.id] = { storage: (['chilled', 'frozen', 'fresh'] as const).map(storage => ({
      label: storageLabels[storage], value: `${counts[storage]}/${outlets.length} điểm`,
      percent: outlets.length ? counts[storage] / outlets.length * 100 : 0,
      ...(counts[storage] === 0 ? { tone: 'warn' as const } : {}),
    })) }
    industryLocks[region.id] = Object.fromEntries(content.categories.filter(category => !seatAvailable(content, region.id, category.id))
      .map(category => [category.id, SEAT_UNAVAILABLE_REASON]))
  }
  return { industryDetails, industryLocks, regionDetails }
}
