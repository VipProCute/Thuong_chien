import type { DmsState, ErpState, HrmsState } from '../src/operations.ts'

export const fixtureDmsState: DmsState = {
  companyId: 'company_player',
  salesAssignments: [{ regionId: 'region_a', headcount: 2 }, { regionId: 'region_b', headcount: 1 }],
  discounts: [{ outletId: 'outlet_a', skuId: 'sku_a', discountBps: 500 }, { outletId: 'outlet_b', skuId: 'sku_a', discountBps: 0 }],
  expansions: [
    { id: 'expand_a', regionId: 'region_a', outletIds: ['outlet_c', 'outlet_d'], costVnd: 1000, requiredSales: 1,
      leadTimeDays: 7, committedDay: 1, readyDay: 8, completedDay: 8 },
    { id: 'expand_b', regionId: 'region_b', outletIds: ['outlet_e'], costVnd: 1000, requiredSales: 1,
      leadTimeDays: 7, committedDay: 8, readyDay: 15, completedDay: null, automated: true },
  ],
  regionPrices: [{ regionId: 'region_a', skuId: 'sku_a', priceVnd: 10_000 }, { regionId: 'region_b', skuId: 'sku_a', priceVnd: 11_000 }],
  targetSegment: 'BALANCED',
  creditPolicies: [{ outletId: 'outlet_a', creditLimitVnd: 100_000 }, { outletId: 'outlet_b', creditLimitVnd: 0 }],
  campaigns: [
    { id: 'campaign_a', txId: 'campaign_tx_a', kind: 'PROMOTION', regionId: 'region_a', skuId: 'sku_a', segment: null,
      costVnd: 1000, dailyProspects: 10, durationDays: 7, committedDay: 1, endDay: 8 },
    { id: 'campaign_b', txId: 'campaign_tx_b', kind: 'MARKETING', regionId: 'region_a', skuId: 'sku_a', segment: 'PREMIUM',
      costVnd: 2000, dailyProspects: 20, durationDays: 7, committedDay: 8, endDay: 15 },
  ],
  segmentPrices: [
    { regionId: 'region_a', skuId: 'sku_a', segment: 'BUDGET', priceVnd: 9000 },
    { regionId: 'region_a', skuId: 'sku_a', segment: 'PREMIUM', priceVnd: 12_000 },
  ],
  competitorRules: [
    { regionId: 'region_a', skuId: 'sku_a', enabled: false, priceBps: 9900, minPriceVnd: 8000, maxPriceVnd: 12_000, rivalCompanyId: 'company_rival' },
    { regionId: 'region_b', skuId: 'sku_a', enabled: true, priceBps: 10_000, minPriceVnd: 8000, maxPriceVnd: 12_000, rivalCompanyId: 'company_rival' },
  ],
  autoPrices: [
    { regionId: 'region_a', skuId: 'sku_a', enabled: false, priceBps: 11_000, minPriceVnd: 8000, maxPriceVnd: 12_000 },
    { regionId: 'region_b', skuId: 'sku_a', enabled: true, priceBps: 10_000, minPriceVnd: 8000, maxPriceVnd: 12_000 },
  ],
  autoExpand: { enabled: false, regionIds: ['region_a', 'region_b'], budgetVnd: 10_000 },
  exclusives: [
    { id: 'exclusive_a', txId: 'exclusive_tx_a', outletId: 'outlet_a', skuId: 'sku_a', costVnd: 1000, durationDays: 7,
      companyId: 'company_player', committedDay: 1, endDay: 8 },
    { id: 'exclusive_b', txId: 'exclusive_tx_b', outletId: 'outlet_b', skuId: 'sku_a', costVnd: 1000, durationDays: 7,
      companyId: 'company_player', committedDay: 8, endDay: 15 },
  ],
}

export const fixtureErpState: ErpState = {
  companyId: 'company_player',
  budget: { companyId: 'company_player', departments: [
    { departmentId: 'dept_a', limitVnd: 10_000, reservedVnd: 1000 }, { departmentId: 'dept_b', limitVnd: 20_000, reservedVnd: 0 },
  ] },
  policies: {
    autoPo: { enabled: false, supplierId: 'supplier_a', paymentTermDays: 14, minQty: 10, targetQty: 100, maxSpendVnd: 100_000 },
    investmentPlan: { enabled: false, maxSpendVnd: 100_000, schedule: [
      { assetId: 'asset_a', offerId: 'offer_a', txId: 'investment_a', day: 8 },
      { assetId: 'asset_b', offerId: 'offer_b', txId: 'investment_b', day: 15 },
    ] },
    cashFloor: { enabled: false, minimumVnd: 1000 },
    autoBudget: { enabled: false, shares: [{ departmentId: 'dept_a', shareBps: 4000 }, { departmentId: 'dept_b', shareBps: 6000 }] },
  },
  assets: [
    { id: 'asset_a', companyId: 'company_player', offerId: 'offer_a', purchasedDay: 8, costVnd: 10_000, warehouseCapacityUnits: 100 },
    { id: 'asset_b', companyId: 'company_player', offerId: 'offer_b', purchasedDay: 15, costVnd: 20_000, warehouseCapacityUnits: 200 },
  ],
}

export const fixtureHrmsState: HrmsState = {
  companyId: 'company_player',
  groups: [
    { regionId: 'region_a', role: 'sales', headcount: 2, weeklyWageVnd: 1000, effectiveDay: 1, payrollFromDay: 1 },
    { regionId: 'region_a', role: 'sales', headcount: 1, weeklyWageVnd: 2000, effectiveDay: 1, payrollFromDay: 1,
      expertProfileId: 'expert_a', capacityBonusBps: 500,
      manager: { effectiveDay: 8, weeklyAllowanceVnd: 500, teamCapacityBonusBps: 300 },
      training: { startDay: 8, endDay: 15, capacityBonusBps: 200 } },
    { regionId: 'region_a', role: 'admin', headcount: 1, weeklyWageVnd: 3000, effectiveDay: 8, payrollFromDay: 8,
      executiveProfileId: 'executive_a', capacityBonusBps: 100 },
  ],
  wagePolicies: [{ regionId: 'region_a', role: 'admin', weeklyVnd: 3000 }, { regionId: 'region_a', role: 'sales', weeklyVnd: 2000 }],
  advanced: {
    policies: [
      { kind: 'KPI', regionId: 'region_a', role: 'sales', ruleId: 'kpi_a', effectiveDay: 8 },
      { kind: 'RETENTION', regionId: 'region_a', role: 'sales', ruleId: 'retention_a', effectiveDay: 8 },
    ],
    churnRemainders: [{ regionId: 'region_a', role: 'admin', remainder: 10 }, { regionId: 'region_a', role: 'sales', remainder: 9999 }],
    lastSettledWeek: 2,
  },
  leadership: {
    budgets: [{ effectiveDay: 8, weeklyVnd: 10_000 }, { effectiveDay: 15, weeklyVnd: null }],
    autoHire: [
      { regionId: 'region_a', role: 'sales', effectiveDay: 8, policy: { targetHeadcount: 5, maxHiresPerWeek: 1, executiveTitle: 'CCO' } },
      { regionId: 'region_a', role: 'sales', effectiveDay: 15, policy: null },
    ],
    allocations: [
      { role: 'sales', effectiveDay: 8, policy: { targets: [{ regionId: 'region_a', targetHeadcount: 3 }, { regionId: 'region_b', targetHeadcount: 2 }],
        maxTransfersPerWeek: 1, executiveTitle: null } },
      { role: 'sales', effectiveDay: 15, policy: null },
    ],
    delegations: [
      { title: 'CCO', effectiveDay: 8, scope: { regionIds: ['region_a', 'region_b'], roles: ['admin', 'sales'],
        actions: ['HIRE', 'TRANSFER_STAFF'], maxWeeklySpendVnd: 5000 } },
      { title: 'CCO', effectiveDay: 15, scope: null },
    ],
    lastAutomatedWeek: 2,
  },
}
