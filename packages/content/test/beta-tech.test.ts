import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { ContentSchema, TechContentSchema, TechFamilyIdSchema, TechVendorIdSchema, type TechEffect } from '@tc/contracts'
import { betaTech, betaTechBaseline, betaTechS3, betaTechT367, isPlayable, S3_FAMILIES, techToMeasure } from '../src/beta-tech.ts'
import { loadContent } from '../src/index.ts'

// GDD §5.2 and §15 families: VND, fees ordered 1★ / 2★ / 3★.
const economics = [
  ['dms', 1, 15_000_000, [400_000, 800_000, 1_600_000]],
  ['erp', 2, 25_000_000, [600_000, 1_200_000, 2_400_000]],
  ['hrms', 1, 15_000_000, [400_000, 800_000, 1_600_000]],
  ['wms', 2, 20_000_000, [500_000, 1_000_000, 2_000_000]],
  ['tms', 2, 20_000_000, [500_000, 1_000_000, 2_000_000]],
  ['crm', 1, 15_000_000, [300_000, 600_000, 1_200_000]],
  ['camera_ai', 2, 20_000_000, [300_000, 600_000, 1_200_000]],
  ['scm', 3, 35_000_000, [700_000, 1_400_000, 2_800_000]],
  ['dwh', 3, 40_000_000, [700_000, 1_400_000, 2_800_000]],
  ['bi', 2, 25_000_000, [500_000, 1_000_000, 2_000_000]],
  ['ai_forecast', 4, 60_000_000, [1_000_000, 2_000_000, 4_000_000]],
  ['rpa', 3, 35_000_000, [600_000, 1_200_000, 2_400_000]],
  ['cloud', 2, 25_000_000, [500_000, 1_000_000, 2_000_000]],
  ['ipaas', 3, 35_000_000, [600_000, 1_200_000, 2_400_000]],
  ['anti_ddos', 1, 10_000_000, [150_000, 300_000, 600_000]],
  ['waf', 1, 10_000_000, [150_000, 300_000, 600_000]],
  ['edr', 2, 20_000_000, [200_000, 400_000, 800_000]],
  ['backup_dr', 2, 20_000_000, [200_000, 400_000, 800_000]],
  ['ngfw', 2, 20_000_000, [200_000, 400_000, 800_000]],
  ['soc_siem', 3, 35_000_000, [400_000, 800_000, 1_600_000]],
] as const

const passiveVectors = [
  ['wms', { process_loss: [1500, 3500, 6500], pick_capacity: [500, 1200, 2500] }],
  ['tms', { transport_cost: [800, 2000, 3500] }],
  ['crm', { retention: [200, 500, 1000] }],
  ['camera_ai', { theft_loss: [2000, 4500, 8000] }],
  ['scm', { supplier_delay_risk: [1000, 2500, 5000] }],
  ['dwh', { cross_app_history: [4, 12, 52] }],
  ['bi', { diagnosis: [1, 2, 3] }],
  ['ai_forecast', { forecast_error: [1000, 3000, 6000] }],
  ['rpa', { admin_workload: [1000, 2500, 5000] }],
  ['cloud', { infra_cost: [500, 1200, 2500] }],
  ['ipaas', { sync_latency: [1000, 3000, 6000] }],
  ['anti_ddos', { ddos_impact: [4000, 7000, 9500] }],
  ['waf', { web_incident_risk: [3500, 6000, 9000] }],
  ['edr', { malware_risk: [3000, 5500, 8500] }],
  ['backup_dr', { data_loss: [3000, 6000, 9000] }],
  ['ngfw', { network_risk: [2000, 4500, 7500] }],
  ['soc_siem', { cyber_recovery_time: [2000, 4000, 7000] }],
] as const

// GDD §6.4, family-oriented to independently check the vendor-oriented source.
const matrix: Record<string, string[]> = {
  dms: ['viettel', 'vnpt', 'fpt', 'misa', 'vin', 'vng'],
  erp: ['viettel', 'fpt', 'misa', 'vin'],
  hrms: ['viettel', 'vnpt', 'fpt', 'misa'],
  wms: ['viettel', 'vnpt', 'fpt', 'vin'],
  tms: ['viettel', 'vnpt', 'vin'],
  crm: ['vnpt', 'fpt', 'misa', 'vng'],
  camera_ai: ['viettel', 'vnpt', 'vin'],
  scm: ['viettel', 'vnpt', 'fpt', 'vin'],
  dwh: ['viettel', 'vnpt', 'fpt', 'cmc', 'vng'],
  bi: ['vnpt', 'fpt', 'cmc', 'misa', 'vng'],
  ai_forecast: ['vnpt', 'fpt', 'vng'],
  rpa: ['viettel', 'fpt', 'misa'],
  cloud: ['viettel', 'vnpt', 'fpt', 'cmc', 'vin', 'vng'],
  ipaas: ['viettel', 'vnpt', 'fpt', 'cmc', 'vng'],
  anti_ddos: ['viettel', 'cmc', 'bkav'], waf: ['viettel', 'cmc', 'bkav'],
  edr: ['viettel', 'bkav'], backup_dr: ['viettel', 'cmc', 'bkav'],
  ngfw: ['viettel', 'cmc', 'bkav'], soc_siem: ['viettel', 'cmc', 'bkav'],
}

const thresholds = [
  ['viettel', [
    [3, { it_fee: 500 }], [5, { it_fee: 1000, admin_cost: 300 }],
    [7, { it_fee: 1500, admin_cost: 500 }], [9, { it_fee: 2000, admin_cost: 800 }],
  ]],
  ['vnpt', [
    [2, { outlet_acquisition: 300 }], [4, { outlet_acquisition: 600 }],
    [6, { outlet_acquisition: 900, sales_capacity: 500 }], [8, { outlet_acquisition: 1200, sales_capacity: 1000 }],
  ]],
  ['fpt', [
    [2, { forecast_error: 500 }], [4, { forecast_error: 1000, admin_workload: 500 }],
    [6, { forecast_error: 2000, admin_workload: 1000 }], [8, { forecast_error: 3000, admin_workload: 1500 }],
  ]],
  ['cmc', [
    [2, { infra_cost: 1000 }], [3, { infra_cost: 1500, infra_recovery_time: 1500 }],
    [5, { infra_cost: 2000, infra_recovery_time: 3000 }],
  ]],
  ['misa', [
    [2, { admin_cost: 500 }], [3, { admin_cost: 1000, receivable_collection_time: 500 }],
    [4, { admin_cost: 1500, receivable_collection_time: 1000 }],
  ]],
  ['vin', [
    [2, { facility_expansion_cost: 500 }], [4, { facility_expansion_cost: 1000, pick_capacity: 500 }],
    [6, { facility_expansion_cost: 1500, pick_capacity: 1000 }],
  ]],
  ['bkav', [
    [2, { residual_cyber_loss: 1000 }], [3, { residual_cyber_loss: 2000 }],
    [4, { residual_cyber_loss: 3000, cyber_recovery_time: 1500 }],
    [5, { residual_cyber_loss: 4000, cyber_recovery_time: 2500 }],
  ]],
  ['vng', [
    [2, { retention: 200 }], [3, { retention: 400, marketing_efficiency: 500 }],
    [5, { retention: 700, marketing_efficiency: 1000 }],
  ]],
] as const

const scopesAndCaps: Record<TechEffect['metric'], [TechEffect['scope'], number]> = {
  process_loss: ['process_loss', 7500], pick_capacity: ['warehouse_pick', 6000],
  transport_cost: ['variable_freight', 4500], retention: ['repeat_customers', 9500],
  theft_loss: ['theft_loss', 8500], supplier_delay_risk: ['supplier_orders', 10000],
  cross_app_history: ['observed_history', 52], diagnosis: ['observed_data', 3],
  forecast_error: ['forecast_residual', 10000], admin_workload: ['admin_workload', 10000],
  infra_cost: ['digital_infrastructure', 4500], sync_latency: ['data_sync', 10000],
  ddos_impact: ['digital_orders', 9700], web_incident_risk: ['web', 9500],
  malware_risk: ['endpoint', 9500], data_loss: ['data', 10000], network_risk: ['network', 9500],
  cyber_recovery_time: ['cyber_incidents', 8500], it_fee: ['recurring_it', 4500],
  admin_cost: ['variable_admin', 4500], outlet_acquisition: ['prospective_outlets', 8500],
  sales_capacity: ['sales', 6000], infra_recovery_time: ['ordinary_infra_incidents', 8500],
  receivable_collection_time: ['controllable_collection_delay', 10000],
  facility_expansion_cost: ['facility_investment', 4500], residual_cyber_loss: ['countered_cyber_loss', 9700],
  marketing_efficiency: ['marketing_prospects', 10000],
}

const emptyPrerequisites = { equippedFamilyIds: [], minHistoryWeeks: 0, minPaidActiveApps: 0 }

// T388 B-8 grid 4 (Kaggle 4f0c5b6): pin each scaled family in both adopted catalogues.
it.each([
  ['anti_ddos', 1_250_000, [18_750, 37_500, 75_000]],
  ['waf', 1_250_000, [18_750, 37_500, 75_000]],
  ['edr', 2_500_000, [25_000, 50_000, 100_000]],
  ['backup_dr', 2_500_000, [25_000, 50_000, 100_000]],
  ['ngfw', 2_500_000, [25_000, 50_000, 100_000]],
  ['soc_siem', 2_500_000, [25_000, 50_000, 100_000]],
] as const)('ERROR T388 security economics %s', (id, price, fees) => {
  for (const tech of [betaTech, betaTechT367]) {
    const family = tech.families.find(row => row.id === id)!
    expect([family.basePriceVnd, family.stars.map(star => star.weeklyFeeVnd)]).toEqual([price, fees])
  }
})

it('ERROR T394 CRM economics: adopts T367 prices and preserves baseline effects', () => {
  const baseline = betaTechBaseline.families.find(row => row.id === 'crm')!
  for (const tech of [betaTech, betaTechT367]) {
    const family = tech.families.find(row => row.id === 'crm')!
    expect([family.basePriceVnd, family.stars.map(star => star.weeklyFeeVnd)])
      .toEqual([1_500_000, [30_000, 60_000, 120_000]])
    expect({ ...family, basePriceVnd: baseline.basePriceVnd, stars: family.stars.map((star, index) => ({
      ...star, weeklyFeeVnd: baseline.stars[index]!.weeklyFeeVnd,
    })) }).toEqual(baseline)
  }
})

describe('T345 adopted technology economics and availability', () => {
  it('ERROR T345 schedule seed=1 week=9: opts only full Beta into earlier high-tier availability', () => {
    expect(betaTech.shopTierWeightsByWeek).toEqual([
      { fromWeek: 1, weightsBps: [7500, 2500, 0, 0] },
      { fromWeek: 5, weightsBps: [5500, 3500, 10_000, 0] },
      { fromWeek: 9, weightsBps: [5500, 3500, 10_000, 5000] },
      { fromWeek: 13, weightsBps: [3500, 4000, 10_000, 5000] },
      { fromWeek: 26, weightsBps: [2000, 3500, 10_000, 5000] },
    ])
    for (const band of betaTech.shopTierWeightsByWeek!) {
      expect(band.weightsBps.slice(0, 2)).toEqual(betaTech.rules.tierWeightsByWeek
        .findLast(row => row.fromWeek <= band.fromWeek)!.weightsBps.slice(0, 2))
    }
    expect(betaTechS3).not.toHaveProperty('shopTierWeightsByWeek')
    expect(betaTechBaseline).not.toHaveProperty('shopTierWeightsByWeek')
  })
  it('ERROR T345 prices and upkeep seed=1 week=10: adopts T342 costs while preserving the comparison baseline', () => {
    expect(TechContentSchema.parse(betaTech)).toEqual(betaTech)
    const expected = [
      ['scm', 20_000_000, [350_000, 700_000, 1_400_000]],
      ['dwh', 20_000_000, [350_000, 700_000, 1_400_000]],
      ['ai_forecast', 25_000_000, [500_000, 1_000_000, 2_000_000]],
      ['rpa', 20_000_000, [300_000, 600_000, 1_200_000]],
      ['ipaas', 20_000_000, [300_000, 600_000, 1_200_000]],
      // T388 B-8 grid 4 (Kaggle 4f0c5b6): SOC/SIEM also uses scaled adopted economics.
      ['soc_siem', 2_500_000, [25_000, 50_000, 100_000]],
    ] as const
    for (const [id, price, fees] of expected) {
      const family = betaTech.families.find(row => row.id === id)!
      const legacy = betaTechBaseline.families.find(row => row.id === id)!
      expect([family.basePriceVnd, family.stars.map(star => star.weeklyFeeVnd)]).toEqual([price, fees])
      expect(family.basePriceVnd).toBeLessThan(legacy.basePriceVnd)
      expect(family.stars.map(star => ({ ...star, weeklyFeeVnd: 0 })))
        .toEqual(legacy.stars.map(star => ({ ...star, weeklyFeeVnd: 0 })))
      expect({ ...family, basePriceVnd: legacy.basePriceVnd, stars: legacy.stars }).toEqual(legacy)
      expect(betaTech.rules.purchaseMultipliers.map(multiplier => multiplier * price)).toEqual([price, price * 2, price * 3])
    }
    // T394 also changes CRM economics.
    const unchanged = (row: typeof betaTech.families[number]) => row.tier <= 2 && row.kind === 'PASSIVE'
      && !['crm', 'anti_ddos', 'waf', 'edr', 'backup_dr', 'ngfw'].includes(row.id)
    expect(betaTech.families.filter(unchanged)).toEqual(betaTechBaseline.families.filter(unchanged))
    expect({ ...betaTech.rules, rerollCostVnd: betaTechBaseline.rules.rerollCostVnd }).toEqual(betaTechBaseline.rules)
    expect(betaTech.products).toEqual(betaTechBaseline.products)
    expect(betaTech.vendors).toEqual(betaTechBaseline.vendors)
    expect(loadContent('an-phu-beta').tech).toEqual(betaTech)
    expect(loadContent('an-phu-m1').tech).toBeUndefined()
  })
})

describe('T348 active-app value assumptions', () => {
  it.each([
    ['dms', 3_000_000, [40_000, 80_000, 160_000]],
    ['erp', 5_000_000, [60_000, 120_000, 240_000]],
    ['hrms', 3_000_000, [40_000, 80_000, 160_000]],
  ] as const)('ERROR T348 economics %s seed=1 week=1: reduces capital and upkeep without inventing active effects', (id, price, fees) => {
    const family = betaTech.families.find(row => row.id === id)!
    const baseline = betaTechBaseline.families.find(row => row.id === id)!
    expect([family.basePriceVnd, family.stars.map(star => star.weeklyFeeVnd)]).toEqual([price, fees])
    expect({ ...family, basePriceVnd: baseline.basePriceVnd, stars: baseline.stars }).toEqual(baseline)
    expect(family.stars.map(star => ({ ...star, weeklyFeeVnd: 0 })))
      .toEqual(baseline.stars.map(star => ({ ...star, weeklyFeeVnd: 0 })))
    expect(betaTech.rules.purchaseMultipliers.map(multiplier => multiplier * price)).toEqual([price, 2 * price, 3 * price])
    expect(price * betaTech.rules.directFirstActivePriceBps / 10_000).toBe(id === 'erp' ? 6_250_000 : 3_750_000)
  })

  it('ERROR T348 no free inactive effects seed=1 week=52: preserves every passive coefficient and low-tier passive cost', () => {
    for (const family of betaTech.families) {
      if (family.kind !== 'PASSIVE') continue
      const baseline = betaTechBaseline.families.find(row => row.id === family.id)!
      if (baseline.kind !== 'PASSIVE') throw new Error(`ERROR T348 passive kind seed=1 week=52 family=${family.id}`)
      expect(family.stars.map(star => star.effects)).toEqual(baseline.stars.map(star => star.effects))
      // T394 also changes CRM economics.
      if (family.tier <= 2 && !['crm', 'anti_ddos', 'waf', 'edr', 'backup_dr', 'ngfw'].includes(family.id)) expect(family).toEqual(baseline)
      expect(family.basePriceVnd).toBeGreaterThan(0)
      expect(family.stars.every(star => star.weeklyFeeVnd > 0)).toBe(true)
    }
  })

  it('ERROR T348 S3 replay seed=1 week=1: retains historical S3 family economics', () => {
    expect(S3_FAMILIES).toEqual(betaTechBaseline.families.filter(row => ['dms', 'erp', 'hrms', 'wms', 'tms'].includes(row.id)))
    expect(betaTechS3.families).toEqual(S3_FAMILIES)
    expect(betaTechS3.families[0]).not.toEqual(betaTech.families[0])
  })
})

describe('T370 content-priced rerolls', () => {
  // T388 B-8 grid 4 (Kaggle 4f0c5b6): the former median is now the adopted fixed consultant fee.
  it('ERROR T370 reroll economics: retains other shop rules and historical fees', () => {
    expect(betaTechT367.rules.rerollCostVnd).toBe(175_000)
    expect(loadContent('an-phu-beta').tech!.rules.rerollCostVnd).toBe(175_000)
    expect(betaTechT367.rules).toEqual(betaTech.rules)
    for (const tech of [betaTechBaseline, betaTechS3]) {
      expect(tech.rules.rerollCostVnd).toBe(5_000_000)
      expect(tech.rules.maxRerollsPerWeek).toBe(3)
    }
  })
  // T388/T389 content
  it.each([
    ['an-phu-beta', '27b38b79700e5c82ad3ac5f4beaefe427277a419b2624977d77f943037387446'],
    ['an-phu-m1', '19f2d07091a5ada4fa4e27227cddc2bc9efd462c6e2cc2ece8361d1258075bf5'],
  ])('ERROR T370 registered checksum %s: preserves every serialized content byte', (version, checksum) => {
    expect(createHash('sha256').update(JSON.stringify(loadContent(version))).digest('hex')).toBe(checksum)
  })
  it.each([
    ['baseline', betaTechBaseline, '017e1cb771b684aed9846c56e0cd0b35436906a4ae7137249e700c748a9a310a'],
    ['S3', betaTechS3, '499d43a23879dce67cb1bbd16e40f786279a8104e5869b286572027cea2bca60'],
  ] as const)('ERROR T370 historical checksum %s: preserves every serialized tech byte', (_profile, tech, checksum) => {
    expect(createHash('sha256').update(JSON.stringify(tech)).digest('hex')).toBe(checksum)
  })
})

describe('T367 opt-in live-passive economics, to measure', () => {
  it.each([
    ['wms', 2_000_000, [50_000, 100_000, 200_000]],
    ['tms', 500_000, [40_000, 80_000, 160_000]],
    ['crm', 1_500_000, [30_000, 60_000, 120_000]],
    ['camera_ai', 500_000, [10_000, 20_000, 40_000]],
    ['rpa', 100_000, [5_000, 10_000, 20_000]],
  ] as const)('ERROR T367 economics %s seed=1 week=1: pins paid prices, fees and the unchanged upgrade ladder', (id, price, fees) => {
    const family = betaTechT367.families.find(row => row.id === id)!
    const historical = betaTech.families.find(row => row.id === id)!
    expect([family.basePriceVnd, family.stars.map(star => star.weeklyFeeVnd)]).toEqual([price, fees])
    expect({ ...family, basePriceVnd: historical.basePriceVnd, stars: family.stars.map((star, index) => ({
      ...star, weeklyFeeVnd: historical.stars[index]!.weeklyFeeVnd,
    })) }).toEqual(historical)
    expect(betaTechT367.rules.purchaseMultipliers.map(multiplier => multiplier * price)).toEqual([price, 2 * price, 3 * price])
    expect(fees.every(fee => Number.isSafeInteger(fee) && fee > 0)).toBe(true)
  })

  it('ERROR T367 boundary seed=1 week=1: validates the candidate without registering it or mutating historical content', () => {
    expect(TechContentSchema.parse(betaTechT367)).toEqual(betaTechT367)
    const current = loadContent('an-phu-beta')
    expect(ContentSchema.parse({ ...current, tech: betaTechT367 }).tech).toEqual(betaTechT367)
    expect(current.tech).toEqual(betaTech)
    expect(current.tech).not.toEqual(betaTechT367)
    expect(isPlayable(betaTechT367)).toBe(false)
    expect({ ...betaTechT367, families: betaTech.families, rules: betaTech.rules }).toEqual(betaTech)
    expect(betaTechT367.families.filter(family => !['wms', 'tms', 'crm', 'camera_ai', 'rpa'].includes(family.id)))
      .toEqual(betaTech.families.filter(family => !['wms', 'tms', 'crm', 'camera_ai', 'rpa'].includes(family.id)))
    expect(betaTechT367.rules).not.toBe(betaTech.rules)
    expect(betaTechT367.families[0]).not.toBe(betaTech.families[0])
    expect(betaTechBaseline).not.toHaveProperty('shopTierWeightsByWeek')
    expect(betaTechS3).not.toHaveProperty('shopTierWeightsByWeek')
    expect(betaTechS3.families).toEqual(S3_FAMILIES)
    expect(betaTechT367.rules.rerollCostVnd).toBe(175_000)
    expect(betaTechT367.rules.focusChanceBps).toBe(2500)
    expect(betaTechT367.rules.focusGuaranteeAfterMisses).toBe(3)
    expect(betaTechT367.rules.star3MinWeek).toEqual({ weeks12: 6, weeks26And52: 10 })
  })

  // Hypothetical stable eligible bases test the price rationale, not observed family ROI or engine reachability.
  it.each(['wms', 'tms', 'crm', 'camera_ai', 'rpa'] as const)(
    'ERROR T367 six-week arithmetic %s seed=1 week=7: covers purchase plus seven fees on an explicit suitable base', id => {
      const content = loadContent('an-phu-beta')
      const bases = content.techOperatingBases!
      const family = betaTechT367.families.find(row => row.id === id)!
      if (family.kind !== 'PASSIVE') throw new Error(`ERROR T367 passive ${id} seed=1 week=7`)
      const value = (metric: TechEffect['metric']) => BigInt(family.stars[0].effects.find(effect => effect.metric === metric)!.value)
      const weeklyPick = BigInt(content.startingWorkforce.warehouse * content.roles.find(role => role.role === 'warehouse')!.dailyCapacity * 7)
      expect(weeklyPick).toBe(17_500n)
      const weeklyGain = id === 'wms' ? weeklyPick * value('pick_capacity') / 10_000n * 500n
        : id === 'tms' ? weeklyPick * BigInt(content.logisticsPerPackVnd!) * value('transport_cost') / 10_000n
          : id === 'crm' ? 15_000_000n * value('retention') / 10_000n
            : id === 'camera_ai' ? 250_000_000n * BigInt(bases.weeklyWarehouseTheftBps) * value('theft_loss') / 100_000_000n
              : 50n * BigInt(bases.adminMinutesPerOrder * bases.variableAdminVndPerMinute) * value('admin_workload') / 10_000n
      const sixWeekCost = BigInt(family.basePriceVnd) + 7n * BigInt(family.stars[0].weeklyFeeVnd)
      expect(6n * weeklyGain).toBeGreaterThan(sixWeekCost)
      const historical = (id === 'crm' ? betaTechBaseline : betaTech).families.find(row => row.id === id)!
      expect(6n * weeklyGain).toBeLessThan(BigInt(historical.basePriceVnd) + 7n * BigInt(historical.stars[0].weeklyFeeVnd))
    },
  )

  it('ERROR T367 TMS upgrade arithmetic seed=1 week=35: lowers the cash ladder without claiming a measured purchase week', () => {
    const family = betaTechT367.families.find(row => row.id === 'tms')!
    if (family.kind !== 'PASSIVE') throw new Error('ERROR T367 TMS passive seed=1 week=35')
    expect(family.basePriceVnd * 6).toBe(3_000_000)
    for (const target of [2, 3] as const) {
      const next = family.stars[target - 1]!, current = family.stars[target - 2]!
      const delta = next.effects[0]!.value - current.effects[0]!.value
      const weeklyGain = 17_500n * 100n * BigInt(delta) / 10_000n
      const marginalFee = BigInt(next.weeklyFeeVnd - current.weeklyFeeVnd)
      expect((weeklyGain - marginalFee) * 17n).toBeGreaterThan(BigInt(target * family.basePriceVnd))
    }
  })
})

describe('T226 full Beta technology catalogue', () => {
  it('parses both profiles and covers exactly 20 families / 8 vendors / 76 SKUs / 28 thresholds', () => {
    for (const content of [betaTech, betaTechS3]) {
      expect(TechContentSchema.parse(content), `ERROR T226 parse ${content.profile}`).toEqual(content)
    }
    expect(betaTech.families.map(f => f.id), 'ERROR T226 family coverage').toEqual(TechFamilyIdSchema.options)
    expect(betaTech.vendors.map(v => v.id), 'ERROR T226 vendor coverage').toEqual(TechVendorIdSchema.options)
    expect(betaTech.products, 'ERROR T226 product count').toHaveLength(76)
    expect(betaTech.vendors.flatMap(v => v.thresholds), 'ERROR T226 threshold count').toHaveLength(28)
    expect(betaTech.families.reduce((count, f) => count + f.stars.length, 0), 'ERROR T226 star count').toBe(60)
  })

  it.each(economics)('%s retains all sourced prices, fees and rarity', (id, tier, price, fees) => {
    const family = betaTechBaseline.families.find(f => f.id === id)!
    expect([family.tier, family.basePriceVnd, family.stars.map(s => s.weeklyFeeVnd)], `ERROR T226 economics ${id}`)
      .toEqual([tier, price, fees])
    expect(betaTech.rules.purchaseMultipliers.map(multiplier => multiplier * family.basePriceVnd), `ERROR T226 prices ${id}`)
      .toEqual([price, 2 * price, 3 * price])
  })

  it.each(passiveVectors)('%s retains every source star coefficient without adding earlier stars', (id, vectors) => {
    const family = betaTech.families.find(f => f.id === id)!
    expect(family.kind, `ERROR T226 passive ${id}`).toBe('PASSIVE')
    if (family.kind !== 'PASSIVE') return
    family.stars.forEach((star, index) => {
      expect(Object.fromEntries(star.effects.map(e => [e.metric, e.value])), `ERROR T226 effects ${id} star=${index + 1}`)
        .toEqual(Object.fromEntries(Object.entries(vectors).map(([metric, values]) => [metric, values[index]])))
    })
    expect(family.applicability, `ERROR T226 applicability ${id}`)
      .toEqual(family.stars[0].effects.map(e => e.scope))
  })

  it('keeps the 42 paid ACTIVE unlocks separate from free survival permissions', () => {
    const active = betaTech.families.filter(f => f.kind === 'ACTIVE')
    expect(active.map(f => f.id), 'ERROR T226 active families').toEqual(['dms', 'erp', 'hrms'])
    for (const family of active) {
      expect(family.stars.map(s => s.features.length), `ERROR T226 feature tiers ${family.id}`).toEqual([4, 5, 5])
      const features = family.stars.flatMap(s => s.features)
      expect(new Set(features).size, `ERROR T226 unique features ${family.id}`).toBe(14)
      expect(features.some(f => ['dms.basic', 'erp.manual', 'hrms.manual'].includes(f)), `ERROR T226 free features ${family.id}`).toBe(false)
    }
  })

  it('matches every cell of the source matrix, not just its total', () => {
    for (const [familyId, vendorIds] of Object.entries(matrix)) {
      const products = betaTech.products.filter(p => p.familyId === familyId)
      expect(products.map(p => p.vendorId).sort(), `ERROR T226 matrix ${familyId}`).toEqual([...vendorIds].sort())
      for (const product of products) {
        expect(product.id, `ERROR T226 product id ${product.id}`).toBe(`${product.vendorId}_${familyId}`)
        const vendor = betaTech.vendors.find(v => v.id === product.vendorId)!
        const family = betaTech.families.find(f => f.id === product.familyId)!
        expect(product.publicName, `ERROR T226 product label ${product.id}`).toBe(`${vendor.publicName} ${family.name}`)
      }
    }
    expect(betaTech.vendors.map(v => betaTech.products.filter(p => p.vendorId === v.id).length), 'ERROR T226 vendor sizes')
      .toEqual([17, 12, 12, 9, 6, 7, 6, 7])
  })

  it.each(thresholds)('%s retains every full-Beta milestone and its total effects', (id, expected) => {
    const vendor = betaTech.vendors.find(v => v.id === id)!
    expect(vendor.thresholds.map(t => [t.count, Object.fromEntries(t.effects.map(e => [e.metric, e.value]))]), `ERROR T226 thresholds ${id}`)
      .toEqual(expected)
    expect(vendor.thresholds.every(t => t.enabled), `ERROR T226 enabled thresholds ${id}`).toBe(true)
  })

  it('uses exact scopes, caps, operations and prerequisites on every family and vendor effect', () => {
    for (const family of betaTech.families) {
      const requires = family.id === 'ai_forecast'
        ? { ...emptyPrerequisites, equippedFamilyIds: ['dwh'], minHistoryWeeks: 4 }
        : family.id === 'ipaas' ? { ...emptyPrerequisites, minPaidActiveApps: 2 } : emptyPrerequisites
      expect(family.requires, `ERROR T226 family prerequisites ${family.id}`).toEqual(requires)
      if (family.kind === 'PASSIVE') {
        for (const star of family.stars) for (const e of star.effects) {
          expect(e.requires, `ERROR T226 effect prerequisites ${family.id}`).toEqual(requires)
        }
      }
    }
    for (const vendor of betaTech.vendors) for (const tier of vendor.thresholds) for (const e of tier.effects) {
      const requires = e.metric === 'forecast_error'
        ? { ...emptyPrerequisites, equippedFamilyIds: ['dwh', 'ai_forecast'], minHistoryWeeks: 4 } : emptyPrerequisites
      expect(e.requires, `ERROR T226 synergy prerequisites ${vendor.id} ${tier.count}`).toEqual(requires)
    }
    const effects = [
      ...betaTech.families.flatMap(f => f.kind === 'PASSIVE' ? f.stars.flatMap(s => s.effects) : []),
      ...betaTech.vendors.flatMap(v => v.thresholds.flatMap(t => t.effects)),
    ]
    expect(new Set(effects.map(e => e.metric)).size, 'ERROR T226 metric coverage').toBe(27)
    for (const e of effects) {
      expect([e.scope, e.cap], `ERROR T226 scope cap ${e.source} ${e.metric}`).toEqual(scopesAndCaps[e.metric])
      const operation = e.metric === 'cross_app_history' ? 'SET_WEEKS' : e.metric === 'diagnosis' ? 'SET_LEVEL'
        : ['pick_capacity', 'retention', 'outlet_acquisition', 'sales_capacity', 'marketing_efficiency'].includes(e.metric)
          ? 'ADD_BPS' : 'REDUCE_REMAINDER_BPS'
      expect(e.operation, `ERROR T226 operation ${e.metric}`).toBe(operation)
      expect(e.source, `ERROR T226 provenance ${e.metric}`).toMatch(/GDD §(?:5\.2|6\.3).*§15/)
    }
  })

  it('filters S3 with historical economics and only the source slice milestones enabled', () => {
    expect(S3_FAMILIES.map(f => f.id), 'ERROR T226 S3 family subset').toEqual(['dms', 'erp', 'hrms', 'wms', 'tms'])
    expect(betaTechS3.families, 'ERROR T226 S3 family rows').toEqual(S3_FAMILIES)
    expect(betaTechS3.vendors.map(v => v.id), 'ERROR T226 S3 vendors').toEqual(['viettel', 'vnpt', 'misa'])
    expect(betaTechS3.products.map(p => p.id), 'ERROR T226 S3 products').toEqual(betaTech.products.filter(p =>
      ['dms', 'erp', 'hrms', 'wms', 'tms'].includes(p.familyId) && ['viettel', 'vnpt', 'misa'].includes(p.vendorId)).map(p => p.id))
    expect(betaTechS3.products, 'ERROR T226 S3 SKU count').toHaveLength(12)
    // T388 B-8 grid 4 (Kaggle 4f0c5b6): S3 retains its historical consultant fee.
    expect(betaTechS3.rules, 'ERROR T226 S3 rules').toEqual(betaTechBaseline.rules)
    for (const vendor of betaTechS3.vendors) {
      const full = betaTech.vendors.find(v => v.id === vendor.id)!
      expect(vendor.thresholds.map(t => ({ ...t, enabled: true })), `ERROR T226 S3 thresholds ${vendor.id}`).toEqual(full.thresholds)
      expect(vendor.thresholds.filter(t => t.enabled).map(t => t.count), `ERROR T226 S3 enabled ${vendor.id}`)
        .toEqual([vendor.id === 'viettel' ? 3 : 2])
    }
    expect(betaTech.families.every(f => f.enabled) && betaTech.vendors.every(v => v.enabled)
      && betaTech.products.every(p => p.enabled), 'ERROR T226 full Beta enablement').toBe(true)
  })

  it('never leaks real vendor names into any player-facing name field', () => {
    const realNames = /viettel|vnpt|fpt|cmc|misa|vingroup|vin|bkav|vng/i
    for (const content of [betaTech, betaTechS3]) {
      const names = [...content.families.map(f => f.name), ...content.vendors.map(v => v.publicName), ...content.products.map(p => p.publicName)]
      for (const name of names) expect(name, `ERROR T226 public name ${name}`).not.toMatch(realNames)
    }
    expect(new Set(betaTech.vendors.map(v => v.publicName)).size, 'ERROR T226 distinct aliases').toBe(8)
  })

  it('keeps missing operational numbers explicit and rejects both drafts as playable', () => {
    expect(Object.keys(techToMeasure).length, 'ERROR T226 measurement register').toBeGreaterThan(0)
    for (const [field, value] of Object.entries(techToMeasure)) expect(value, `ERROR T226 unresolved ${field}`).toBe('to measure')
    expect(isPlayable(betaTech), 'ERROR T226 Beta readiness').toBe(false)
    expect(isPlayable(betaTechS3), 'ERROR T226 S3 readiness').toBe(false)
    expect(isPlayable(null), 'ERROR T226 malformed readiness').toBe(false)
    expect(isPlayable({ ...betaTech, profile: 'LATER' }), 'ERROR T226 invalid readiness').toBe(false)
  })

  it('rejects invalid money, star vectors, effect caps and missing Beta products at the boundary', () => {
    const mutations = [
      (c: typeof betaTech) => { c.families[0]!.basePriceVnd = Number.MAX_SAFE_INTEGER },
      (c: typeof betaTech) => { c.families[0]!.stars[0].weeklyFeeVnd = 0.5 },
      (c: typeof betaTech) => { c.families[0]!.stars.pop() },
      (c: typeof betaTech) => { const f = c.families.find(f => f.id === 'wms')!; if (f.kind === 'PASSIVE') f.stars[0].effects[0]!.cap = 1000 },
      (c: typeof betaTech) => { c.products.pop() },
    ]
    mutations.forEach((mutate, index) => {
      const content = structuredClone(betaTech)
      mutate(content)
      expect(TechContentSchema.safeParse(content).success, `ERROR T226 invalid catalogue case=${index}`).toBe(false)
    })
  })
})
