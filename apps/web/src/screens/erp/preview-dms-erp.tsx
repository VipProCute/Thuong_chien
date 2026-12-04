// Dev-only visual check of the W15 DMS campaigns and W16 ERP warehouse screens: ?screen=dms|erp&stars=0..3&w=375
import { createRoot } from 'react-dom/client'
import { ErpStateSchema, GetStateResponseSchema, PublicContentSchema, TechFeatureSchema, fixtureBetaContent, fixtureBetaMatchState } from '@tc/contracts'
import { IconSprite } from '@tc/ui'
import '@tc/ui/styles.css'
import { dmsAdvancedProps } from '../../api/dms-advanced.ts'
import { erpAdvancedProps } from '../../api/erp-advanced.ts'
import DmsAdvanced from '../dms/advanced.tsx'
import ErpAdvanced from './advanced.tsx'

const q = new URLSearchParams(location.search)
const stars = Number(q.get('stars') ?? 2) as 0 | 1 | 2 | 3
const engine = fixtureBetaMatchState
const { cohorts: _c, market: _m, onlineReach: _r, events: _e, eventRules: _er, ...publicData } = fixtureBetaContent
const family = (id: string, fees: number[], features: string[][]) => ({ ...publicData.tech!.families[0], id, name: id.toUpperCase(),
  stars: fees.map((weeklyFeeVnd, i) => ({ weeklyFeeVnd, features: features[i] })) })
const content = PublicContentSchema.parse({ ...publicData,
  erpAssetOffers: [
    { offerId: 'beta_warehouse_6000', costVnd: 27_300_000, warehouseCapacityUnits: 6000, resaleBps: 6000 },
    { offerId: 'beta_warehouse_12000', costVnd: 54_600_000, warehouseCapacityUnits: 12000, resaleBps: 6000 },
  ],
  operations: { ...publicData.operations, dms: { expansionTerms: [], exclusiveTerms: [], ...publicData.operations?.dms,
    campaignTerms: (['PROMOTION', 'MARKETING'] as const).flatMap(kind => ([null, 'BUDGET', 'PREMIUM'] as const).map(segment => {
      const id = `dms_${kind.toLowerCase()}_${engine.companies[0]!.regionId}_noodle_cup_${segment ?? 'ALL'}`
      return { id, txId: `${id}_tx`, kind, regionId: engine.companies[0]!.regionId!, skuId: 'noodle_cup', segment,
        costVnd: kind === 'PROMOTION' ? 1_000_000 : 3_000_000, dailyProspects: kind === 'PROMOTION' ? 250 : 500, durationDays: kind === 'PROMOTION' ? 7 : 14 }
    })) } },
  tech: { ...publicData.tech!, families: [...publicData.tech!.families.filter(f => f.id !== 'erp'), family('erp', [400_000, 800_000, 1_600_000], [
    ['erp.multi_supplier', 'erp.credit', 'erp.loan', 'erp.cost_view'], ['erp.long_contract', 'erp.budget', 'erp.asset_buy', 'erp.source_mix', 'erp.margin_view'],
    ['erp.auto_po', 'erp.investment_plan', 'erp.refinance', 'erp.cash_floor', 'erp.auto_budget']])],
  products: [...publicData.tech!.products, { id: 'viettel_erp', familyId: 'erp', vendorId: 'viettel', publicName: 'Phần mềm tài chính A', enabled: true }] },
})
const screen = q.get('screen') ?? 'dms'
const familyId = screen === 'dms' ? 'dms' : 'erp'
const fam = content.tech!.families.find(f => f.id === familyId)!
const features = fam.kind === 'ACTIVE' ? fam.stars.slice(0, stars).flatMap(s => s.features) : []
const tech = structuredClone(engine.techState!.companies[0]!)
tech.shop = { ...tech.shop, week: 10, offers: tech.shop.offers.map(row => ({ offerId: row.offerId, slot: row.slot, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY' as const, reason: 'NO_ELIGIBLE_PRODUCT' as const })) }
tech.products = stars ? [{ productId: `viettel_${familyId}`, familyId, vendorId: 'viettel', stars, equipped: true,
  purchasePaymentsVnd: Array.from({ length: stars }, () => 1), lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }] : []
tech.everOwnedActiveFamilies = stars ? [familyId] : []
const parsed = GetStateResponseSchema.safeParse({ state: {
  matchId: engine.matchId, contentVersion: engine.contentVersion, round: 10, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 1, weeks: 52,
  company: engine.companies[0], competitors: [], inventoryLots: engine.inventoryLots, purchaseOrders: engine.purchaseOrders, gtOrders: engine.gtOrders,
  receivables: engine.receivables, payables: engine.payables, ledgerBalances: engine.ledgerBalances[0],
  tech: { company: tech, vendors: [], features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) || features.includes(feature) })) },
  ...(screen === 'erp' ? { erp: ErpStateSchema.parse({ companyId: engine.companies[0]!.id, policies: {}, assets: q.get('owned')
    ? [{ id: 'erp_asset_1', companyId: engine.companies[0]!.id, offerId: 'beta_warehouse_6000', purchasedDay: 22, costVnd: 27_300_000, warehouseCapacityUnits: 6000 }] : [] }) } : {}),
} })
if (!parsed.success) throw new Error(JSON.stringify(parsed.error.issues).slice(0, 2000))
const state = parsed.data.state
const noop = () => {}
const draft = { commands: [], status: 'idle' as const, add: noop, undo: noop, clear: noop, canUndo: false }
const sync = { preview: null, pending: false, error: null, rejected: [], onRetry: noop }
const width = q.get('w')
createRoot(document.getElementById('root')!).render(<>
  <IconSprite />
  <div style={{ maxWidth: width ? `${width}px` : undefined, margin: '0 auto', padding: 16, containerType: 'inline-size', containerName: 'tc' }}>
    {screen === 'dms'
      ? <DmsAdvanced {...dmsAdvancedProps({ state, content, draft, sync } as never)} />
      : <ErpAdvanced {...erpAdvancedProps({ state, content, draft, sync } as never)} />}
  </div>
</>)
