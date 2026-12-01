// Dev-only visual check: ?state=shop|first|short|locked|sold|draft|loading|error|empty|bench|bench-empty|effects|effects-empty|detail|detail-loading|detail-error|detail-neg|hud  &w=390
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { TechContentSchema, TechFeatureSchema, TechOwnerProjectionSchema, type TechOwnedProduct, type TechShopState } from '@tc/contracts'
import { IconSprite } from '@tc/ui'
import '@tc/ui/styles.css'
import { betaTech } from '../../../../../packages/content/src/beta-tech.ts'
import TechShop, { TechDraftCash, TechShopShortcut, type TechEstimate, type TechShopProps } from './index.tsx'

const content = TechContentSchema.parse(betaTech)
const owned = (id: string, equipped = false, stars: 1 | 2 | 3 = 1, extra: Partial<TechOwnedProduct> = {}): TechOwnedProduct => {
  const product = content.products.find(p => p.id === id)!
  const family = content.families.find(f => f.id === product.familyId)!
  return { productId: id, familyId: product.familyId, vendorId: product.vendorId, stars, equipped, purchasePaymentsVnd: Array.from({ length: stars }, (_, i) => family.basePriceVnd * (i + 1)), lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [], ...extra }
}
type OfferIn = [string, number, number] | 'EMPTY' | 'SOLD'
function projection(products: TechOwnedProduct[], week: number, offersIn: OfferIn[], shopExtra: Partial<TechShopState> = {}) {
  const star = (id: string) => (products.find(p => p.productId === id)?.stars ?? 0) + 1
  const price = (id: string) => content.families.find(f => f.id === content.products.find(p => p.id === id)!.familyId)!.basePriceVnd * star(id)
  const offers = offersIn.map((o, i) => o === 'EMPTY' ? { offerId: `offer-${i + 1}`, slot: i + 1, generatedWeek: week, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }
    : { offerId: `offer-${i + 1}`, slot: i + 1, generatedWeek: week, refreshIndex: 0, status: o === 'SOLD' ? 'SOLD' : 'AVAILABLE', productId: o === 'SOLD' ? 'viettel_dms' : o[0], targetStars: o === 'SOLD' ? 1 : star(o[0]), priceVnd: o === 'SOLD' ? 15_000_000 : price(o[0]) })
  const active = products.filter(p => p.equipped)
  return TechOwnerProjectionSchema.parse({
    company: { companyId: 'c1', capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [...new Set(products.filter(p => ['dms', 'erp', 'hrms'].includes(p.familyId)).map(p => p.familyId))], products, shop: { week, offers, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0, ...shopExtra } },
    features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) || active.some(p => content.families.find(f => f.id === p.familyId)!.stars.slice(0, p.stars).some(s => 'features' in s && s.features.includes(feature))) })),
    vendors: content.vendors.flatMap(v => {
      const count = active.filter(p => p.vendorId === v.id).length
      if (!products.some(p => p.vendorId === v.id)) return []
      const t = v.thresholds.filter(x => x.enabled && x.count <= count).at(-1)
      return [{ vendorId: v.id, count, activeThreshold: t?.count ?? null, effects: t?.effects ?? [] }]
    }),
  })
}
const stock: OfferIn[] = [['viettel_dms', 2, 30_000_000], ['viettel_wms', 2, 24_000_000], ['vnpt_crm', 2, 20_000_000], ['fpt_erp', 1, 25_000_000], ['misa_hrms', 1, 15_000_000]]
const have = [owned('viettel_dms', true, 1), owned('viettel_erp', true), owned('viettel_wms', true), owned('vnpt_crm'), owned('vnpt_tms')]
const est: TechEstimate = { status: 'ready', historyWeeks: 4, impacts: [{ app: 'DMS', from: 'Hao hụt 10%', to: 'Hao hụt 8%', note: 'Chỉ phần hao hụt quan sát' }, { app: 'ERP', to: 'Phí theo danh mục', note: 'Không dự báo tương lai' }, { app: 'HRMS', from: 'Thủ công', to: 'Không thay đổi', note: 'Không quy nhân sự thành tiền' }], baseline: { label: 'Hao hụt quan sát', valueVnd: 10_000_000 }, directSavingVnd: 2_000_000, upkeepVnd: 500_000, netSavingVnd: 1_500_000, paybackWeeks: 10, upgrade: { priceVnd: 15_000_000, netSavingVnd: 900_000, paybackWeeks: 17 } }
const noop = () => {}
const base: TechShopProps = { owner: projection(have, 12, stock, { focusProductId: 'viettel_wms', focusMisses: 1 }), content, cash: 120_000_000, week: 12, weeksTotal: 52, draftPurchases: [], onRetry: noop, onBack: noop, onBuy: noop, onUndoPurchase: noop, onUndoDirectPurchase: noop, onBuyDirect: noop, onReroll: noop, onLock: noop, onFocus: noop, onEquip: noop, onUnequip: noop, onSell: noop, onSwap: noop, onUpgradeCapacity: noop, onPayArrears: noop, onRetryEstimate: noop, estimates: { viettel_dms: est, viettel_wms: { ...est, netSavingVnd: -100_000, paybackWeeks: null }, viettel_erp: { ...est, status: 'loading' }, vnpt_crm: { ...est, status: 'error', error: 'Máy chủ không trả lời.' } } }
const states: Record<string, Partial<TechShopProps>> = {
  shop: {}, loading: { loading: true }, error: { error: 'Không kết nối được máy chủ.' }, empty: { owner: null },
  first: { owner: projection([], 3, stock), week: 3, cash: 62_000_000 },
  short: { cash: 14_000_000 }, locked: { lockedReason: 'Pha chuẩn bị đã kết thúc, không thể đổi công nghệ.' },
  sold: { owner: projection(have, 12, ['SOLD', 'SOLD', 'SOLD', 'SOLD', 'SOLD']) },
  draft: { draftPurchases: [{ type: 'BUY_OFFER', offerId: 'offer-2', equip: false }] },
  bench: { initialView: 'bench' }, 'bench-empty': { owner: projection([], 12, stock), initialView: 'bench' },
  effects: { initialView: 'effects' }, 'effects-empty': { owner: projection([], 12, stock), initialView: 'effects' },
  detail: { initialView: 'effects', initialProductId: 'viettel_dms' }, 'detail-loading': { initialView: 'effects', initialProductId: 'viettel_erp' },
  'detail-error': { initialView: 'effects', initialProductId: 'vnpt_crm' }, 'detail-neg': { initialView: 'effects', initialProductId: 'viettel_wms' },
}
function Frame({ children }: { children: ReactNode }) {
  const w = new URLSearchParams(location.search).get('w')
  return <div style={{ width: w ? Number(w) : undefined, margin: '0 auto', height: '100dvh' }}><div className="tc-viewport"><div className="tc-app"><main className="tc-main"><div className="tc-page" style={{ padding: 16, overflow: 'auto', height: '100%' }}>{children}</div></main></div></div></div>
}
function Preview() {
  const state = new URLSearchParams(location.search).get('state') ?? 'shop'
  if (state === 'hud') return <Frame><div style={{ background: 'var(--tc-ink-900)', color: 'var(--tc-on-ink)', padding: 16, display: 'flex', gap: 16, alignItems: 'center' }}><TechDraftCash cash={38_000_000} draftCost={25_000_000} /><TechShopShortcut onOpen={noop} /></div></Frame>
  return <Frame><TechShop {...base} {...states[state]} key={state} /></Frame>
}
createRoot(document.getElementById('root')!).render(<><IconSprite /><Preview /></>)
