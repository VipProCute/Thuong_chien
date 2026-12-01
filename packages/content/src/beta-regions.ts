import type { Cluster, Content, Outlet, Region } from '@tc/contracts'
import { anPhuM1 } from './an-phu-m1.ts'

// T253 adds the complete category envelopes, demand, wallet and sensitivity matrix.
type Catchment = Pick<Content['cohorts'][number], 'id' | 'regionId' | 'clusterId' | 'count'>

const regions: Region[] = [
  ...structuredClone(anPhuM1.regions.slice(0, 2)).map(region => ({
    ...region,
    households: region.households * 4,
    outletCount: 12,
    weeklyRentVnd: region.weeklyRentVnd * 2,
    baseWeeklyWageVndByRole: { sales: 2_000_000, warehouse: 1_600_000, admin: 1_800_000 },
  })),
  {
    id: 'central_market', name: 'Chợ Trung Tâm', open: true,
    households: 15_200, outletCount: 12, weeklyRentVnd: 5_800_000,
    baseWeeklyWageVndByRole: { sales: 2_600_000, warehouse: 2_500_000, admin: 2_400_000 },
    publicProfile: {
      purchasingPower: 'MID', warehouseName: 'Kho Trung Tâm-1',
      deliveryNote: 'Giao ngoài giờ chợ, đường trung tâm đông xe',
      customerGroups: [
        { name: 'Khách đi chợ', shareBps: 6000 },
        { name: 'Hộ dân trung tâm', shareBps: 2500 },
        { name: 'Tiểu thương', shareBps: 1500 },
      ],
      traits: { shiftBuying: 88, priceSensitivity: 75, outletDensity: 95, localSupply: 78 },
    },
  },
  {
    id: 'new_urban', name: 'Đô Thị Mới', open: true,
    households: 24_800, outletCount: 12, weeklyRentVnd: 2_800_000,
    baseWeeklyWageVndByRole: { sales: 2_500_000, warehouse: 2_400_000, admin: 2_300_000 },
    publicProfile: {
      purchasingPower: 'HIGH', warehouseName: 'Kho Đô Thị-1',
      deliveryNote: 'Giao ban ngày, đường nội khu mới quy hoạch',
      customerGroups: [
        { name: 'Hộ gia đình trẻ', shareBps: 6000 },
        { name: 'Cư dân căn hộ', shareBps: 3000 },
        { name: 'Cửa hàng dịch vụ', shareBps: 1000 },
      ],
      traits: { shiftBuying: 60, priceSensitivity: 35, outletDensity: 50, localSupply: 25 },
    },
  },
  {
    id: 'suburban', name: 'Ven Đô', open: true,
    households: 12_300, outletCount: 12, weeklyRentVnd: 1_050_000,
    baseWeeklyWageVndByRole: { sales: 2_000_000, warehouse: 1_800_000, admin: 1_800_000 },
    publicProfile: {
      purchasingPower: 'LOW', warehouseName: 'Kho Ven Đô-1',
      deliveryNote: 'Giao linh hoạt, đường liên xã và khu dân cư thưa',
      customerGroups: [
        { name: 'Hộ dân ven đô', shareBps: 7000 },
        { name: 'Hộ làm nông', shareBps: 2000 },
        { name: 'Cửa hàng ven đường', shareBps: 1000 },
      ],
      traits: { shiftBuying: 40, priceSensitivity: 85, outletDensity: 35, localSupply: 90 },
    },
  },
]

const clusters: Cluster[] = [
  { id: 'ind_factory_gate', regionId: 'industrial', name: 'Cổng Nhà Máy', position: { x: 625, y: 158 } },
  { id: 'ind_worker_dorm', regionId: 'industrial', name: 'Ký Túc Xá', position: { x: 735, y: 132 } },
  { id: 'res_market_square', regionId: 'residential', name: 'Chợ Dân Sinh', position: { x: 185, y: 220 } },
  { id: 'res_central_avenue', regionId: 'residential', name: 'Phố Trung Tâm', position: { x: 285, y: 185 } },
  { id: 'ct_market_gate', regionId: 'central_market', name: 'Cổng Chợ', position: { x: 560, y: 365 } },
  { id: 'ct_old_street', regionId: 'central_market', name: 'Phố Cổ', position: { x: 640, y: 355 } },
  { id: 'urban_apartments', regionId: 'new_urban', name: 'Chung Cư A', position: { x: 800, y: 395 } },
  { id: 'urban_services', regionId: 'new_urban', name: 'Phố Dịch Vụ', position: { x: 892, y: 392 } },
  { id: 'sub_junction', regionId: 'suburban', name: 'Ngã Ba', position: { x: 430, y: 535 } },
  { id: 'sub_country_market', regionId: 'suburban', name: 'Chợ Quê', position: { x: 600, y: 540 } },
  { id: 'sub_bus_stop', regionId: 'suburban', name: 'Trạm Xe', position: { x: 760, y: 525 } },
  { id: 'sub_highway', regionId: 'suburban', name: 'Trục Quốc Lộ', position: { x: 870, y: 548 } },
]

const outlets: Outlet[] = [
  ...[0, 1].flatMap(copy => structuredClone(anPhuM1.outlets).map(outlet => ({
    ...outlet,
    id: copy === 0 ? outlet.id : `${outlet.id}_beta`,
    position: { x: outlet.position.x, y: outlet.position.y + copy * 20 },
    storageCapabilities: {
      ambient: true, chilled: outlet.storage === 'chilled',
      frozen: copy === 1 && outlet.clusterId.startsWith('res_') && outlet.storage === 'chilled',
      fresh: true,
    },
  }))),
  ...clusters.slice(4).flatMap(cluster => {
    const suburban = cluster.regionId === 'suburban'
    const count = suburban ? 3 : 6
    return Array.from({ length: count }, (_, index): Outlet => ({
      id: `${cluster.id}_${String(index + 1).padStart(2, '0')}`,
      clusterId: cluster.id,
      position: { x: cluster.position!.x + (index % 3 - 1) * 10, y: cluster.position!.y + Math.floor(index / 3) * 10 },
      shelfCapacityPacks: suburban ? 8000 : 12_000,
      storage: 'ambient',
      storageCapabilities: {
        ambient: true, chilled: !suburban && index < 5,
        frozen: !suburban && index < (cluster.regionId === 'new_urban' ? 4 : 3),
        fresh: true,
      },
      creditLimitVnd: suburban ? 160_000_000 : 320_000_000,
      receivableDays: 7,
    }))
  }),
]

const cohorts: Catchment[] = [
  ...anPhuM1.cohorts.map(({ id, regionId, clusterId, count }) => ({ id, regionId, clusterId, count: count * 4 })),
  { id: 'cohort_ct_shoppers', regionId: 'central_market', clusterId: 'ct_market_gate', count: 9120 },
  { id: 'cohort_ct_households', regionId: 'central_market', clusterId: 'ct_old_street', count: 3800 },
  { id: 'cohort_ct_traders', regionId: 'central_market', clusterId: 'ct_market_gate', count: 2280 },
  { id: 'cohort_urban_families', regionId: 'new_urban', clusterId: 'urban_apartments', count: 14_880 },
  { id: 'cohort_urban_residents', regionId: 'new_urban', clusterId: 'urban_apartments', count: 7440 },
  { id: 'cohort_urban_services', regionId: 'new_urban', clusterId: 'urban_services', count: 2480 },
  { id: 'cohort_sub_junction', regionId: 'suburban', clusterId: 'sub_junction', count: 4305 },
  { id: 'cohort_sub_bus_stop', regionId: 'suburban', clusterId: 'sub_bus_stop', count: 4305 },
  { id: 'cohort_sub_farmers', regionId: 'suburban', clusterId: 'sub_country_market', count: 2460 },
  { id: 'cohort_sub_roadside', regionId: 'suburban', clusterId: 'sub_highway', count: 1230 },
]

export const betaRegionContent = {
  map: { ...anPhuM1.map },
  regions, clusters, outlets, cohorts,
  startingOutletCount: 12,
} satisfies Pick<Content, 'map' | 'regions' | 'clusters' | 'outlets' | 'startingOutletCount'> & { cohorts: Catchment[] }
