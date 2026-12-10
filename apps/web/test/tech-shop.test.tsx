import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TechContentSchema, TechFeatureSchema, TechOwnerProjectionSchema, type TechCompanyState, type TechContent, type TechOwnedProduct, type TechOwnerProjection, type TechShopState } from '@tc/contracts'
import { formatVnd } from '@tc/ui'
import { betaTech } from '../../../packages/content/src/beta-tech.ts'
import { resolveTechEquipment } from '../../../packages/sim-core/src/tech/equipment.ts'
import TechShop, { TechDraftCash, TechShopShortcut, type TechEstimate, type TechShopProps } from '../src/screens/tech-shop/index.tsx'
import { Action, paid, ratioVnd, totalVnd } from '../src/screens/tech-shop/presentation.tsx'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))

type Props = Record<string, any>
// Nested presentation components have no hooks; evaluating them exposes their native controls without a DOM.
function elements(node: ReactNode, match: (element: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(child => elements(child, match))
  if (!isValidElement<Props>(node)) return []
  const children = typeof node.type === 'function' ? (node.type as (props: Props) => ReactNode)(node.props) : node.props.children
  return [...(match(node) ? [node] : []), ...Children.toArray(children).flatMap(child => elements(child, match))]
}
function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(text).join('')
  if (!isValidElement<Props>(node) || node.props['aria-hidden']) return ''
  return text(typeof node.type === 'function' ? (node.type as (props: Props) => ReactNode)(node.props) : node.props.children)
}
function one(tree: ReactNode, match: (node: ReactElement<Props>) => boolean) {
  const matches = elements(tree, match)
  expect(matches).toHaveLength(1)
  return matches[0]!
}
const button = (tree: ReactNode, label: string) => one(tree, n => n.type === 'button' && text(n) === label)
const action = (tree: ReactNode, id: string) => one(one(tree, n => n.type === Action && n.props.id === id), n => n.type === 'button')
const panel = (tree: ReactNode, label: string) => one(tree, n => n.type === 'section' && n.props['aria-label'] === label)
const offerCard = (tree: ReactNode, slot = 1) => one(tree, n => n.type === 'article' && String(n.props['aria-label']).endsWith(`· ô ${slot}`))
const draw = (p: TechShopProps) => renderHooks(() => TechShop(p))
const html = (tree: ReactNode) => renderToStaticMarkup(tree)
function click(control: ReactElement<Props>) {
  expect(control.props.disabled).not.toBe(true)
  control.props.onClick()
}
function disabled(tree: ReactNode, id: string, reason: string) {
  const control = action(tree, id)
  expect(control.props.disabled).toBe(true)
  expect(control.props['aria-disabled']).toBe(true)
  expect(control.props['aria-describedby']).toBe(`${id}-reason`)
  expect(text(one(tree, n => n.props.id === `${id}-reason`))).toContain(reason)
}
function escape(tree: ReactNode) {
  const event = { key: 'Escape', stopPropagation: vi.fn() }
  one(tree, n => typeof n.props.onKeyDown === 'function').props.onKeyDown(event)
  return event
}

const content: TechContent = TechContentSchema.parse(betaTech)
function owned(productId: string, equipped = false, stars: TechOwnedProduct['stars'] = 1, extra: Partial<TechOwnedProduct> = {}): TechOwnedProduct {
  const product = content.products.find(p => p.id === productId)!
  const family = content.families.find(f => f.id === product.familyId)!
  return { productId, familyId: product.familyId, vendorId: product.vendorId, stars, equipped, purchasePaymentsVnd: Array.from({ length: stars }, (_, i) => family.basePriceVnd * (i + 1)), lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [], ...extra }
}
function projection(products: TechOwnedProduct[] = [], week = 10, companyExtra: Partial<TechCompanyState> = {}, shopExtra: Partial<TechShopState> = {}): TechOwnerProjection {
  const firstOwned = products.find(p => p.productId === 'viettel_dms')
  const offers: TechShopState['offers'] = Array.from({ length: 5 }, (_, i) => i === 0 && firstOwned?.stars !== 3
    ? { offerId: 'offer-1', slot: 1, generatedWeek: week, refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_dms', targetStars: ((firstOwned?.stars ?? 0) + 1) as TechOwnedProduct['stars'], priceVnd: 15_000_000 * ((firstOwned?.stars ?? 0) + 1) }
    : { offerId: `offer-${i + 1}`, slot: i + 1, generatedWeek: week, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })
  const active = products.filter(p => p.equipped && (p.suspendedFromWeek === null || p.suspendedFromWeek > week))
  return TechOwnerProjectionSchema.parse({
    company: { companyId: 'company-1', capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [...new Set(products.filter(p => ['dms', 'erp', 'hrms'].includes(p.familyId)).map(p => p.familyId))], products, shop: { week, offers, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0, ...shopExtra }, ...companyExtra },
    features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) || active.some(p => {
      const family = content.families.find(f => f.id === p.familyId)!
      return family.kind === 'ACTIVE' && family.stars.slice(0, p.stars).some(star => star.features.includes(feature))
    }) })),
    vendors: content.vendors.flatMap(v => {
      const count = active.filter(p => p.vendorId === v.id).length
      if (!products.some(p => p.vendorId === v.id)) return []
      const threshold = v.thresholds.filter(t => t.enabled && t.count <= count).at(-1)
      return [{ vendorId: v.id, count, activeThreshold: threshold?.count ?? null, effects: threshold?.effects ?? [] }]
    }),
  })
}
function props(overrides: Partial<TechShopProps> = {}): TechShopProps {
  return { owner: projection(), content, cash: 500_000_000, week: 10, weeksTotal: 52, draftPurchases: [], onRetry: vi.fn(), onBack: vi.fn(), onBuy: vi.fn(), onUndoPurchase: vi.fn(), onUndoDirectPurchase: vi.fn(), onBuyDirect: vi.fn(), onReroll: vi.fn(), onLock: vi.fn(), onFocus: vi.fn(), onEquip: vi.fn(), onUnequip: vi.fn(), onSell: vi.fn(), onSwap: vi.fn(), onUpgradeCapacity: vi.fn(), onPayArrears: vi.fn(), onRetryEstimate: vi.fn(), ...overrides }
}
const fullEquipment = () => ['viettel_dms', 'viettel_erp', 'viettel_hrms', 'viettel_wms'].map(id => owned(id, true))
const fullBench = () => ['vnpt_wms', 'vnpt_tms', 'vnpt_crm', 'vnpt_camera_ai', 'vnpt_scm', 'vnpt_dwh', 'vnpt_bi', 'vnpt_cloud'].map(id => owned(id))
const estimate = (extra: Partial<TechEstimate> = {}): TechEstimate => ({ status: 'ready', historyWeeks: 4, impacts: [{ app: 'DMS', from: 'Hao hụt 10%', to: 'Hao hụt 8%', note: 'Chỉ phần hao hụt quan sát' }, { app: 'ERP', to: 'Phí theo danh mục', note: 'Không dự báo tương lai' }, { app: 'HRMS', from: 'Thủ công', to: 'Không thay đổi', note: 'Không quy nhân sự thành tiền' }], baseline: { label: 'Hao hụt quan sát', valueVnd: 10_000_000 }, directSavingVnd: 2_000_000, upkeepVnd: 500_000, netSavingVnd: 1_500_000, paybackWeeks: 10, ...extra })
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=${task.name.includes('odds') ? 9 : 10}`); resetHooks(); vi.unstubAllGlobals() })

describe('shop tier odds', () => {
  it('renders normalized Beta odds for the current week and schedule', () => {
    const tree = draw(props({ week: 9, owner: projection([], 9) }))
    const rules = panel(tree, 'Quy tắc vòng này')
    for (const label of ['Bậc 1: 22,9%', 'Bậc 2: 14,6%', 'Bậc 3: 41,7%', 'Bậc 4: 20,8%']) {
      expect(one(rules, n => n.props['aria-label'] === label)).toBeDefined()
    }
    expect(text(rules)).toContain('22,9%14,6%41,7%20,8%')
  })

  it('renders legacy odds when the optional schedule is absent', () => {
    const { shopTierWeightsByWeek: _schedule, ...legacy } = content
    const tree = draw(props({ content: legacy, week: 9, owner: projection([], 9) }))
    const rules = panel(tree, 'Quy tắc vòng này')
    for (const label of ['Bậc 1: 55,0%', 'Bậc 2: 35,0%', 'Bậc 3: 10,0%', 'Bậc 4: 0,0%']) {
      expect(one(rules, n => n.props['aria-label'] === label)).toBeDefined()
    }
    expect(text(rules)).toContain('55,0%35,0%10,0%0,0%')
  })
})

describe('vendor gate render evidence', () => {
  const keys = [...new Set(content.families.flatMap(f => f.kind === 'PASSIVE' ? f.stars.flatMap(s => s.effects.map(e => e.scope)) : [])),
    'variable_admin', 'recurring_it', 'sales', 'digital_infrastructure', 'ordinary_infra_incidents',
    'controllable_collection_delay', 'facility_investment', 'countered_cyber_loss', 'marketing_prospects', 'prospective_outlets']
  function resolved(ids: string[], missing: string[] = [], bench: string[] = []) {
    const owner = projection([...ids.map(id => owned(id, true)), ...bench.map(id => owned(id))], 40, { capacityLevel: 6, capacityUpgradeWeek: 36 })
    owner.vendors = resolveTechEquipment({ company: owner.company, content, durationWeeks: 52, applicabilityKeys: keys.filter(k => !missing.includes(k)), historyWeeks: 9 }).vendors
    return owner
  }
  it('V02 renders the recomputed security vendor tier with no web and a duplicate family on the bench', () => {
    const owner = resolved(['bkav_edr', 'bkav_backup_dr', 'bkav_waf', 'bkav_anti_ddos', 'bkav_soc_siem'], ['web', 'digital_orders'], ['viettel_edr'])
    expect(owner.vendors.find(v => v.vendorId === 'bkav')).toMatchObject({ count: 3, activeThreshold: 3 })
    const tree = draw(props({ owner, week: 40, initialView: 'bench' }))
    const synergy = text(panel(tree, 'Hiệp lực nhà cung cấp'))
    expect(synergy).toContain('3 SKU')
    expect(synergy).toContain('Mốc 5')
    expect(synergy).toContain('Cần thêm 2 SKU đủ điều kiện')
    const steps = elements(panel(tree, 'Hiệp lực nhà cung cấp'), n => n.type === 'div' && typeof n.props.className === 'string' && n.props.className.split(' ').includes('tc-step'))
    const tier5 = steps.find(n => text(n).includes('Mốc 5 · Thiệt hại sự cố số còn lại'))!
    expect(text(tier5)).toContain('Cần thêm 2 SKU đủ điều kiện')
    expect(tier5.props.className).not.toContain('tc-step--reached')
  })
  it('V03 legacy projections fall back to Forecast, credit and marketing conditions', () => {
    const owner = resolved(['fpt_dms', 'fpt_erp', 'misa_hrms', 'misa_rpa', 'misa_bi', 'vng_crm', 'vng_dwh', 'vng_cloud'], ['controllable_collection_delay', 'marketing_prospects'])
    const synergy = text(panel(draw(props({ owner, week: 40, initialView: 'bench' })), 'Hiệp lực nhà cung cấp'))
    expect(synergy).toContain('Cần Forecast đang hoạt động và đủ lịch sử')
    expect(synergy).toContain('bán tiền mặt không có tác dụng')
    expect(synergy).toContain('khi có chi tiêu tiếp thị và khách hàng tiềm năng')
    expect(synergy).toContain('Chưa đủ điều kiện theo máy chủ')
  })
  it('V03 renders server-authoritative inactive Forecast, cash-only credit and zero-marketing reasons', () => {
    const owner = projection(['fpt_dms', 'fpt_erp', 'misa_hrms', 'misa_rpa', 'misa_bi', 'vng_crm', 'vng_dwh', 'vng_cloud']
      .map(id => owned(id, true)), 40, { capacityLevel: 6, capacityUpgradeWeek: 36 })
    const reasons = { forecast_error: 'FORECAST_INACTIVE', receivable_collection_time: 'NO_ELIGIBLE_RECEIVABLES', marketing_efficiency: 'NO_MARKETING' } as const
    for (const vendor of owner.vendors) for (const effect of vendor.effects) {
      const reason = reasons[effect.metric as keyof typeof reasons]
      if (reason) Object.assign(effect, { applies: false, reason })
    }
    const valid = TechOwnerProjectionSchema.parse(owner)
    const synergy = panel(draw(props({ owner: valid, week: 40, initialView: 'bench' })), 'Hiệp lực nhà cung cấp')
    expect(text(synergy)).toContain('Chưa có tác dụng: Forecast chưa hoạt động')
    expect(text(synergy)).toContain('Chưa có tác dụng: Không có công nợ phải thu đủ điều kiện')
    expect(text(synergy)).toContain('Chưa có tác dụng: Không có chiến dịch tiếp thị đang hoạt động')
    expect(html(synergy)).not.toMatch(/FPT|MISA|VNG/)
  })
  it('V03 renders applying marketing from the server without inferring it from client conditions', () => {
    const owner = projection(['vng_dms', 'vng_crm', 'vng_dwh'].map(id => owned(id, true)))
    owner.vendors[0]!.effects.forEach(effect => { effect.applies = true })
    const synergy = text(panel(draw(props({ owner: TechOwnerProjectionSchema.parse(owner), initialView: 'bench' })), 'Hiệp lực nhà cung cấp'))
    expect(synergy).toContain('Hiệu quả tiếp thị +5%: Đang có tác dụng')
    expect(synergy).not.toContain('Chưa có tác dụng')
    expect(synergy).not.toContain('Chỉ có tác dụng khi có chi tiêu tiếp thị')
  })
})

describe('tech shop states and mockup sections', () => {
  it('uses complete schema-valid Beta content and owner fixtures', () => {
    expect(TechContentSchema.parse(content).products).toHaveLength(76)
    expect(TechOwnerProjectionSchema.parse(projection(fullEquipment())).features).toHaveLength(45)
  })
  it('renders first-shop sections, five slots, rates, rules, draft ledger and fictional names', () => {
    const tree = draw(props())
    for (const label of ['Quy tắc vòng này', 'Định hướng build (focus)', 'Giao dịch nháp vòng này', 'Mua trực tiếp bản đầu']) expect(panel(tree, label)).toBeDefined()
    expect(elements(tree, n => n.props.role === 'listitem')).toHaveLength(5)
    for (const label of ['Bạn chưa có công nghệ nào', 'Tre Xanh DMS', 'Chưa có giao dịch nháp.', '3★ từ tuần 10', '125% giá gốc', 'Ô 1 luôn là ứng dụng chủ động', 'Chưa có SKU đủ điều kiện để nhắm nâng cấp']) expect(text(tree)).toContain(label)
    expect(html(tree)).toContain('aria-label="Bậc 1: 22,9%"')
    expect(elements(tree, n => n.type === 'table')).toHaveLength(1)
    const select = one(panel(tree, 'Định hướng build (focus)'), n => n.type === 'select')
    expect(select.props.disabled).toBe(true)
    expect(select.props['aria-describedby']).toBe('tech-focus-reason')
  })
  it('renders loading without interactive shop controls', () => {
    const tree = draw(props({ loading: true }))
    expect(text(tree)).toContain('Đang tải cửa hàng công nghệ')
    expect(one(tree, n => n.props.role === 'status').props['aria-busy']).toBe(true)
    expect(elements(tree, n => n.type === 'button')).toHaveLength(0)
  })
  it('renders error and retries with no arguments', () => {
    const p = props({ error: 'Lỗi kết nối' })
    const tree = draw(p)
    expect(text(one(tree, n => n.props.role === 'alert'))).toContain('Lỗi kết nối')
    click(button(tree, 'Thử lại'))
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith()
  })
  it('renders missing owner without purchase controls', () => {
    const tree = draw(props({ owner: null }))
    expect(text(tree)).toContain('Cửa hàng chưa sẵn sàng.')
    expect(elements(tree, n => n.type === 'button')).toHaveLength(0)
  })
  it('renders all-empty and invalidated slots', () => {
    const empty = projection([], 10, {}, { offers: Array.from({ length: 5 }, (_, i) => ({ offerId: `empty-${i}`, slot: i + 1, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY', reason: i ? 'NO_ELIGIBLE_PRODUCT' : 'INVALIDATED' })) })
    const tree = draw(props({ owner: empty }))
    expect(text(tree)).toContain('Chưa có sản phẩm phù hợp trong cửa hàng.')
    expect(text(tree)).toContain('Sản phẩm không còn hợp lệ sau thay đổi công nghệ.')
    expect(elements(tree, n => n.props.role === 'listitem')).toHaveLength(5)
  })
  it('renders all-sold without reopening purchases', () => {
    const sold = projection([], 10, {}, { offers: Array.from({ length: 5 }, (_, i) => ({ offerId: `sold-${i}`, slot: i + 1, generatedWeek: 10, refreshIndex: 0, status: 'SOLD', productId: 'viettel_dms', targetStars: 1, priceVnd: 15_000_000 })) })
    const tree = draw(props({ owner: sold }))
    expect(text(tree)).toContain('Đã mua hết 5 sản phẩm.')
    for (let i = 0; i < 5; i++) disabled(tree, `shop-sold-${i}`, 'Đã bán')
    expect(text(tree)).toContain('Ô này không tự đầy lại trong vòng; tuần sau sẽ có đề xuất mới.')
  })
  it('fails closed for an offer with missing catalogue data and supports retry', () => {
    const p = props({ content: { ...content, products: content.products.filter(p => p.id !== 'viettel_dms') } })
    const tree = draw(p)
    expect(text(tree)).toContain('Thiếu nội dung sản phẩm')
    expect(elements(tree, n => n.type === Action && n.props.id === 'shop-offer-1')).toHaveLength(0)
    click(button(offerCardMissing(tree), 'Thử lại'))
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith()
  })
})
function offerCardMissing(tree: ReactNode) { return one(tree, n => n.type === 'article' && n.props.className === 'tc-offer tc-offer--error') }

describe('offer confirmation, draft cash and shop actions', () => {
  it.each([true, false])('confirms an offer with exact equip=%s payload and no optimistic mutation', equip => {
    const p = props({ owner: projection(equip ? [] : [owned('vnpt_dms', true)]) })
    const before = structuredClone(p.owner)
    click(action(draw(p), 'shop-offer-1'))
    const tree = draw(p)
    expect(text(offerCard(tree))).toContain(equip ? 'Trang bị ngay · 0/4 → 1/4' : 'Vào hàng chờ · 0/8 → 1/8')
    expect(text(offerCard(tree))).toContain('500 tr → 485 tr')
    expect(p.onBuy).not.toHaveBeenCalled()
    click(button(offerCard(tree), 'Xác nhận mua'))
    expect(p.onBuy).toHaveBeenCalledExactlyOnceWith({ type: 'BUY_OFFER', offerId: 'offer-1', equip })
    expect(p.owner).toEqual(before)
    expect(elements(draw(p), n => n.props.role === 'group' && String(n.props['aria-label']).startsWith('Xác nhận mua'))).toHaveLength(0)
  })
  it.each([true, false])('upgrades an owned SKU in place and preserves equipped=%s', equip => {
    const p = props({ owner: projection([owned('viettel_dms', equip)]) })
    click(action(draw(p), 'shop-offer-1'))
    expect(text(offerCard(draw(p)))).toContain('Nâng cấp tại chỗ, không tốn thêm ô')
    click(button(offerCard(draw(p)), 'Xác nhận mua'))
    expect(p.onBuy).toHaveBeenCalledExactlyOnceWith({ type: 'BUY_OFFER', offerId: 'offer-1', equip })
  })
  it.each(['cancel', 'Escape', 'navigation', 'week', 'generation'])('dismisses purchase confirmation on %s without dispatch', method => {
    const p = props()
    click(action(draw(p), 'shop-offer-1'))
    let tree = draw(p)
    if (method === 'cancel') click(button(offerCard(tree), 'Hủy'))
    if (method === 'Escape') escape(tree)
    if (method === 'navigation') click(button(tree, 'Công nghệ của tôi'))
    if (method === 'week') { p.week = 11; p.owner = projection([], 11) }
    if (method === 'generation') {
      p.owner = projection([], 10, {}, { rerollsUsed: 1, offers: p.owner!.company.shop.offers.map(o => ({ ...o, offerId: `${o.offerId}-new`, refreshIndex: 1 })) })
    }
    tree = draw(p)
    if (method === 'week' || method === 'generation') tree = draw(p)
    expect(elements(tree, n => n.props.role === 'group' && String(n.props['aria-label']).startsWith('Xác nhận mua'))).toHaveLength(0)
    expect(p.onBuy).not.toHaveBeenCalled()
  })
  it('renders draft cash, reserves slots, disables duplicate SKUs and exposes all offer undo entry points', () => {
    const p = props({ cash: 38_000_000, draftPurchases: [{ type: 'BUY_OFFER', offerId: 'offer-1', equip: true }], notice: { title: 'Đã thêm bản nháp', text: 'Chưa chốt giao dịch', undoOfferId: 'offer-1' } })
    const tree = draw(p)
    expect(text(tree)).toContain('38 tr → 23 tr (dự thảo)')
    expect(text(tree)).toContain('1/4')
    expect(text(panel(tree, 'Giao dịch nháp vòng này'))).toContain('Mua Tre Xanh DMS · −15 tr')
    expect(text(panel(tree, 'Giao dịch nháp vòng này'))).toContain('Tổng mua nháp15 tr')
    disabled(tree, 'shop-offer-1', 'Đã thêm vào dự thảo')
    for (const id of ['undo-shop-offer-1', 'draft-offer-1', 'notice-undo']) click(action(tree, id))
    expect(p.onUndoPurchase).toHaveBeenCalledTimes(3)
    expect(vi.mocked(p.onUndoPurchase).mock.calls).toEqual([['offer-1'], ['offer-1'], ['offer-1']])
    expect(p.owner!.company.products).toHaveLength(0)
  })
  it('uses saved draft offer prices after reroll and records nonrefundable rerolls without double subtraction', () => {
    const owner = projection([], 10, {}, { rerollsUsed: 2, offers: projection().company.shop.offers.map(o => ({ ...o, offerId: `${o.offerId}-reroll`, refreshIndex: 2 })) })
    const p = props({ owner, cash: 38_000_000, draftPurchases: [{ type: 'BUY_OFFER', offerId: 'old-offer', equip: false }], draftOffers: [{ offerId: 'old-offer', slot: 2, generatedWeek: 10, refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_wms', targetStars: 1, priceVnd: 20_000_000 }] })
    const tree = draw(p)
    const ledger = text(panel(tree, 'Giao dịch nháp vòng này'))
    expect(ledger).toContain('Mua Tre Xanh WMS · −20 tr')
    expect(ledger).toContain(`Thuê tư vấn 2 lần · ${formatVnd(2 * content.rules.rerollCostVnd)}Không hoàn`)
    expect(ledger).toContain('38 tr → 18 tr (dự thảo)')
    expect(text(tree)).toContain('1/8')
    click(action(tree, 'draft-old-offer'))
    expect(p.onUndoPurchase).toHaveBeenCalledExactlyOnceWith('old-offer')
  })
  it('rejects a draft without its price snapshot rather than inventing a price', () => {
    const p = props({ draftPurchases: [{ type: 'BUY_OFFER', offerId: 'missing', equip: true }] })
    const tree = draw(p)
    expect(text(tree)).toContain('Thiếu dữ liệu giao dịch nháp')
    expect(text(tree)).toContain('Không tính tiền mặt từ giá suy đoán')
    click(button(tree, 'Thử lại'))
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith()
    expect(p.onBuy).not.toHaveBeenCalled()
  })
  it('disables a second live offer for a draft-reserved SKU', () => {
    const owner = projection()
    owner.company.shop.offers[1] = { offerId: 'duplicate', slot: 2, generatedWeek: 10, refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_dms', targetStars: 1, priceVnd: 15_000_000 }
    const tree = draw(props({ owner: TechOwnerProjectionSchema.parse(owner), draftPurchases: [{ type: 'BUY_OFFER', offerId: 'offer-1', equip: true }] }))
    disabled(tree, 'shop-duplicate', 'SKU có giao dịch nháp, hoàn tác để đổi lựa chọn')
  })
  it('disables unaffordable offers with an associated visible shortage', () => {
    const tree = draw(props({ cash: 14_000_000 }))
    disabled(tree, 'shop-offer-1', 'Không đủ tiền mặt dự thảo · thiếu 1 tr')
  })
  it.each([[52, 9, false, 10], [52, 10, true, 10], [26, 9, false, 10], [12, 5, false, 6], [12, 6, true, 6]])('gates 3-star purchases for %s weeks at week %s', (weeksTotal, week, allowed, minWeek) => {
    const tree = draw(props({ owner: projection([owned('viettel_dms', true, 2)], week), week, weeksTotal }))
    if (allowed) expect(action(tree, 'shop-offer-1').props.disabled).toBe(false)
    else disabled(tree, 'shop-offer-1', `3★ mở từ tuần ${minWeek}`)
    expect(text(tree)).toContain(`3★ từ tuần ${minWeek}`)
  })
  it('dispatches reroll and both lock states with exact arguments', () => {
    const p = props()
    let tree = draw(p)
    click(action(tree, 'reroll'))
    click(action(tree, 'lock'))
    expect(p.onReroll).toHaveBeenCalledExactlyOnceWith()
    expect(p.onLock).toHaveBeenNthCalledWith(1, true)
    expect(action(tree, 'lock').props['aria-pressed']).toBe(false)
    p.owner = projection([], 10, {}, { lockedForWeek: 11 })
    tree = draw(p)
    expect(action(tree, 'lock').props['aria-pressed']).toBe(true)
    expect(text(tree)).toContain('Đã khóa · giữ tới tuần 11')
    click(action(tree, 'lock'))
    expect(p.onLock).toHaveBeenNthCalledWith(2, false)
  })
  it.each(['exhausted', 'cash'])('disables reroll when %s', kind => {
    const owner = projection([], 10, {}, kind === 'exhausted' ? { rerollsUsed: 3, offers: projection().company.shop.offers.map(o => ({ ...o, refreshIndex: 3 })) } : {})
    disabled(draw(props({ owner, cash: kind === 'cash' ? 0 : 500_000_000 })), 'reroll', kind === 'exhausted' ? 'Đã hết lượt thuê tư vấn tuần này' : 'Không đủ tiền mặt dự thảo')
  })
  it.each(['locked', 'pending'])('disables all economy controls while %s and preserves input state', kind => {
    const p = props({ owner: projection([owned('viettel_dms', true), owned('viettel_wms')]), ...(kind === 'locked' ? { lockedReason: 'Đã chốt kế hoạch' } : { pendingAction: 'reroll' }) })
    const reason = kind === 'locked' ? 'Đã chốt kế hoạch' : 'Đang xử lý giao dịch, vui lòng chờ'
    let tree = draw(p)
    for (const id of ['shop-offer-1', 'lock', 'reroll']) disabled(tree, id, reason)
    const select = one(panel(tree, 'Định hướng build (focus)'), n => n.type === 'select')
    expect(select.props.disabled).toBe(true)
    expect(text(tree)).toContain(reason)
    click(button(tree, 'Công nghệ của tôi'))
    tree = draw(p)
    for (const id of ['equipped-unequip-viettel_dms', 'equipped-sell-viettel_dms', 'bench-equip-viettel_wms', 'capacity']) disabled(tree, id, reason)
    expect(p.onBuy).not.toHaveBeenCalled()
    expect(p.onEquip).not.toHaveBeenCalled()
  })
  it('keeps shop errors visible for exact action keys without changing money or ownership', () => {
    const p = props({ actionErrors: { 'offer-1': 'Giá mua đã đổi', reroll: 'Không làm mới được', lock: 'Không khóa được', focus: 'Không đổi mục tiêu được' } })
    const before = structuredClone(p.owner)
    const tree = draw(p)
    for (const message of ['Giá mua đã đổi', 'Không làm mới được', 'Không khóa được', 'Không đổi mục tiêu được', 'Tiền, sao và trang bị không được thay đổi bởi màn hình này.']) expect(text(tree)).toContain(message)
    expect(offerCard(tree).props.className).toContain('tc-offer--error')
    expect(p.owner).toEqual(before)
    expect(text(tree)).toContain('Tiền mặt 500 tr')
  })
})

describe('owned equipment, bench, capacity and focus', () => {
  it('renders equipped/bench facts, empty slots, synergy ladder and capacity panel', () => {
    const owner = projection([owned('viettel_dms', true, 2), owned('viettel_wms', true), owned('viettel_tms', true), owned('vnpt_wms')])
    const tree = draw(props({ owner, initialView: 'bench', weeklyFeeVnd: 1_710_000 }))
    for (const label of ['Đang trang bị (3/4)', 'Tổng đã trả', '9 tr', '20 tr', 'Hàng chờ · 1/8', 'Hiệp lực nhà cung cấp', 'Năng lực CNTT', 'Phí gốc 1,1 tr, phí ròng theo dự toán', '1,7 tr', '✓ Đạt mốc · hiệu ứng phụ thuộc điều kiện', 'Cần thêm 2 SKU đủ điều kiện', '1 SKU trong hàng chờ không tính vào hiệp lực.']) expect(text(tree)).toContain(label)
    expect(one(tree, n => n.props['aria-label'] === '3 trên 4 ô trang bị')).toBeDefined()
    expect(elements(tree, n => n.props.className === 'tc-slot tc-slot--empty')).toHaveLength(1)
    expect(text(panel(tree, 'Năng lực CNTT'))).toContain('Cấp 2 · 6 ô · 50 tr · mua một lần')
  })
  it('renders empty bench/equipped and navigates back to the local shop', () => {
    const p = props({ initialView: 'bench' })
    const tree = draw(p)
    expect(text(tree)).toContain('Chưa có công nghệ trang bị')
    expect(text(tree)).toContain('Hàng chờ trống.')
    expect(text(tree)).toContain('Chưa có hiệp lực.')
    click(button(tree, 'Đến cửa hàng'))
    expect(text(draw(p))).toContain('ERP · Shop công nghệ')
  })
  it('dispatches equip, unequip, capacity, focus and clear-focus from owned controls', () => {
    const p = props({ owner: projection([owned('viettel_dms', true), owned('viettel_wms')]), initialView: 'bench' })
    const tree = draw(p)
    click(action(tree, 'bench-equip-viettel_wms'))
    click(action(tree, 'equipped-unequip-viettel_dms'))
    click(action(tree, 'capacity'))
    click(action(tree, 'equipped-focus-viettel_dms'))
    expect(p.onEquip).toHaveBeenCalledExactlyOnceWith('viettel_wms')
    expect(p.onUnequip).toHaveBeenCalledExactlyOnceWith('viettel_dms')
    expect(p.onUpgradeCapacity).toHaveBeenCalledExactlyOnceWith()
    expect(p.onFocus).toHaveBeenNthCalledWith(1, 'viettel_dms')
    p.owner = projection([owned('viettel_dms', true), owned('viettel_wms')], 10, {}, { focusProductId: 'viettel_dms', focusMisses: 2 })
    click(action(draw(p), 'equipped-focus-viettel_dms'))
    expect(p.onFocus).toHaveBeenNthCalledWith(2, null)
  })
  it('dispatches select focus, empty select and clear button without exposing internal names', () => {
    const p = props({ owner: projection([owned('viettel_dms', true), owned('viettel_wms')], 10, {}, { focusProductId: 'viettel_dms', focusMisses: 2 }) })
    const tree = draw(p)
    const select = one(panel(tree, 'Định hướng build (focus)'), n => n.type === 'select')
    expect(select.props.value).toBe('viettel_dms')
    expect(text(select)).toContain('Tre Xanh WMS · 1★ (hàng chờ)')
    expect(html(tree)).toContain('aria-label="2 trên 3 lần trượt"')
    select.props.onChange({ currentTarget: { value: 'viettel_wms' } })
    select.props.onChange({ currentTarget: { value: '' } })
    click(action(tree, 'clear-focus'))
    expect(vi.mocked(p.onFocus).mock.calls).toEqual([['viettel_wms'], [null], [null]])
  })
  it('disables focus for max stars and explains no same-family swap candidate', () => {
    const tree = draw(props({ owner: projection([owned('viettel_dms', true, 3)]), initialView: 'bench' }))
    disabled(tree, 'equipped-focus-viettel_dms', 'Đã đạt tối đa 3★')
    disabled(tree, 'equipped-swap-viettel_dms', 'Chưa có bản cùng family trong hàng chờ')
    expect(text(tree)).toContain('Đã đạt tối đa 3★.')
  })
  it('disables unequip with a full bench and new purchases with no destination', () => {
    const tree = draw(props({ owner: projection([...fullEquipment(), ...fullBench()]), initialView: 'bench' }))
    disabled(tree, 'equipped-unequip-viettel_dms', 'Hàng chờ đã đầy')
    expect(text(tree)).toContain('8/8')
    // An owned SKU upgrade still fits; an unseen ACTIVE SKU cannot use an occupied family or full bench.
    click(button(tree, 'Mở shop'))
    const shop = draw(props({ owner: projection([...fullEquipment(), ...fullBench()]) }))
    expect(action(shop, 'shop-offer-1').props.disabled).toBe(false)
  })
  it('disables bench equip when all equipment slots are occupied by other families', () => {
    const tree = draw(props({ owner: projection([...fullEquipment(), owned('vnpt_tms')]), initialView: 'bench' }))
    disabled(tree, 'bench-equip-vnpt_tms', 'Đã hết ô trang bị')
    expect(text(tree)).toContain('4/4 · hết chỗ')
  })
  it.each(['week', 'already', 'cash', 'max'])('shows capacity disabled reason: %s', kind => {
    const week = kind === 'week' ? 4 : kind === 'max' ? 36 : 10
    const owner = projection([], week, kind === 'already' ? { capacityLevel: 2, capacityUpgradeWeek: 10 } : kind === 'max' ? { capacityLevel: 6, capacityUpgradeWeek: 36 } : {})
    const reason = { week: 'Mở từ tuần 5', already: 'Chỉ nâng một cấp mỗi tuần', cash: 'Không đủ tiền mặt dự thảo', max: 'Đã đạt cấp tối đa' }[kind]!
    disabled(draw(props({ owner, week, cash: kind === 'cash' ? 0 : 500_000_000, initialView: 'bench' })), 'capacity', reason)
  })
  it('confirms sale using actual payments and cancels or escapes without selling', () => {
    const p = props({ owner: projection([owned('viettel_dms', true, 2, { purchasePaymentsVnd: [18_750_000, 30_000_001] })]), initialView: 'bench' })
    const before = structuredClone(p.owner)
    for (const method of ['cancel', 'Escape', 'confirm']) {
      click(action(draw(p), 'equipped-sell-viettel_dms'))
      const tree = draw(p)
      expect(text(tree)).toContain('Bán Tre Xanh DMS 2★ · nhận 19,5 tr')
      if (method === 'cancel') click(button(tree, 'Hủy'))
      else if (method === 'Escape') escape(tree)
      else click(action(tree, 'equipped-sell-confirm-viettel_dms'))
      if (method !== 'confirm') expect(p.onSell).not.toHaveBeenCalled()
    }
    expect(p.onSell).toHaveBeenCalledExactlyOnceWith('viettel_dms')
    expect(p.owner).toEqual(before)
  })
  it('shows suspended equipment, excludes upkeep/stack and dispatches arrears payment', () => {
    const overdue = owned('viettel_dms', true, 1, { lastUpkeepWeek: 9, suspendedFromWeek: 10, arrears: [{ payableId: 'upkeep-9', week: 9, outstandingVnd: 400_000 }] })
    const p = props({ owner: projection([overdue]), initialView: 'bench' })
    const tree = draw(p)
    expect(text(tree)).toContain('Tạm ngưng')
    expect(text(tree)).toContain('Phí CNTT mỗi tuần0đ')
    expect(p.owner!.vendors[0]!.count).toBe(0)
    click(action(tree, 'equipped-arrears-viettel_dms'))
    expect(p.onPayArrears).toHaveBeenCalledExactlyOnceWith('viettel_dms')
    p.cash = 399_999
    disabled(draw(p), 'equipped-arrears-viettel_dms', 'Không đủ tiền trả phí quá hạn')
  })
  it('renders owned-action and capacity errors without mutation', () => {
    const p = props({ owner: projection([owned('viettel_dms', true), owned('viettel_wms')]), initialView: 'bench', actionErrors: { 'sell:viettel_dms': 'Bán thất bại', 'equip:viettel_wms': 'Trang bị thất bại', 'unequip:viettel_dms': 'Tháo thất bại', capacity: 'Nâng cấp thất bại' } })
    const before = structuredClone(p.owner)
    const tree = draw(p)
    for (const message of ['Bán thất bại', 'Trang bị thất bại', 'Tháo thất bại', 'Nâng cấp thất bại']) expect(text(tree)).toContain(message)
    expect(p.owner).toEqual(before)
  })
})

describe('atomic same-family vendor swaps', () => {
  function swapProps() { return props({ owner: projection([owned('viettel_dms', true), owned('viettel_wms', true, 2), owned('viettel_tms', true), owned('vnpt_wms')]), initialView: 'bench' }) }
  it.each([false, true])('previews old/new stars, effects, fee and synergy then dispatches sellReplaced=%s', sellReplaced => {
    const p = swapProps()
    const before = structuredClone(p.owner)
    click(action(draw(p), 'bench-equip-vnpt_wms'))
    const tree = draw(p)
    const preview = one(tree, n => n.props['aria-label'] === 'Xem trước đổi nhà cung cấp')
    for (const value of ['Tre Xanh WMS', 'Mây Biếc WMS', 'Giữ nguyên 2★', '− Hiệu ứng cũ: Hao hụt xử lý −35%', '+ Hiệu ứng mới: Hao hụt xử lý −15%', 'Mất mốc hiệp lực Tre Xanh: 3 → 2 SKU.', 'Bỏ hiệu ứng: Phí CNTT −5%', '+ Mây Biếc: 0 → 1 SKU.', 'Phí 1 tr → 500.000đ/tuần.', 'Sao không chuyển sang nhà cung cấp khác.']) expect(text(preview)).toContain(value)
    expect(text(action(tree, 'swap-sell-vnpt_wms'))).toContain('24 tr')
    expect(p.onSwap).not.toHaveBeenCalled()
    click(action(tree, `swap-${sellReplaced ? 'sell' : 'keep'}-vnpt_wms`))
    expect(p.onSwap).toHaveBeenCalledExactlyOnceWith('vnpt_wms', sellReplaced)
    expect(p.onEquip).not.toHaveBeenCalled()
    expect(p.onSell).not.toHaveBeenCalled()
    expect(p.owner).toEqual(before)
  })
  it.each(['cancel', 'Escape', 'navigation'])('dismisses swap on %s with no callback', method => {
    const p = swapProps()
    click(action(draw(p), 'equipped-swap-viettel_wms'))
    const tree = draw(p)
    if (method === 'cancel') click(button(tree, 'Hủy'))
    if (method === 'Escape') escape(tree)
    if (method === 'navigation') click(button(tree, 'Mở shop'))
    expect(elements(draw(p), n => n.props['aria-label'] === 'Xem trước đổi nhà cung cấp')).toHaveLength(0)
    expect(p.onSwap).not.toHaveBeenCalled()
  })
  it('retains preview after async failure and leaves the equipped item and payments untouched', () => {
    const p = swapProps()
    const before = structuredClone(p.owner)
    click(action(draw(p), 'bench-equip-vnpt_wms'))
    click(action(draw(p), 'swap-keep-vnpt_wms'))
    p.actionErrors = { 'swap:vnpt_wms': 'Đổi không thành công' }
    const tree = draw(p)
    const preview = one(tree, n => n.props['aria-label'] === 'Xem trước đổi nhà cung cấp')
    expect(text(preview)).toContain('Đổi không thành công')
    expect(p.owner).toEqual(before)
    p.pendingAction = 'swap:vnpt_wms'
    disabled(draw(p), 'swap-keep-vnpt_wms', 'Đang xử lý giao dịch, vui lòng chờ')
    disabled(draw(p), 'swap-sell-vnpt_wms', 'Đang xử lý giao dịch, vui lòng chờ')
  })
})

describe('detail, observed estimates and local navigation', () => {
  function detailProps(extra: Partial<TechShopProps> = {}) { return props({ owner: projection([owned('viettel_wms', true)]), initialView: 'effects', initialProductId: 'viettel_wms', ...extra }) }
  it('renders the effect, three-star comparison, impact, payback, synergy and action sections', () => {
    const tree = draw(detailProps({ estimates: { viettel_wms: estimate({ upgrade: { priceVnd: 40_000_000, netSavingVnd: 3_000_000, paybackWeeks: 13.3 } }) } }))
    const dialog = one(tree, n => n.props.role === 'dialog')
    expect(dialog.props['aria-modal']).toBe('false')
    expect(dialog.props['aria-labelledby']).toBe('tech-detail-title')
    expect(dialog.props.tabIndex).toBe(-1)
    for (const value of ['Bản 1★ đang dùng làm gì', 'Hao hụt xử lý −15%', 'Công suất nhặt hàng +5%', 'Sao cao thay sao thấp, không cộng dồn hiệu ứng.', 'Giới hạn hiệu ứng: 75%.', 'Ba bậc sao', 'Đổi gì trong DMS, ERP, HRMS', 'Hao hụt 10%', 'Hao hụt 8%', 'Chỉ phần hao hụt quan sát', 'Phí theo danh mục', 'Không quy nhân sự thành tiền', 'Dựa trên 4 tuần dữ liệu', 'Hao hụt quan sát10 tr/tuần', 'Tiết kiệm trực tiếp+2 tr/tuần', 'Phí duy trì sau hiệp lực500.000đ/tuần', 'Tiết kiệm ròng+1,5 tr/tuần', '≈ 10 tuần', 'Có thể hoàn vốn', '43 tuần còn lại tính cả tuần này', 'Nâng tiếp: thêm 40 tr, ròng thêm +3 tr/tuần', 'hoàn vốn riêng ≈ 13,3 tuần', 'Cửa sổ tiết kiệm ròng dương: 4 tuần.']) expect(text(dialog)).toContain(value)
    expect(elements(dialog, n => n.type === 'tbody')[0]!.props.children).toHaveLength(3)
    expect(text(panel(dialog, 'Hiệp lực nhà cung cấp'))).toContain('Tre Xanh · 1 SKU đủ điều kiện.')
  })
  it.each(['missing', 'loading', 'error', 'no-history', 'zero', 'negative', 'within', 'boundary', 'beyond'])('renders estimate state %s without inventing savings', state => {
    const e = state === 'missing' ? undefined : estimate(state === 'loading' ? { status: 'loading', impacts: [] } : state === 'error' ? { status: 'error', error: 'Thiếu báo cáo', impacts: [] } : state === 'no-history' ? { historyWeeks: 0, impacts: [], paybackWeeks: null } : state === 'zero' ? { netSavingVnd: 0, paybackWeeks: null } : state === 'negative' ? { netSavingVnd: -100_000, paybackWeeks: null } : state === 'boundary' ? { paybackWeeks: 43 } : state === 'beyond' ? { paybackWeeks: 44 } : {})
    const p = detailProps({ estimates: e ? { viettel_wms: e } : {} })
    const tree = draw(p)
    const dialog = one(tree, n => n.props.role === 'dialog')
    const expected = { missing: 'Chưa có ước tính hoàn vốn', loading: 'Đang tải ước tính…', error: 'Không tải được ước tính', 'no-history': 'Chưa đủ lịch sử tiết kiệm ròng dương.', zero: 'Không tính hoàn vốn khi tiết kiệm ròng ≤ 0.', negative: 'Không tính hoàn vốn khi tiết kiệm ròng ≤ 0.', within: 'Có thể hoàn vốn', boundary: 'Có thể hoàn vốn', beyond: 'Khó hoàn vốn' }[state]!
    expect(text(dialog)).toContain(expected)
    expect(text(dialog)).toContain('Ba bậc sao')
    if (state === 'missing' || state === 'no-history') expect(text(dialog)).toContain('Cần dữ liệu quan sát của công ty')
    if (state === 'loading') expect(text(one(dialog, n => n.props.role === 'status'))).toContain('Đang tải')
    if (state === 'error') {
      expect(text(dialog)).toContain('Thiếu báo cáo')
      expect(text(dialog)).toContain('Lệnh nháp của bạn được giữ.')
      click(button(dialog, 'Thử lại ước tính'))
      expect(p.onRetryEstimate).toHaveBeenCalledExactlyOnceWith('viettel_wms')
    }
    if (state === 'within' || state === 'boundary') expect(one(dialog, n => n.props['aria-label'] === 'Hoàn vốn ước tính').props.className).toContain('tc-payback--ok')
    if (state === 'beyond') expect(one(dialog, n => n.props['aria-label'] === 'Hoàn vốn ước tính').props.className).not.toContain('tc-payback--ok')
    if (state === 'negative') expect(text(dialog)).toContain('−100.000đ/tuần')
  })
  it('shows prerequisites and does not infer impacts for advanced passive families', () => {
    const tree = draw(props({ owner: projection([owned('fpt_ai_forecast')]), initialView: 'effects', initialProductId: 'fpt_ai_forecast' }))
    const dialog = one(tree, n => n.props.role === 'dialog')
    for (const value of ['Cần trang bị: DWH.', 'Cần 4 tuần lịch sử.', 'Cần trang bị DWH.', 'Cần 4 tuần dữ liệu.', 'Chưa có dữ liệu tác động. Không suy đoán kết quả từ hiệu ứng danh mục.']) expect(text(dialog)).toContain(value)
  })
  it('shows cumulative active features, locked star timing and an available upgrade inside detail', () => {
    const p = props({ owner: projection([owned('viettel_dms', true, 2)], 9), week: 9, initialView: 'effects', initialProductId: 'viettel_dms' })
    const tree = draw(p)
    const dialog = one(tree, n => n.props.role === 'dialog')
    expect(text(dialog)).toContain('Tính năng sao cao bao gồm các tính năng đã mở ở sao thấp.')
    expect(text(dialog)).toContain('Giá riêng từng SKU')
    expect(text(dialog)).toContain('Giá theo vùng')
    expect(text(dialog)).toContain('Từ tuần 10')
    disabled(dialog, 'detail-offer-1', '3★ mở từ tuần 10')
    p.week = 10; p.owner = projection([owned('viettel_dms', true, 2)])
    draw(p)
    click(action(draw(p), 'detail-offer-1'))
    click(button(one(draw(p), n => n.props.role === 'dialog'), 'Xác nhận mua'))
    expect(p.onBuy).toHaveBeenCalledExactlyOnceWith({ type: 'BUY_OFFER', offerId: 'offer-1', equip: true })
  })
  it.each(['close', 'Escape'])('opens shop detail and restores focus on %s', method => {
    const p = props()
    const focus = vi.fn()
    const open = one(offerCard(draw(p)), n => n.type === 'button' && n.props['aria-label'] === 'Chi tiết Tre Xanh DMS')
    open.props.onClick({ currentTarget: { focus } })
    const tree = draw(p)
    const dialog = one(tree, n => n.props.role === 'dialog')
    expect(text(dialog)).toContain('Bản chào bán')
    if (method === 'close') click(one(dialog, n => n.type === 'button' && n.props['aria-label'] === 'Đóng chi tiết'))
    else expect(escape(tree).stopPropagation).toHaveBeenCalledOnce()
    expect(elements(draw(p), n => n.props.role === 'dialog')).toHaveLength(0)
    expect(focus).toHaveBeenCalledExactlyOnceWith()
    expect(p.onBuy).not.toHaveBeenCalled()
  })
  it('navigates from an unowned detail to its shop offer confirmation', () => {
    const p = props({ initialView: 'effects', initialProductId: 'viettel_dms' })
    click(button(one(draw(p), n => n.props.role === 'dialog'), 'Xem ô 1 trong shop'))
    const tree = draw(p)
    expect(text(tree)).toContain('ERP · Shop công nghệ')
    expect(elements(tree, n => n.props.role === 'dialog')).toHaveLength(0)
    expect(button(offerCard(tree), 'Xác nhận mua')).toBeDefined()
  })
  it('navigates shop/bench/effects locally, selects a product and dispatches ERP back only explicitly', () => {
    const p = props({ owner: projection([owned('viettel_dms', true), owned('vnpt_wms')]) })
    click(button(draw(p), 'Công nghệ của tôi'))
    expect(button(draw(p), 'Công nghệ của tôi').props['aria-current']).toBe('page')
    click(button(draw(p), 'Tác động công nghệ'))
    let tree = draw(p)
    expect(text(tree)).toContain('Chọn công nghệ để xem')
    const select = one(tree, n => n.type === 'button' && n.props['aria-label'] === 'Xem chi tiết Mây Biếc WMS 1 sao')
    select.props.onClick({ currentTarget: { focus: vi.fn() } })
    tree = draw(p)
    expect(one(tree, n => n.type === 'button' && n.props['aria-label'] === 'Xem chi tiết Mây Biếc WMS 1 sao').props['aria-current']).toBe('true')
    expect(text(one(tree, n => n.props.role === 'dialog'))).toContain('Trong hàng chờ')
    click(button(tree, 'Mở shop'))
    expect(elements(draw(p), n => n.props.role === 'dialog')).toHaveLength(0)
    expect(p.onBack).not.toHaveBeenCalled()
    click(button(draw(p), '← Về ERP'))
    expect(p.onBack).toHaveBeenCalledExactlyOnceWith()
  })
  it('renders empty effects list and detail and returns to the shop', () => {
    const p = props({ initialView: 'effects' })
    const tree = draw(p)
    expect(text(tree)).toContain('Chưa có công nghệ nào')
    expect(text(tree)).toContain('Chưa có gì để xem')
    click(button(panel(tree, 'Chi tiết công nghệ'), 'Đến cửa hàng'))
    expect(text(draw(p))).toContain('ERP · Shop công nghệ')
  })
})

describe('W17 tech shop gate render evidence', () => {
  it('S01 renders a 2P WMS upgrade and one equipped stack after purchase', () => {
    const offer: TechShopState['offers'][number] = { offerId: 'wms-upgrade', slot: 2, generatedWeek: 10, refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_wms', targetStars: 2, priceVnd: 40_000_000 }
    const offers = projection([owned('viettel_wms', true)]).company.shop.offers
    offers[1] = offer
    const before = draw(props({ owner: projection([owned('viettel_wms', true)], 10, {}, { offers }) }))
    const card = offerCard(before, 2)
    expect(html(card)).toContain('Nâng cấp 1★ → 2★')
    expect(text(card)).toContain('40 tr')
    expect(text(card)).toContain('2 × 20 tr giá gốc')
    resetHooks()
    const after = draw(props({ owner: projection([owned('viettel_wms', true, 2)]), initialView: 'effects', initialProductId: 'viettel_wms' }))
    const dialog = one(after, n => n.props.role === 'dialog')
    expect(text(dialog)).toContain('Bản 2★ đang dùng làm gì')
    expect(text(dialog)).toContain('Hao hụt xử lý −35%')
    expect(text(panel(dialog, 'Hiệp lực nhà cung cấp'))).toContain('1 SKU đủ điều kiện')
    expect(html(after)).toContain('Tre Xanh WMS')
    expect(text(after)).toContain('60 tr')
  })
  it('S08 renders only the effective passive level with caps and no active controls', () => {
    const tree = draw(props({ owner: projection([owned('viettel_wms', true, 3)]), initialView: 'effects', initialProductId: 'viettel_wms' }))
    const dialog = one(tree, n => n.props.role === 'dialog')
    const effective = one(dialog, n => n.type === 'section' && text(n).includes('Bản 3★ đang dùng làm gì'))
    expect(html(effective)).toContain('Hao hụt xử lý −65%')
    expect(text(effective)).not.toContain('Hao hụt xử lý −35%')
    expect(text(effective)).toContain('Giới hạn hiệu ứng: 75%')
    expect(text(effective)).toContain('Sao cao thay sao thấp, không cộng dồn hiệu ứng')
    expect(text(effective)).toContain('không có màn hình riêng')
    expect(elements(effective, n => n.type === 'button' || n.type === 'input' || n.type === 'select')).toHaveLength(0)
  })
  it('S11 renders locked unsold and sold slots and the following unlocked refill', () => {
    const original = projection().company.shop.offers
    const sold: TechShopState['offers'][number] = { offerId: 'sold-wms', slot: 2, generatedWeek: 10, refreshIndex: 0, status: 'SOLD', productId: 'viettel_wms', targetStars: 1, priceVnd: 20_000_000 }
    const offers = original.map((offer, i) => i === 1 ? sold : offer)
    const tree = draw(props({ owner: projection([], 10, {}, { offers, lockedForWeek: 11 }) }))
    expect(html(offerCard(tree, 1))).toContain('Giữ sang vòng sau')
    expect(text(offerCard(tree, 2))).toContain('tuần sau sẽ có đề xuất mới')
    disabled(tree, 'shop-sold-wms', 'Đã bán')
    expect(text(tree)).toContain('Đã khóa · giữ tới tuần 11')
    resetHooks()
    const refilled: TechShopState['offers'][number] = { ...sold, offerId: 'refilled-wms', generatedWeek: 11, status: 'AVAILABLE' }
    const next = draw(props({ week: 11, owner: projection([], 11, {}, { offers: offers.map((offer, i) => i === 1 ? refilled : offer) }) }))
    expect(action(next, 'shop-offer-1').props.disabled).toBe(false)
    expect(action(next, 'shop-refilled-wms').props.disabled).toBe(false)
    expect(action(next, 'lock').props['aria-pressed']).toBe(false)
  })
  it('S15 disables Cloud equip at capacity without promising extra slots', () => {
    const tree = draw(props({ owner: projection([...fullEquipment(), owned('vnpt_cloud')]), initialView: 'bench' }))
    expect(html(tree)).toContain('4/4')
    disabled(tree, 'bench-equip-vnpt_cloud', 'Đã hết ô trang bị')
    expect(text(panel(tree, 'Năng lực CNTT'))).toContain('Cloud không tự thêm ô.')
  })
})

describe('safe integer VND and exported HUD controls', () => {
  it('calculates draft HUD cash and shortcut payload', () => {
    expect(text(<TechDraftCash cash={38_000_000} draftCost={15_000_000} />)).toBe('Tiền mặt 38 tr → 23 tr (dự thảo)')
    expect(text(<TechDraftCash cash={38_000_000} draftCost={0} />)).toBe('Tiền mặt 38 tr')
    expect(text(<TechDraftCash cash={1_000_000} draftCost={2_000_000} />)).toContain('−1 tr')
    const onOpen = vi.fn()
    click(TechShopShortcut({ onOpen }))
    expect(onOpen).toHaveBeenCalledExactlyOnceWith()
  })
  it('sums safely with BigInt intermediates, exact cancellation and actual paid amounts', () => {
    expect(totalVnd([])).toBe(0)
    expect(totalVnd([Number.MAX_SAFE_INTEGER, 1, -1])).toBe(Number.MAX_SAFE_INTEGER)
    expect(totalVnd([Number.MIN_SAFE_INTEGER, -1, 1])).toBe(Number.MIN_SAFE_INTEGER)
    expect(totalVnd([38_000_000, -15_000_000])).toBe(23_000_000)
    expect(paid(owned('viettel_dms', false, 2, { purchasePaymentsVnd: [18_750_000, 30_000_001] }))).toBe(48_750_001)
  })
  it.each([[[Number.MAX_SAFE_INTEGER, 1]], [[Number.MIN_SAFE_INTEGER, -1]], [[1.5]], [[NaN]], [[Infinity]], [[Number.MAX_SAFE_INTEGER + 1]]])('rejects unsafe VND sum %j', values => {
    expect(() => totalVnd(values)).toThrow(RangeError)
  })
  it('computes exact ratios without floating point intermediate overflow and floors refunds', () => {
    expect(ratioVnd(Number.MAX_SAFE_INTEGER, 10_000)).toBe(Number.MAX_SAFE_INTEGER)
    expect(ratioVnd(48_750_001, 4000)).toBe(19_500_000)
    expect(ratioVnd(15_000_000, 12_500)).toBe(18_750_000)
  })
  it.each([[Number.MAX_SAFE_INTEGER, 20_000], [Number.MIN_SAFE_INTEGER, 20_000], [1.5, 4000], [1, 1.5], [Infinity, 1], [1, NaN]])('rejects unsafe VND ratio %s at %s bps', (value, bps) => {
    expect(() => ratioVnd(value, bps)).toThrow(RangeError)
  })
  it('fails closed when individually valid owned investments exceed safe aggregate money', () => {
    const owner = projection([owned('viettel_wms', true, 1, { purchasePaymentsVnd: [Number.MAX_SAFE_INTEGER] }), owned('viettel_tms', true)])
    const p = props({ owner })
    const tree = draw(p)
    expect(text(tree)).toContain('Số tiền vượt giới hạn an toàn')
    expect(elements(tree, n => n.type === Action)).toHaveLength(0)
    click(button(tree, 'Thử lại'))
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith()
  })
})
