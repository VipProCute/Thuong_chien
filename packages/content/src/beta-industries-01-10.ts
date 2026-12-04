import { CategorySchema, CohortSchema, MarketParamsSchema, SeasonSchema, SkuSchema, SupplierSchema } from '@tc/contracts'

// V01 game assumptions, not observed prices or accepted balance calibration.
const categories = CategorySchema.array().parse([
  { id: 'C01', name: 'Nước uống đóng chai', standardUnit: '500 ml', storage: 'ambient' },
  { id: 'C02', name: 'Nước giải khát pha sẵn', standardUnit: '20 ml', storage: 'ambient' },
  { id: 'C03', name: 'Cà phê pha tại nhà', standardUnit: 'theo nhóm so sánh', storage: 'ambient' },
  { id: 'C04', name: 'Trà khô và trà túi lọc', standardUnit: 'tách 2 g', storage: 'ambient' },
  { id: 'C05', name: 'Sữa tiệt trùng và sữa hạt', standardUnit: '20 ml', storage: 'ambient' },
  { id: 'C06', name: 'Sữa chua và sữa lên men', standardUnit: 'phần ăn nhẹ', storage: 'chilled' },
  { id: 'C07', name: 'Mì, phở và bún ăn liền', standardUnit: 'suất ăn', storage: 'ambient' },
  { id: 'C08', name: 'Gạo đóng gói', standardUnit: '100 g gạo khô', storage: 'ambient' },
  { id: 'C09', name: 'Nước chấm và gia vị', standardUnit: 'theo nhóm so sánh', storage: 'ambient' },
  { id: 'C10', name: 'Dầu ăn', standardUnit: '100 ml', storage: 'ambient' },
])

// SKU, public name, sale pack, units, footprint, life, wholesale, shelf, balanced cost/MOQ/days, use group.
const goods: [string, string, string, number, number, number, number, number, number, number, number, string][] = [
  ['C01-01', 'Nước tinh khiết 500 ml', 'chai 500 ml', 1, 1, 365, 4000, 4600, 2800, 50, 2, 'drinking_water'],
  ['C01-02', 'Nước tinh khiết 1,5 L', 'chai 1,5 L', 3, 2, 365, 8000, 9200, 5600, 30, 2, 'drinking_water'],
  ['C01-03', 'Lốc nước 6 chai 500 ml', '6 × 500 ml', 6, 4, 365, 22000, 25300, 15400, 20, 3, 'drinking_water'],
  ['C02-01', 'Trà đóng chai 500 ml', 'chai 500 ml', 25, 1, 180, 8000, 9600, 5800, 50, 3, 'refreshment'],
  ['C02-02', 'Nước ngọt có ga 320 ml', 'lon 320 ml', 16, 1, 180, 8000, 9600, 5800, 50, 3, 'refreshment'],
  ['C02-03', 'Nước trái cây hộp 180 ml', 'hộp 180 ml', 9, 1, 180, 5000, 6000, 3625, 50, 3, 'refreshment'],
  ['C03-01', 'Cà phê hòa tan 3 trong 1', 'gói 16 g', 1, 1, 365, 2800, 3500, 1400, 100, 3, 'instant_sweet_coffee'],
  ['C03-02', 'Cà phê xay pha phin 200 g', 'túi 200 g', 20, 2, 180, 60000, 75000, 45000, 10, 3, 'black_brew_coffee'],
  ['C03-03', 'Cà phê túi lọc 10 g', 'túi lọc 10 g', 1, 1, 180, 8000, 10000, 6000, 40, 3, 'black_brew_coffee'],
  ['C04-01', 'Trà lá 100 g', 'túi 100 g', 50, 1, 365, 32000, 40000, 26400, 20, 3, 'everyday_tea'],
  ['C04-02', 'Trà túi lọc 25 túi', 'hộp 25 × 2 g', 25, 1, 365, 30000, 37500, 24750, 20, 3, 'everyday_tea'],
  ['C04-03', 'Hộp trà biếu', 'hộp quà 2 × 100 g', 100, 4, 365, 120000, 150000, 99000, 5, 3, 'tea_gift'],
  ['C05-01', 'Sữa tiệt trùng không đường 180 ml', 'hộp 180 ml', 9, 1, 180, 5000, 5800, 3500, 50, 3, 'uht_cow_milk'],
  ['C05-02', 'Sữa tiệt trùng 1 L', 'hộp 1 L', 50, 2, 180, 26000, 29900, 18200, 20, 3, 'uht_cow_milk'],
  ['C05-03', 'Lốc sữa hạt 6 hộp', '6 × 180 ml', 54, 4, 180, 48000, 55200, 33600, 10, 3, 'uht_nut_milk'],
  ['C06-01', 'Sữa chua hũ 100 g', 'hũ 100 g', 1, 1, 30, 6000, 6900, 4200, 50, 2, 'chilled_yogurt'],
  ['C06-02', 'Lốc sữa chua 4 hũ', '4 × 100 g', 4, 3, 30, 22000, 25300, 15400, 25, 2, 'chilled_yogurt'],
  ['C06-03', 'Sữa uống lên men lạnh 65 ml', 'chai lạnh 65 ml', 1, 1, 35, 7000, 8100, 4900, 40, 3, 'chilled_fermented_drink'],
  ['C07-01', 'Mì gói 75 g', 'gói 75 g', 1, 1, 180, 3600, 3900, 2250, 100, 3, 'instant_meal'],
  ['C07-02', 'Mì ly 65 g', 'ly 65 g', 1, 1, 180, 10000, 10900, 6000, 60, 3, 'instant_meal'],
  ['C07-03', 'Phở ăn liền 90 g', 'gói 90 g', 1, 2, 180, 6000, 6500, 3750, 80, 4, 'instant_meal'],
  ['C08-01', 'Gạo trắng túi 5 kg', 'túi 5 kg', 50, 10, 365, 84000, 92400, 63000, 5, 3, 'rice_meal'],
  ['C08-02', 'Gạo thơm túi 2 kg', 'túi 2 kg', 20, 4, 365, 38000, 41800, 28500, 10, 3, 'rice_meal'],
  ['C08-03', 'Gạo lứt túi 1 kg', 'túi 1 kg', 10, 2, 180, 26000, 28600, 19500, 10, 3, 'brown_rice_diet'],
  ['C09-01', 'Nước mắm 650 ml', 'chai 650 ml', 65, 2, 365, 40000, 48000, 32800, 20, 3, 'fish_sauce'],
  ['C09-02', 'Nước tương 500 ml', 'chai 500 ml', 50, 1, 365, 10000, 12000, 8200, 30, 3, 'soy_sauce'],
  ['C09-03', 'Hạt nêm 900 g', 'túi 900 g', 90, 3, 365, 60000, 72000, 49200, 10, 3, 'seasoning_granules'],
  ['C10-01', 'Dầu ăn 400 ml', 'chai 400 ml', 4, 1, 365, 20000, 22400, 15700, 30, 3, 'cooking_oil'],
  ['C10-02', 'Dầu ăn 1 L', 'chai 1 L', 10, 2, 365, 50000, 56000, 39250, 20, 3, 'cooking_oil'],
  ['C10-03', 'Dầu ăn 2 L', 'can 2 L', 20, 4, 365, 95000, 106400, 74575, 10, 3, 'cooking_oil'],
]

const skus = SkuSchema.array().parse(goods.map(([id, name, label, standardUnits, capacityUnits, expiryDays, wholesalePriceVnd, shelfPriceVnd, , , , comparisonGroupId]) => ({
  id, categoryId: id.slice(0, 3), name, wholesalePriceVnd, shelfPriceVnd,
  pack: { label, standardUnits, capacityUnits }, expiryDays,
  choice: { comparisonGroupId, brandId: `beta_${id.slice(0, 3)}`, mixWeight: 1, qualityBps: 10000 },
})))

const suppliers = SupplierSchema.array().parse(categories.flatMap(category =>
  (['economy', 'balanced', 'fast'] as const).map(profile => ({
    id: `sup_${category.id}_${profile}`,
    name: `Nguồn hàng mô phỏng ${category.name} — ${profile === 'economy' ? 'Tiết kiệm' : profile === 'balanced' ? 'Cân bằng' : 'Giao nhanh'}`,
    offers: goods.filter(([id]) => id.startsWith(`${category.id}-`)).map(([skuId, , , , , , , , cost, moq, days]) => ({
      skuId,
      unitCostVnd: profile === 'economy' ? cost * 96 / 100 : profile === 'fast' ? cost * 104 / 100 : cost,
      moq: profile === 'economy' ? 2 * moq : profile === 'fast' ? Math.ceil(moq / 2) : moq,
      leadTimeDays: profile === 'economy' ? days + 2 : profile === 'fast' ? Math.max(1, days - 1) : days,
    })),
  })),
))

// Partial assembly inputs: no supplier beta/no-buy value has been chosen by V01.
const marketCategoryOverrides = MarketParamsSchema.shape.categories.unwrap().element.pick({ categoryId: true, outletMarkupBps: true }).array().parse([
  { categoryId: 'C01', outletMarkupBps: 1500 },
  { categoryId: 'C02', outletMarkupBps: 2000 },
  { categoryId: 'C03', outletMarkupBps: 2500 },
  { categoryId: 'C04', outletMarkupBps: 2500 },
  { categoryId: 'C05', outletMarkupBps: 1500 },
  { categoryId: 'C06', outletMarkupBps: 1500 },
  { categoryId: 'C07', outletMarkupBps: 900 },
  { categoryId: 'C08', outletMarkupBps: 1000 },
  { categoryId: 'C09', outletMarkupBps: 2000 },
  { categoryId: 'C10', outletMarkupBps: 1200 },
])

const cohortOverrides = ['industrial', 'residential', 'central_market', 'new_urban', 'suburban'].map(regionId => ({
  regionId: CohortSchema.shape.regionId.parse(regionId),
  priceSensitivityByCategoryBps: CohortSchema.shape.priceSensitivityByCategoryBps.parse({
    C01: regionId === 'residential' ? 80000 : 100000,
    C02: 100000, C03: 80000, C04: 80000, C05: 100000,
    C06: regionId === 'industrial' ? 90000 : 100000,
    C07: 100000, C08: 100000, C09: 80000, C10: 100000,
  }),
}))

// shortcut: C04 demand seasons need SKU scope; do not flatten everyday/gift tea before contract approval.
const seasons = SeasonSchema.array().parse([
  {
    id: 'beta_c01_c10_year_end_budget', name: 'Giả định: ngân sách sắm Tết', fromWeek: 47, toWeek: 3,
    scope: { categoryIds: categories.map(category => category.id) }, effects: [{ target: 'budget', bps: 11000 }],
  },
  {
    id: 'beta_c01_c10_tet_run_up', name: 'Giả định: tích trữ dịp Tết', fromWeek: 47, toWeek: 3,
    scope: { categoryIds: ['C01', 'C02', 'C05', 'C07', 'C08', 'C09', 'C10'] }, effects: [{ target: 'demand', bps: 11500 }],
  },
  {
    id: 'beta_c01_c10_post_tet', name: 'Giả định: chững mua sau Tết', fromWeek: 4, toWeek: 6,
    scope: { categoryIds: ['C01', 'C02', 'C03', 'C05', 'C06', 'C07', 'C08', 'C09', 'C10'] }, effects: [{ target: 'demand', bps: 8500 }],
  },
  {
    id: 'beta_c01_c10_hot_season', name: 'Giả định: nhu cầu mùa nóng', fromWeek: 14, toWeek: 30,
    scope: { categoryIds: ['C01', 'C02', 'C06'] }, effects: [{ target: 'demand', bps: 11500 }],
  },
])

// Merge overrides into their owning content sections; this is not a complete playable Content.
export const betaIndustries01To10 = { categories, skus, suppliers, marketCategoryOverrides, cohortOverrides, seasons }
