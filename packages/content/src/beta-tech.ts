import { TechContentSchema, type TechContent, type TechEffect, type TechFamily, type TechVendor } from '@tc/contracts'

const none: TechEffect['requires'] = { equippedFamilyIds: [], minHistoryWeeks: 0, minPaidActiveApps: 0 }
const forecast: TechEffect['requires'] = { ...none, equippedFamilyIds: ['dwh'], minHistoryWeeks: 4 }
const integration: TechEffect['requires'] = { ...none, minPaidActiveApps: 2 }

// 10000 is the mathematical bound where the GDD supplies no narrower metric cap.
const metrics = {
  process_loss: ['process_loss', 'REDUCE_REMAINDER_BPS', 7500],
  pick_capacity: ['warehouse_pick', 'ADD_BPS', 6000],
  transport_cost: ['variable_freight', 'REDUCE_REMAINDER_BPS', 4500],
  retention: ['repeat_customers', 'ADD_BPS', 9500],
  theft_loss: ['theft_loss', 'REDUCE_REMAINDER_BPS', 8500],
  supplier_delay_risk: ['supplier_orders', 'REDUCE_REMAINDER_BPS', 10000],
  cross_app_history: ['observed_history', 'SET_WEEKS', 52],
  diagnosis: ['observed_data', 'SET_LEVEL', 3],
  forecast_error: ['forecast_residual', 'REDUCE_REMAINDER_BPS', 10000],
  admin_workload: ['admin_workload', 'REDUCE_REMAINDER_BPS', 10000],
  infra_cost: ['digital_infrastructure', 'REDUCE_REMAINDER_BPS', 4500],
  sync_latency: ['data_sync', 'REDUCE_REMAINDER_BPS', 10000],
  ddos_impact: ['digital_orders', 'REDUCE_REMAINDER_BPS', 9700],
  web_incident_risk: ['web', 'REDUCE_REMAINDER_BPS', 9500],
  malware_risk: ['endpoint', 'REDUCE_REMAINDER_BPS', 9500],
  data_loss: ['data', 'REDUCE_REMAINDER_BPS', 10000],
  network_risk: ['network', 'REDUCE_REMAINDER_BPS', 9500],
  cyber_recovery_time: ['cyber_incidents', 'REDUCE_REMAINDER_BPS', 8500],
  it_fee: ['recurring_it', 'REDUCE_REMAINDER_BPS', 4500],
  admin_cost: ['variable_admin', 'REDUCE_REMAINDER_BPS', 4500],
  outlet_acquisition: ['prospective_outlets', 'ADD_BPS', 8500],
  sales_capacity: ['sales', 'ADD_BPS', 6000],
  infra_recovery_time: ['ordinary_infra_incidents', 'REDUCE_REMAINDER_BPS', 8500],
  receivable_collection_time: ['controllable_collection_delay', 'REDUCE_REMAINDER_BPS', 10000],
  facility_expansion_cost: ['facility_investment', 'REDUCE_REMAINDER_BPS', 4500],
  residual_cyber_loss: ['countered_cyber_loss', 'REDUCE_REMAINDER_BPS', 9700],
  marketing_efficiency: ['marketing_prospects', 'ADD_BPS', 10000],
} satisfies Record<TechEffect['metric'], [TechEffect['scope'], TechEffect['operation'], number]>

function effect(metric: TechEffect['metric'], value: number, source: string, requires = none): TechEffect {
  const [scope, operation, cap] = metrics[metric]
  return { metric, scope, operation, value, cap, requires, source }
}

type ActiveFamily = Extract<TechFamily, { kind: 'ACTIVE' }>
type PassiveFamily = Extract<TechFamily, { kind: 'PASSIVE' }>
type Triple<T> = [T, T, T]

function active(id: ActiveFamily['id'], name: string, tier: TechFamily['tier'], basePriceVnd: number,
  fees: Triple<number>, features: Triple<ActiveFamily['stars'][number]['features']>): ActiveFamily {
  return {
    id, name, kind: 'ACTIVE', tier, enabled: true, basePriceVnd, applicability: [], requires: none,
    stars: [0, 1, 2].map(i => ({ weeklyFeeVnd: fees[i]!, features: features[i]! })) as ActiveFamily['stars'],
  }
}

function passive(id: PassiveFamily['id'], name: string, tier: TechFamily['tier'], basePriceVnd: number,
  fees: Triple<number>, vectors: [TechEffect['metric'], Triple<number>][], source: string, requires = none): PassiveFamily {
  return {
    id, name, kind: 'PASSIVE', tier, enabled: true, basePriceVnd, requires,
    applicability: vectors.map(([metric]) => metrics[metric][0]),
    stars: [0, 1, 2].map(i => ({
      weeklyFeeVnd: fees[i]!, effects: vectors.map(([metric, values]) => effect(metric, values[i]!, source, requires)),
    })) as PassiveFamily['stars'],
  }
}

const families: TechFamily[] = [
  active('dms', 'DMS', 1, 15_000_000, [400_000, 800_000, 1_600_000], [
    ['dms.sku_price', 'dms.region_expand', 'dms.sales_assignment', 'dms.discount'],
    ['dms.region_price', 'dms.promotion', 'dms.segment', 'dms.marketing', 'dms.credit_policy'],
    ['dms.segment_price', 'dms.competitor_rule', 'dms.exclusive', 'dms.auto_price', 'dms.auto_expand'],
  ]),
  active('erp', 'ERP', 2, 25_000_000, [600_000, 1_200_000, 2_400_000], [
    ['erp.multi_supplier', 'erp.credit', 'erp.loan', 'erp.cost_view'],
    ['erp.long_contract', 'erp.budget', 'erp.asset_buy', 'erp.source_mix', 'erp.margin_view'],
    ['erp.auto_po', 'erp.investment_plan', 'erp.refinance', 'erp.cash_floor', 'erp.auto_budget'],
  ]),
  active('hrms', 'HRMS', 1, 15_000_000, [400_000, 800_000, 1_600_000], [
    ['hrms.role_hire', 'hrms.wage', 'hrms.transfer', 'hrms.productivity'],
    ['hrms.expert', 'hrms.kpi', 'hrms.training', 'hrms.manager', 'hrms.retention'],
    ['hrms.executive', 'hrms.auto_hire', 'hrms.budget', 'hrms.auto_allocate', 'hrms.delegate'],
  ]),
  passive('wms', 'WMS', 2, 20_000_000, [500_000, 1_000_000, 2_000_000], [
    ['process_loss', [1500, 3500, 6500]], ['pick_capacity', [500, 1200, 2500]],
  ], 'GDD §5.2 WMS; §15 families.WMS'),
  passive('tms', 'TMS', 2, 20_000_000, [500_000, 1_000_000, 2_000_000], [
    ['transport_cost', [800, 2000, 3500]],
  ], 'GDD §5.2 TMS; §15 families.TMS'),
  passive('crm', 'CRM', 1, 15_000_000, [300_000, 600_000, 1_200_000], [
    ['retention', [200, 500, 1000]],
  ], 'GDD §5.2 CRM; §15 families.CRM'),
  passive('camera_ai', 'Camera AI', 2, 20_000_000, [300_000, 600_000, 1_200_000], [
    ['theft_loss', [2000, 4500, 8000]],
  ], 'GDD §5.2 Camera AI; §15 families.Camera AI'),
  passive('scm', 'SCM', 3, 35_000_000, [700_000, 1_400_000, 2_800_000], [
    ['supplier_delay_risk', [1000, 2500, 5000]],
  ], 'GDD §5.2 SCM; §15 families.SCM'),
  passive('dwh', 'DWH', 3, 40_000_000, [700_000, 1_400_000, 2_800_000], [
    ['cross_app_history', [4, 12, 52]],
  ], 'GDD §5.2 DWH; §15 families.DWH'),
  passive('bi', 'BI', 2, 25_000_000, [500_000, 1_000_000, 2_000_000], [
    ['diagnosis', [1, 2, 3]],
  ], 'GDD §5.2 BI; §15 families.BI'),
  passive('ai_forecast', 'AI Forecast', 4, 60_000_000, [1_000_000, 2_000_000, 4_000_000], [
    ['forecast_error', [1000, 3000, 6000]],
  ], 'GDD §5.2 AI Forecast; §15 families.AI Forecast', forecast),
  passive('rpa', 'RPA', 3, 35_000_000, [600_000, 1_200_000, 2_400_000], [
    ['admin_workload', [1000, 2500, 5000]],
  ], 'GDD §5.2 RPA; §15 families.RPA'),
  passive('cloud', 'Cloud', 2, 25_000_000, [500_000, 1_000_000, 2_000_000], [
    ['infra_cost', [500, 1200, 2500]],
  ], 'GDD §5.2 Cloud; §15 families.Cloud'),
  passive('ipaas', 'iPaaS', 3, 35_000_000, [600_000, 1_200_000, 2_400_000], [
    ['sync_latency', [1000, 3000, 6000]],
  ], 'GDD §5.2 iPaaS; §15 families.iPaaS', integration),
  passive('anti_ddos', 'Anti-DDoS', 1, 10_000_000, [150_000, 300_000, 600_000], [
    ['ddos_impact', [4000, 7000, 9500]],
  ], 'GDD §5.2 Anti-DDoS; §15 families.Anti-DDoS'),
  passive('waf', 'WAF', 1, 10_000_000, [150_000, 300_000, 600_000], [
    ['web_incident_risk', [3500, 6000, 9000]],
  ], 'GDD §5.2 WAF; §15 families.WAF'),
  passive('edr', 'EDR', 2, 20_000_000, [200_000, 400_000, 800_000], [
    ['malware_risk', [3000, 5500, 8500]],
  ], 'GDD §5.2 EDR; §15 families.EDR'),
  passive('backup_dr', 'Backup/DR', 2, 20_000_000, [200_000, 400_000, 800_000], [
    ['data_loss', [3000, 6000, 9000]],
  ], 'GDD §5.2 Backup/DR; §15 families.Backup/DR'),
  passive('ngfw', 'NGFW', 2, 20_000_000, [200_000, 400_000, 800_000], [
    ['network_risk', [2000, 4500, 7500]],
  ], 'GDD §5.2 NGFW; §15 families.NGFW'),
  passive('soc_siem', 'SOC/SIEM', 3, 35_000_000, [400_000, 800_000, 1_600_000], [
    ['cyber_recovery_time', [2000, 4000, 7000]],
  ], 'GDD §5.2 SOC/SIEM; §15 families.SOC/SIEM; one combined duration, not multiple reductions'),
]

function vendor(id: TechVendor['id'], publicName: string,
  tiers: [number, [TechEffect['metric'], number][]][]): TechVendor {
  return {
    id, publicName, enabled: true,
    thresholds: tiers.map(([count, values]) => ({
      count, enabled: true,
      effects: values.map(([metric, value]) => effect(metric, value, `GDD §6.3 ${id} ${count}; §15 vendors.${id}.tiers`,
        metric === 'forecast_error' ? { ...forecast, equippedFamilyIds: ['dwh', 'ai_forecast'] } : none)),
    })),
  }
}

const vendors: TechVendor[] = [
  vendor('viettel', 'Tre Xanh', [
    [3, [['it_fee', 500]]],
    [5, [['it_fee', 1000], ['admin_cost', 300]]],
    [7, [['it_fee', 1500], ['admin_cost', 500]]],
    [9, [['it_fee', 2000], ['admin_cost', 800]]],
  ]),
  vendor('vnpt', 'Mây Biếc', [
    [2, [['outlet_acquisition', 300]]],
    [4, [['outlet_acquisition', 600]]],
    [6, [['outlet_acquisition', 900], ['sales_capacity', 500]]],
    [8, [['outlet_acquisition', 1200], ['sales_capacity', 1000]]],
  ]),
  vendor('fpt', 'Sao Khuê', [
    [2, [['forecast_error', 500]]],
    [4, [['forecast_error', 1000], ['admin_workload', 500]]],
    [6, [['forecast_error', 2000], ['admin_workload', 1000]]],
    [8, [['forecast_error', 3000], ['admin_workload', 1500]]],
  ]),
  vendor('cmc', 'Đá Tảng', [
    [2, [['infra_cost', 1000]]],
    [3, [['infra_cost', 1500], ['infra_recovery_time', 1500]]],
    [5, [['infra_cost', 2000], ['infra_recovery_time', 3000]]],
  ]),
  vendor('misa', 'Sổ Ngọc', [
    [2, [['admin_cost', 500]]],
    [3, [['admin_cost', 1000], ['receivable_collection_time', 500]]],
    [4, [['admin_cost', 1500], ['receivable_collection_time', 1000]]],
  ]),
  vendor('vin', 'Cánh Buồm', [
    [2, [['facility_expansion_cost', 500]]],
    [4, [['facility_expansion_cost', 1000], ['pick_capacity', 500]]],
    [6, [['facility_expansion_cost', 1500], ['pick_capacity', 1000]]],
  ]),
  vendor('bkav', 'Khiên Đồng', [
    [2, [['residual_cyber_loss', 1000]]],
    [3, [['residual_cyber_loss', 2000]]],
    [4, [['residual_cyber_loss', 3000], ['cyber_recovery_time', 1500]]],
    [5, [['residual_cyber_loss', 4000], ['cyber_recovery_time', 2500]]],
  ]),
  vendor('vng', 'Cầu Vồng', [
    [2, [['retention', 200]]],
    [3, [['retention', 400], ['marketing_efficiency', 500]]],
    [5, [['retention', 700], ['marketing_efficiency', 1000]]],
  ]),
]

const vendorFamilies: Record<TechVendor['id'], TechFamily['id'][]> = {
  viettel: ['dms', 'erp', 'hrms', 'wms', 'tms', 'camera_ai', 'scm', 'dwh', 'rpa', 'cloud', 'ipaas', 'anti_ddos', 'waf', 'edr', 'backup_dr', 'ngfw', 'soc_siem'],
  vnpt: ['dms', 'hrms', 'wms', 'tms', 'crm', 'camera_ai', 'scm', 'dwh', 'bi', 'ai_forecast', 'cloud', 'ipaas'],
  fpt: ['dms', 'erp', 'hrms', 'wms', 'crm', 'scm', 'dwh', 'bi', 'ai_forecast', 'rpa', 'cloud', 'ipaas'],
  cmc: ['dwh', 'bi', 'cloud', 'ipaas', 'anti_ddos', 'waf', 'backup_dr', 'ngfw', 'soc_siem'],
  misa: ['dms', 'erp', 'hrms', 'crm', 'bi', 'rpa'],
  vin: ['dms', 'erp', 'wms', 'tms', 'camera_ai', 'scm', 'cloud'],
  bkav: ['anti_ddos', 'waf', 'edr', 'backup_dr', 'ngfw', 'soc_siem'],
  vng: ['dms', 'crm', 'dwh', 'bi', 'ai_forecast', 'cloud', 'ipaas'],
}

export const betaTechBaseline: TechContent = TechContentSchema.parse({
  profile: 'BETA',
  rules: {
    starRule: 'REPURCHASE_UPGRADES', purchaseMultipliers: [1, 2, 3],
    star3MinWeek: { weeks12: 6, weeks26And52: 10 },
    benchSize: 8, sellRefundBps: 4000, oneEquippedPerFamily: true,
    capacitySlots: [4, 6, 8, 10, 12, 15],
    capacityUpgradeCostsVnd: [50_000_000, 90_000_000, 150_000_000, 230_000_000, 350_000_000],
    capacityUnlockWeeks: [5, 10, 17, 26, 36], sliceMaxSlots: 8,
    shopSlots: 5, activeSlot: 1, rerollCostVnd: 5_000_000, maxRerollsPerWeek: 3,
    lockDurationWeeks: 1, focusSlot: 5, focusChanceBps: 2500, focusGuaranteeAfterMisses: 3,
    directFirstActivePriceBps: 12500,
    tierWeightsByWeek: [
      { fromWeek: 1, weightsBps: [7500, 2500, 0, 0] },
      { fromWeek: 5, weightsBps: [5500, 3500, 1000, 0] },
      { fromWeek: 13, weightsBps: [3500, 4000, 2000, 500] },
      { fromWeek: 26, weightsBps: [2000, 3500, 3000, 1500] },
    ],
    caps: {
      costReductionBps: 4500, processLossReductionBps: 7500, theftLossReductionBps: 8500,
      capacityBonusBps: 6000, retentionBps: 9500, cyberPreventionBps: 9500,
      cyberImpactReductionBps: 9700, recoveryTimeReductionBps: 8500, outletAcquisitionBps: 8500,
    },
  },
  families, vendors,
  products: vendors.flatMap(v => vendorFamilies[v.id].map(familyId => ({
    id: `${v.id}_${familyId}`, familyId, vendorId: v.id,
    publicName: `${v.publicName} ${families.find(family => family.id === familyId)!.name}`, enabled: true,
  }))),
})

// T388 B-8 grid 4 (Kaggle 4f0c5b6): scale adopted security acquisition and upkeep to 12.5%.
const securityEconomics: Partial<Record<TechFamily['id'], [number, Triple<number>]>> = {
  anti_ddos: [1_250_000, [18_750, 37_500, 75_000]],
  waf: [1_250_000, [18_750, 37_500, 75_000]],
  edr: [2_500_000, [25_000, 50_000, 100_000]],
  backup_dr: [2_500_000, [25_000, 50_000, 100_000]],
  ngfw: [2_500_000, [25_000, 50_000, 100_000]],
  soc_siem: [2_500_000, [25_000, 50_000, 100_000]],
}

// T345 game assumptions, to measure; the baseline remains available for paired experiments.
export const betaTech: TechContent = TechContentSchema.parse({
  ...betaTechBaseline,
  // T388 B-8 grid 4 (Kaggle 4f0c5b6): adopt the 175k consultant fee.
  rules: { ...betaTechBaseline.rules, rerollCostVnd: 175_000 },
  shopTierWeightsByWeek: [
    { fromWeek: 1, weightsBps: [7500, 2500, 0, 0] },
    { fromWeek: 5, weightsBps: [5500, 3500, 10_000, 0] },
    { fromWeek: 9, weightsBps: [5500, 3500, 10_000, 5000] },
    { fromWeek: 13, weightsBps: [3500, 4000, 10_000, 5000] },
    { fromWeek: 26, weightsBps: [2000, 3500, 10_000, 5000] },
  ],
  families: betaTechBaseline.families.map(family => {
    // T388 B-8 grid 4 (Kaggle 4f0c5b6): preserve effects while adopting security economics.
    const security = securityEconomics[family.id]
    if (security) return {
      ...family, basePriceVnd: security[0],
      stars: family.stars.map((star, index) => ({ ...star, weeklyFeeVnd: security[1][index]! })),
    }
    // T394 B-2 (Actions tv14-t367-crm-8be775d): adopt measured CRM economics without changing effects.
    if (family.id === 'crm') return {
      ...family, basePriceVnd: 1_500_000,
      stars: family.stars.map((star, index) => ({ ...star, weeklyFeeVnd: [30_000, 60_000, 120_000][index]! })),
    }
    // T348 game assumptions, to measure; fixed ACTIVE unlocks have no passive magnitudes to inflate.
    if (family.kind === 'ACTIVE') return {
      ...family, basePriceVnd: family.basePriceVnd / 5,
      stars: family.stars.map(star => ({ ...star, weeklyFeeVnd: star.weeklyFeeVnd / 10 })),
    }
    return family.tier < 3 ? family : {
      ...family, basePriceVnd: family.tier === 4 ? 25_000_000 : 20_000_000,
      stars: family.stars.map(star => ({ ...star, weeklyFeeVnd: star.weeklyFeeVnd / 2 })),
    }
  }),
})

// T367 game assumptions, to measure: price live savings without inflating effects or changing historical catalogues.
const t367Economics: Partial<Record<TechFamily['id'], [number, Triple<number>]>> = {
  wms: [2_000_000, [50_000, 100_000, 200_000]],
  tms: [500_000, [40_000, 80_000, 160_000]],
  crm: [1_500_000, [30_000, 60_000, 120_000]],
  camera_ai: [500_000, [10_000, 20_000, 40_000]],
  rpa: [100_000, [5_000, 10_000, 20_000]],
}

export const betaTechT367: TechContent = TechContentSchema.parse({
  ...betaTech,
  // T370: median candidate 1★ weekly fee; search should not dwarf upkeep.
  rules: { ...betaTech.rules, rerollCostVnd: 175_000 },
  families: betaTech.families.map(family => {
    const economics = t367Economics[family.id]
    if (!economics) return family
    const [basePriceVnd, fees] = economics
    return {
      ...family, basePriceVnd,
      stars: family.stars.map((star, index) => ({ ...star, weeklyFeeVnd: fees[index]! })),
    }
  }),
})

export const S3_FAMILIES = betaTechBaseline.families.filter(family => ['dms', 'erp', 'hrms', 'wms', 'tms'].includes(family.id))

export const betaTechS3: TechContent = TechContentSchema.parse({
  // T388 B-8 grid 4 (Kaggle 4f0c5b6): retain historical S3 rules while adopting the Beta fee.
  profile: 'S3', rules: betaTechBaseline.rules, families: S3_FAMILIES,
  vendors: betaTech.vendors.filter(v => ['viettel', 'vnpt', 'misa'].includes(v.id)).map(v => ({
    ...v, thresholds: v.thresholds.map(t => ({ ...t, enabled: t.count === (v.id === 'viettel' ? 3 : 2) })),
  })),
  products: betaTech.products.filter(product => S3_FAMILIES.some(family => family.id === product.familyId)
    && ['viettel', 'vnpt', 'misa'].includes(product.vendorId)),
})

// Sidecar keeps unresolved inputs explicit without weakening the frozen strict contract.
export const techToMeasure: Record<string, 'to measure'> = {
  processLossBaselineAndWarehousePickUnits: 'to measure',
  theftLossBaseline: 'to measure',
  variableFreightBaselineAndSupplierDelayDistribution: 'to measure',
  forecastResidualModelAndObservedHistoryAvailability: 'to measure',
  retentionEligibilityAndMarketingProspectsPerVnd: 'to measure',
  adminWorkloadUnitsAndVariableAdminLedgerBucket: 'to measure',
  recurringItAndDistinctDigitalInfrastructureLedgerBuckets: 'to measure',
  syncLatencyAndOrdinaryInfrastructureRecoveryModel: 'to measure',
  controllableCollectionDelayAndFractionalCarryUnits: 'to measure',
  eligibleFacilityInvestmentAndWarehousePickBase: 'to measure',
  cyberExposureCounterAndDamageRecoveryModels: 'to measure',
  activePolicyLimitsAndBiDiagnosticCriteria: 'to measure',
  applicabilityScopeToBusinessExposureMapping: 'to measure',
}

export function isPlayable(content: unknown): boolean {
  return TechContentSchema.safeParse(content).success && !Object.values(techToMeasure).includes('to measure')
}
