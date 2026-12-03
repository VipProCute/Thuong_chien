import { vi } from 'vitest'
import { CommandSchema, ErpStateSchema, GetStateResponseSchema, PublicContentSchema, TechFeatureSchema, fixtureBetaContent, fixtureBetaMatchState } from '@tc/contracts'
import { isErpAdvancedCommand, type ErpAdvancedSync, type erpAdvancedProps } from '../../api/erp-advanced.ts'
import type { ScreenProps } from '../types.ts'

const { cohorts: _cohorts, market: _market, onlineReach: _reach, events: _events, eventRules: _eventRules, ...publicData } = fixtureBetaContent
export const erpContent = PublicContentSchema.parse({ ...publicData, tech: { ...publicData.tech!,
  families: [...publicData.tech!.families, { ...publicData.tech!.families[0], id: 'erp', name: 'ERP', stars: [
    { weeklyFeeVnd: 400_000, features: ['erp.multi_supplier', 'erp.credit', 'erp.loan', 'erp.cost_view'] },
    { weeklyFeeVnd: 800_000, features: ['erp.long_contract', 'erp.budget', 'erp.asset_buy', 'erp.source_mix', 'erp.margin_view'] },
    { weeklyFeeVnd: 1_600_000, features: ['erp.auto_po', 'erp.investment_plan', 'erp.refinance', 'erp.cash_floor', 'erp.auto_budget'] },
  ] }], products: [...publicData.tech!.products, { id: 'viettel_erp', familyId: 'erp', vendorId: 'viettel', publicName: 'Phần mềm tài chính A', enabled: true }],
} })
export const erpOwnerSlice = ErpStateSchema.parse({
  companyId: 'company_player', budget: { companyId: 'company_player', departments: [{ departmentId: 'purchasing', limitVnd: 65_000_000, reservedVnd: 12_000_000 }] },
  policies: { autoPo: { enabled: true, supplierId: 'noodle_supplier', paymentTermDays: 14, minQty: 23, targetQty: 177, maxSpendVnd: 19_000_000 },
    investmentPlan: { enabled: true, maxSpendVnd: 71_000_000, schedule: [{ assetId: 'warehouse-1', offerId: 'warehouse-offer', txId: 'warehouse-tx', day: 77 }] },
    cashFloor: { enabled: true, minimumVnd: 31_000_000 }, autoBudget: { enabled: true, shares: [{ departmentId: 'purchasing', shareBps: 10_000 }] } },
  assets: [{ id: 'warehouse-0', companyId: 'company_player', offerId: 'old-offer', purchasedDay: 7, costVnd: 29_000_000, warehouseCapacityUnits: 1700 }],
})
export const erpOperationCommands = [
  { type: 'SET_ERP_BUDGET', limits: [{ departmentId: 'purchasing', limitVnd: 65_000_000 }, { departmentId: 'sales', limitVnd: 2_000_000 }] },
  { type: 'BUY_ERP_ASSET', offerId: 'warehouse-offer' },
  { type: 'SIGN_ERP_CONTRACT', supplierId: 'noodle_supplier', skuId: 'noodle_cup', deliveries: [
    { placedDay: 64, qty: 100, paymentTermDays: 0 }, { placedDay: 71, qty: 200, paymentTermDays: 14 },
  ] },
  { type: 'SET_ERP_SOURCE_MIX', skuId: 'noodle_cup', qty: 150, sources: [{ supplierId: 'noodle_supplier', shareBps: 10_000, paymentTermDays: 14 }] },
  { type: 'SET_ERP_INVESTMENT_PLAN', enabled: true, maxSpendVnd: 71_000_000, schedule: [{ offerId: 'warehouse-offer', day: 77 }] },
  { type: 'REFINANCE_ERP_LOAN', loanId: 'loan-own', offerId: 'bank_loan', maxCashContributionVnd: 2_000_000 },
  { type: 'SET_ERP_CASH_FLOOR', enabled: true, minimumVnd: 31_000_000 },
  { type: 'SET_ERP_AUTO_BUDGET', enabled: true, shares: [{ departmentId: 'purchasing', shareBps: 8000 }, { departmentId: 'sales', shareBps: 2000 }] },
].map(command => CommandSchema.parse(command)).filter(isErpAdvancedCommand)

export function erpOwnerFixture(stars: 0 | 1 | 2 | 3 = 3) {
  const engine = fixtureBetaMatchState
  const erp = erpContent.tech!.families.find(row => row.id === 'erp')!
  const features = erp.kind === 'ACTIVE' ? erp.stars.slice(0, stars).flatMap(row => row.features) : []
  const baseTech = engine.techState!.companies[0]!
  return GetStateResponseSchema.parse({ state: {
    matchId: engine.matchId, contentVersion: engine.contentVersion, round: 10, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 1, weeks: 52,
    company: { ...engine.companies[0], policies: { ...engine.companies[0]!.policies, replenishment: [{ skuId: 'noodle_cup', minQty: 17, targetQty: 155, maxSpendVnd: 8_000_000 }] } },
    competitors: [], inventoryLots: engine.inventoryLots, purchaseOrders: engine.purchaseOrders, gtOrders: engine.gtOrders,
    receivables: engine.receivables, payables: engine.payables, ledgerBalances: engine.ledgerBalances[0],
    finance: { companyId: 'company_player', creditLimits: { receivableLimitVnd: 42_000_000, payableLimitVnd: 21_000_000 }, supplierCredits: [],
      loans: [{ id: 'loan-own', companyId: 'company_player', lenderId: 'PRIVATE_LENDER_SENTINEL', principalVnd: 10_000_000, outstandingPrincipalVnd: 8_000_000,
        outstandingInterestVnd: 80_000, rateBpsPerPeriod: 100, periodDays: 28, openedDay: 0, dueDay: 84, lastAccruedDay: 56, interestRemainder: 0 }] },
    tech: { company: { ...baseTech, shop: { ...baseTech.shop, week: 10 }, everOwnedActiveFamilies: stars ? ['erp'] : [],
      products: stars ? [{ productId: 'viettel_erp', familyId: 'erp', vendorId: 'viettel', stars, purchasePaymentsVnd: Array.from({ length: stars }, () => 1),
        equipped: true, lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }] : [] },
      vendors: [], features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) || features.includes(feature) })) },
  } }).state
}
export function erpInput(extra: Partial<Parameters<typeof erpAdvancedProps>[0]> = {}) {
  return { state: erpOwnerFixture(), content: erpContent,
    draft: { commands: [], status: 'idle' as const, add: vi.fn(), undo: vi.fn(), clear: vi.fn(), canUndo: true },
    sync: { preview: null, pending: false, error: null, rejected: [], onRetry: vi.fn() } as ErpAdvancedSync, ...extra }
}
export function erpScreenProps(): ScreenProps {
  const input = erpInput()
  return { view: { state: input.state }, content: input.content, draft: input.draft, companyId: input.state.company.id,
    report: null, focusClusterId: null, navigate: vi.fn(), refresh: vi.fn(async () => {}) }
}
