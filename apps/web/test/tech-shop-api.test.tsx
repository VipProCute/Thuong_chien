import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GetStateResponseSchema, PutDraftResponseSchema, TechContentSchema, TechFeatureSchema, TechOwnerProjectionSchema, type Command, type OwnerMatchState, type TechCommand, type TechOwnedProduct } from '@tc/contracts'
import { betaTech } from '../../../packages/content/src/beta-tech.ts'
import { commandTargetKey, reduceDraft } from '../src/api/draft.ts'
import { techActionKey, techShopProps } from '../src/api/techShop.tsx'
import TechShop, { type TechShopProps } from '../src/screens/tech-shop/index.tsx'
import { Action } from '../src/screens/tech-shop/presentation.tsx'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))

type Props = Record<string, any>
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
function click(control: ReactElement<Props>) {
  expect(control.props.disabled).not.toBe(true)
  control.props.onClick()
}
const draw = (props: TechShopProps) => renderHooks(() => TechShop(props))
const content = TechContentSchema.parse(betaTech)
function owned(productId: string, equipped = false, stars: TechOwnedProduct['stars'] = 1): TechOwnedProduct {
  const product = content.products.find(p => p.id === productId)!
  const family = content.families.find(f => f.id === product.familyId)!
  return { productId, familyId: product.familyId, vendorId: product.vendorId, stars, equipped,
    purchasePaymentsVnd: Array.from({ length: stars }, (_, i) => family.basePriceVnd * (i + 1)),
    lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }
}
function owner(products: TechOwnedProduct[] = []) {
  const current = products.find(p => p.productId === 'viettel_dms')
  return TechOwnerProjectionSchema.parse({
    company: { companyId: 'player', capacityLevel: 1, capacityUpgradeWeek: 0,
      everOwnedActiveFamilies: [...new Set(products.filter(p => ['dms', 'erp', 'hrms'].includes(p.familyId)).map(p => p.familyId))], products,
      shop: { week: 10, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
        offers: Array.from({ length: 5 }, (_, index) => index === 0 && current?.stars !== 3
          ? { offerId: 'offer-1', slot: 1, generatedWeek: 10, refreshIndex: 0, status: 'AVAILABLE', productId: 'viettel_dms', targetStars: (current?.stars ?? 0) + 1, priceVnd: content.families.find(f => f.id === 'dms')!.basePriceVnd * ((current?.stars ?? 0) + 1) }
          : { offerId: `offer-${index + 1}`, slot: index + 1, generatedWeek: 10, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' }) } },
    features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) || products.some(p => {
      const family = content.families.find(f => f.id === p.familyId)!
      return p.equipped && family.kind === 'ACTIVE' && family.stars.slice(0, p.stars).some(star => star.features.includes(feature))
    }) })), vendors: [],
  })
}
function state(tech: OwnerMatchState['tech'] = owner(), cash = 500_000_000): OwnerMatchState {
  return GetStateResponseSchema.parse({ state: {
    matchId: 'tech-api', contentVersion: 'an-phu-beta', round: 10, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 2, weeks: 52,
    company: { id: 'player', name: 'Player', profile: 'PLAYER', cash, regionId: 'R1', categoryId: 'C1', partnerOutletIds: [], warehouseCapacityUnits: 0,
      policies: { priceIndexBps: 10_000, prices: [], deliveryLimits: [], replenishment: [] }, workforce: [] },
    competitors: [], inventoryLots: [], purchaseOrders: [], gtOrders: [], receivables: [], payables: [],
    ledgerBalances: { companyId: 'player', balances: Object.fromEntries(['cash', 'inventory', 'receivable', 'payable', 'equity', 'revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance'].map(account => [account, 0])) },
    ...(tech ? { tech } : {}),
  } }).state
}
type Input = Parameters<typeof techShopProps>[0]
function input(overrides: Partial<Input> = {}): Input {
  return { state: state(), preview: null, content, draft: { commands: [], add: vi.fn(), remove: vi.fn(), undo: vi.fn(), canUndo: false },
    rejected: [], pending: false, error: null, onRetry: vi.fn(), onBack: vi.fn(), ...overrides }
}
const emptyDraft = () => ({ commands: [] as Command[], history: [] as Command[][], idempotencyKey: 'initial' })
const targets: Array<[TechCommand, string, string]> = [
  [{ type: 'BUY_OFFER', offerId: 'offer-1', equip: true }, 'offer-1', 'offer-1'],
  [{ type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: false }, 'viettel_dms', 'direct:viettel_dms'],
  [{ type: 'REROLL_SHOP' }, 'shop', 'reroll'],
  [{ type: 'LOCK_SHOP', locked: true }, 'shop', 'lock'],
  [{ type: 'SET_TECH_FOCUS', productId: 'viettel_dms' }, 'shop', 'focus'],
  [{ type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced: false }, 'vnpt_wms', 'equip:vnpt_wms'],
  [{ type: 'UNEQUIP_TECH', productId: 'viettel_dms' }, 'viettel_dms', 'unequip:viettel_dms'],
  [{ type: 'SELL_TECH', productId: 'viettel_dms' }, 'viettel_dms', 'sell:viettel_dms'],
  [{ type: 'UPGRADE_IT_CAPACITY' }, 'company', 'capacity'],
  [{ type: 'PAY_TECH_ARREARS', productId: 'viettel_dms' }, 'viettel_dms', 'arrears:viettel_dms'],
]
const callbacks: Array<[string, (props: TechShopProps) => void, TechCommand]> = [
  ['buy', p => p.onBuy({ type: 'BUY_OFFER', offerId: 'offer-1', equip: true }), { type: 'BUY_OFFER', offerId: 'offer-1', equip: true }],
  ['buy to bench', p => p.onBuy({ type: 'BUY_OFFER', offerId: 'offer-1', equip: false }), { type: 'BUY_OFFER', offerId: 'offer-1', equip: false }],
  ['direct buy', p => p.onBuyDirect({ type: 'BUY_DIRECT_ACTIVE', productId: 'misa_erp', equip: true }), { type: 'BUY_DIRECT_ACTIVE', productId: 'misa_erp', equip: true }],
  ['reroll', p => p.onReroll(), { type: 'REROLL_SHOP' }],
  ['lock', p => p.onLock(true), { type: 'LOCK_SHOP', locked: true }],
  ['unlock', p => p.onLock(false), { type: 'LOCK_SHOP', locked: false }],
  ['focus', p => p.onFocus('viettel_dms'), { type: 'SET_TECH_FOCUS', productId: 'viettel_dms' }],
  ['clear focus', p => p.onFocus(null), { type: 'SET_TECH_FOCUS', productId: null }],
  ['equip', p => p.onEquip('vnpt_wms'), { type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced: false }],
  ['unequip', p => p.onUnequip('viettel_dms'), { type: 'UNEQUIP_TECH', productId: 'viettel_dms' }],
  ['sell', p => p.onSell('viettel_dms'), { type: 'SELL_TECH', productId: 'viettel_dms' }],
  ['swap and keep', p => p.onSwap('vnpt_wms', false), { type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced: false }],
  ['swap and sell', p => p.onSwap('vnpt_wms', true), { type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced: true }],
  ['capacity', p => p.onUpgradeCapacity(), { type: 'UPGRADE_IT_CAPACITY' }],
  ['arrears', p => p.onPayArrears('viettel_dms'), { type: 'PAY_TECH_ARREARS', productId: 'viettel_dms' }],
]
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=10`); resetHooks() })

describe('tech command targets and ordered draft reducer', () => {
  it.each(targets)('uses stable target and action keys for %j', (command, target, actionKey) => {
    expect(commandTargetKey(command)).toBe(target)
    expect(techActionKey(command)).toBe(actionKey)
  })
  it('does not include mutable payloads in target keys', () => {
    for (const command of [
      { type: 'BUY_OFFER', offerId: 'offer-1', equip: false },
      { type: 'BUY_DIRECT_ACTIVE', productId: 'viettel_dms', equip: true },
      { type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced: true },
      { type: 'LOCK_SHOP', locked: false },
      { type: 'SET_TECH_FOCUS', productId: null },
    ] satisfies TechCommand[]) {
      const original = targets.find(([item]) => item.type === command.type)!
      expect(commandTargetKey(command)).toBe(original[1])
      expect(techActionKey(command)).toBe(original[2])
    }
  })
  it.each(targets)('appends duplicate tech adds but replaces explicitly for %j', command => {
    const first = reduceDraft(emptyDraft(), { type: 'add', command })
    const twice = reduceDraft(first, { type: 'add', command })
    expect(twice.commands).toEqual([command, command])
    expect(first.commands).toEqual([command])
    const replaced = reduceDraft(twice, { type: 'replace', targetKey: commandTargetKey(command), command })
    expect(replaced.commands).toEqual([command, command])
    expect(reduceDraft(first, { type: 'replace', command }).commands).toEqual([command])
    expect(twice.history).toEqual([[], [command]])
    expect(new Set([first.idempotencyKey, twice.idempotencyKey, replaced.idempotencyKey]).size).toBe(3)
  })
  it('preserves mixed order, distinct targets and command types when replacing one payload', () => {
    const buy: Command = { type: 'BUY_OFFER', offerId: 'offer-1', equip: true }
    const other: Command = { ...buy, offerId: 'offer-2' }
    const commands: Command[] = [buy, { type: 'REROLL_SHOP' }, other, buy, { type: 'SET_TECH_FOCUS', productId: 'viettel_dms' }, { type: 'LOCK_SHOP', locked: true }]
    const original = commands.reduce((draft, command) => reduceDraft(draft, { type: 'add', command }), emptyDraft())
    expect(original.commands).toEqual(commands)
    const replacement: Command = { ...buy, equip: false }
    const changed = reduceDraft(original, { type: 'replace', targetKey: 'offer-1', command: replacement })
    expect(changed.commands).toEqual([replacement, ...commands.slice(1)])
    const focus: Command = { type: 'SET_TECH_FOCUS', productId: null }
    const unfocused = reduceDraft(changed, { type: 'replace', command: focus })
    expect(unfocused.commands).toEqual([replacement, ...commands.slice(1, 4), focus, commands[5]])
    expect(reduceDraft(unfocused, { type: 'undo' }).commands).toEqual(changed.commands)
    expect(reduceDraft(changed, { type: 'undo' }).commands).toEqual(commands)
  })
  it('removes only the indexed duplicate and undo restores its order with a fresh request key', () => {
    const commands = [targets[0]![0], targets[2]![0], targets[0]![0]]
    const original = { ...emptyDraft(), commands }
    const removed = reduceDraft(original, { type: 'remove', index: 2 })
    expect(removed.commands).toEqual(commands.slice(0, 2))
    expect(original.commands).toEqual(commands)
    const restored = reduceDraft(removed, { type: 'undo' })
    expect(restored.commands).toEqual(commands)
    expect(restored.history).toEqual([])
    expect(restored.idempotencyKey).not.toBe(removed.idempotencyKey)
    expect(removed.idempotencyKey).not.toBe(original.idempotencyKey)
    expect(reduceDraft(restored, { type: 'undo' })).toBe(restored)
  })
  it.each([-1, 3, 0.5, NaN])('ignores invalid removal index %s without adding undo history', index => {
    const original = { ...emptyDraft(), commands: [targets[0]![0]] }
    expect(reduceDraft(original, { type: 'remove', index })).toBe(original)
  })
})

describe('owner API to tech shop props', () => {
  it('uses the server preview for board and cash without applying purchases or reroll costs twice', () => {
    const base = state()
    const preview = state(owner([owned('viettel_dms', true, 2), owned('vnpt_wms')]), 123_456_789)
    const args = input({ state: base, preview })
    args.draft.commands = [targets[0]![0], targets[2]![0], targets[2]![0]]
    const before = structuredClone({ base, preview })
    const p = techShopProps(args)
    expect(p.owner).toBe(preview.tech)
    expect(p.content).toBe(content)
    expect(p.cash).toBe(500_000_000)
    expect(p.draftCash).toBe(123_456_789)
    expect(p.week).toBe(10)
    expect(p.weeksTotal).toBe(52)
    expect(p.draftPurchases).toEqual([])
    expect(p.draftDirectPurchases ?? []).toEqual([])
    expect(p.estimates).toBeUndefined()
    const markup = renderToStaticMarkup(<>{p.draftLedger}</>)
    expect(markup).toContain('500 tr')
    expect(markup).toContain('123,5 tr')
    expect(markup).toContain('(dự thảo)')
    expect({ base, preview }).toEqual(before)
    expect(args.draft.add).not.toHaveBeenCalled()
  })
  it('preserves a zero server draft balance instead of falling back to committed cash', () => {
    const p = techShopProps(input({ preview: state(owner(), 0) }))
    expect(p.draftCash).toBe(0)
    expect(text(p.draftLedger)).toContain('500 tr → 0đ (dự thảo)')
  })
  it('falls back to committed tech and legacy duration when no preview or weeks exists', () => {
    const base = state()
    delete base.weeks
    const p = techShopProps(input({ state: base }))
    expect(p.owner).toBe(base.tech)
    expect(p.draftCash).toBeUndefined()
    expect(p.weeksTotal).toBe(12)
    expect(text(p.draftLedger)).toContain('Chưa có giao dịch nháp.')
    expect(text(p.draftLedger)).not.toContain('(dự thảo)')
  })
  it('returns no owner for legacy responses without a tech view', () => {
    const legacy = state()
    delete legacy.tech
    expect(techShopProps(input({ state: legacy })).owner).toBeNull()
  })
  it.each(callbacks)('dispatches exact %s command through the shared draft', (_, invoke, expected) => {
    const args = input()
    const before = structuredClone(args.state)
    invoke(techShopProps(args))
    expect(args.draft.add).toHaveBeenCalledExactlyOnceWith(expected)
    expect(args.state).toEqual(before)
  })
  it('forwards back, retry and estimate retry without fabricating an estimate request', () => {
    const args = input()
    const p = techShopProps(args)
    p.onBack(); p.onRetry(); p.onRetryEstimate('viettel_dms')
    expect(args.onBack).toHaveBeenCalledExactlyOnceWith()
    expect(args.onRetry).toHaveBeenCalledTimes(2)
    expect(args.draft.add).not.toHaveBeenCalled()
  })
  it.each([true, false])('routes an owned upgrade through BUY_OFFER, preserving equipped=%s', equipped => {
    const args = input({ state: state(owner([owned('viettel_dms', equipped)])) })
    const p = techShopProps(args)
    const before = structuredClone(args.state)
    click(action(draw(p), 'shop-offer-1'))
    expect(text(draw(p))).toContain('Nâng cấp tại chỗ, không tốn thêm ô')
    click(button(draw(p), 'Xác nhận mua'))
    expect(args.draft.add).toHaveBeenCalledExactlyOnceWith({ type: 'BUY_OFFER', offerId: 'offer-1', equip: equipped })
    expect(args.state).toEqual(before)
  })
  it.each([true, false])('routes an atomic vendor swap through EQUIP_TECH with sellReplaced=%s', sellReplaced => {
    const args = input({ state: state(owner([owned('viettel_wms', true, 2), owned('vnpt_wms')])) })
    const p = { ...techShopProps(args), initialView: 'bench' as const }
    const before = structuredClone(args.state)
    click(action(draw(p), 'bench-equip-vnpt_wms'))
    expect(args.draft.add).not.toHaveBeenCalled()
    click(action(draw(p), `swap-${sellReplaced ? 'sell' : 'keep'}-vnpt_wms`))
    expect(args.draft.add).toHaveBeenCalledExactlyOnceWith({ type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced })
    expect(args.state).toEqual(before)
  })
})

describe('server rejection display, locks and undo', () => {
  it('maps every rejected tech command to its inline action and ignores non-tech rejections', () => {
    const commands: Command[] = [...targets.map(([command]) => command), { type: 'SET_PRICE', skuId: 'SKU1', priceVnd: 1 }]
    const response = PutDraftResponseSchema.parse({ draft: { round: 10, expectedVersion: 2, idempotencyKey: 'rejected', commands }, version: 3,
      accepted: [], rejected: commands.map((command, index) => ({ command, reason: `Server rejection ${index}` })) })
    const args = input({ rejected: response.rejected })
    args.draft.commands = commands
    const p = techShopProps(args)
    targets.forEach(([, , key], index) => expect(p.actionErrors?.[key]).toBe(`Server rejection ${index}`))
    expect(p.actionErrors?.['swap:vnpt_wms']).toBe('Server rejection 5')
    expect(Object.keys(p.actionErrors!)).toHaveLength(11)
    const rows = elements(p.draftLedger, n => n.type === 'li')
    expect(rows).toHaveLength(10)
    const rejections = elements(p.draftLedger, n => String(n.props.className).split(' ').includes('tc-tech-rejection'))
    expect(rejections).toHaveLength(10)
    rows.forEach((row, index) => {
      expect(elements(row, n => n.props.role === 'alert')).toHaveLength(0)
      expect(rejections[index]!.props.role).toBe('alert')
      expect(text(rejections[index])).toContain(text(one(row, n => n.type === 'span')))
      expect(text(rejections[index])).toContain(`Server rejection ${index}`)
    })
    expect(text(p.draftLedger)).not.toContain('Server rejection 10')
    expect(text(p.draftLedger)).not.toMatch(/Viettel|VNPT|MISA/)
  })
  it('shows one separate rejection for duplicate rerolls without attributing it to either ledger occurrence', () => {
    const command: TechCommand = { type: 'REROLL_SHOP' }
    const commands = [command, command]
    const reason = 'Không đủ tiền mặt'
    const response = PutDraftResponseSchema.parse({ draft: { round: 10, expectedVersion: 2, idempotencyKey: 'duplicate-rerolls', commands }, version: 3,
      accepted: [command], rejected: [{ command, reason }] })
    const args = input({ rejected: response.rejected })
    args.draft.commands = commands
    const p = techShopProps(args)
    const rows = elements(p.draftLedger, n => n.type === 'li')
    expect(rows).toHaveLength(2)
    rows.forEach(row => expect(elements(row, n => n.props.role === 'alert')).toHaveLength(0))
    const rejections = elements(p.draftLedger, n => String(n.props.className).split(' ').includes('tc-tech-rejection'))
    expect(rejections).toHaveLength(1)
    expect(rejections[0]!.props.role).toBe('alert')
    expect(text(rejections[0])).toContain('Thuê tư vấn tìm giải pháp')
    expect(text(rejections[0])).toContain(reason)
    expect(elements(p.draftLedger, n => n.props.role === 'alert')).toHaveLength(1)
    expect(p.actionErrors?.reroll).toBe(reason)
  })
  it.each(['Không đủ tiền mặt', 'Hàng chờ đã đầy'])('shows server rejection inline without changing ownership or cash: %s', reason => {
    const command = targets[0]![0]
    const args = input({ rejected: [{ command, reason }] })
    args.draft.commands = [command]
    const before = structuredClone(args.state)
    const tree = draw(techShopProps(args))
    const card = one(tree, n => n.type === 'article' && String(n.props['aria-label']).endsWith('· ô 1'))
    expect(text(one(card, n => n.props.role === 'alert'))).toContain(reason)
    expect(card.props.className).toContain('tc-offer--error')
    expect(text(tree)).toContain('500 tr')
    expect(args.state).toEqual(before)
    expect(args.draft.add).not.toHaveBeenCalled()
  })
  it('shows swap server errors on the atomic confirmation as well as the equipment action', () => {
    const command: TechCommand = { type: 'EQUIP_TECH', productId: 'vnpt_wms', sellReplaced: false }
    const args = input({ state: state(owner([owned('viettel_wms', true), owned('vnpt_wms')])), rejected: [{ command, reason: 'Hàng chờ đã đầy' }] })
    const p = { ...techShopProps(args), initialView: 'bench' as const }
    click(action(draw(p), 'bench-equip-vnpt_wms'))
    const confirmation = one(draw(p), n => n.props['aria-label'] === 'Xem trước đổi nhà cung cấp')
    expect(text(one(confirmation, n => n.props.role === 'alert'))).toContain('Hàng chờ đã đầy')
    expect(args.draft.add).not.toHaveBeenCalled()
  })
  it.each(['pending', 'locked', 'error'] as const)('blocks every economy callback while %s', kind => {
    const args = input(kind === 'pending' ? { pending: true } : kind === 'locked' ? { lockedReason: 'Đã chốt kế hoạch' } : { error: 'Phiên bản đã thay đổi' })
    args.draft.commands = [targets[0]![0]]
    args.draft.canUndo = true
    const p = techShopProps(args)
    callbacks.forEach(([, invoke]) => invoke(p))
    expect(args.draft.add).not.toHaveBeenCalled()
    if (kind === 'pending') {
      expect(p.pendingAction).toBeTruthy()
      expect(text(one(p.draftLedger, n => n.props.role === 'status'))).toContain('Đang kiểm tra')
    } else expect(p.lockedReason).toBeTruthy()
    for (const id of ['shop-offer-1', 'reroll', 'lock']) expect(action(draw(p), id).props.disabled).toBe(true)
    const ledgerButtons = elements(p.draftLedger, n => n.type === 'button' && n.props.children !== 'Tải lại và thử lại')
    expect(ledgerButtons).toHaveLength(2)
    expect(ledgerButtons.every(n => Boolean(n.props.disabled))).toBe(kind !== 'error')
    if (kind !== 'error') {
      ledgerButtons.forEach(n => n.props.onClick())
      p.onUndoPurchase('offer-1')
      expect(args.draft.remove).not.toHaveBeenCalled()
      expect(args.draft.undo).not.toHaveBeenCalled()
    }
  })
  it('keeps an errored draft recoverable through retry, removing a command and undo', () => {
    const args = input({ error: 'Phiên bản đã thay đổi; tải lại và thử lại' })
    args.draft.commands = [targets[0]![0]]
    args.draft.canUndo = true
    const p = techShopProps(args)
    expect(text(one(p.draftLedger, n => n.props.role === 'alert'))).toContain(args.error)
    expect(p.notice?.text).toBe(args.error)
    click(button(p.draftLedger, 'Tải lại và thử lại'))
    click(button(p.draftLedger, 'Hoàn tác lệnh'))
    click(button(p.draftLedger, 'Hoàn tác thay đổi cuối'))
    expect(args.onRetry).toHaveBeenCalledExactlyOnceWith()
    expect(args.draft.remove).toHaveBeenCalledExactlyOnceWith(0)
    expect(args.draft.undo).toHaveBeenCalledExactlyOnceWith()
  })
  it('retains original mixed-draft indexes and labels every tech transaction in order', () => {
    const args = input()
    args.draft.commands = [{ type: 'SET_PRICE', skuId: 'SKU1', priceVnd: 1 }, ...targets.map(([command]) => command)]
    args.draft.canUndo = true
    const p = techShopProps(args)
    const rows = elements(p.draftLedger, n => n.type === 'li')
    expect(rows).toHaveLength(10)
    rows.forEach((row, index) => {
      const control = one(row, n => n.type === 'button')
      expect(control.props['aria-label']).toMatch(new RegExp(`^Bỏ lệnh ${index + 2}: `))
      click(control)
      expect(args.draft.remove).toHaveBeenLastCalledWith(index + 1)
    })
    click(button(p.draftLedger, 'Hoàn tác thay đổi cuối'))
    expect(args.draft.undo).toHaveBeenCalledExactlyOnceWith()
  })
  it('undo-purchase callbacks remove the last matching command, not an earlier duplicate or another command type', () => {
    const args = input()
    const buy = targets[0]![0]
    const direct = targets[1]![0]
    args.draft.commands = [buy, direct, buy, { type: 'SELL_TECH', productId: 'viettel_dms' }, direct]
    const p = techShopProps(args)
    p.onUndoPurchase('offer-1')
    p.onUndoDirectPurchase('viettel_dms')
    expect(args.draft.remove).toHaveBeenNthCalledWith(1, 2)
    expect(args.draft.remove).toHaveBeenNthCalledWith(2, 4)
    p.onUndoPurchase('missing')
    p.onUndoDirectPurchase('misa_erp')
    expect(args.draft.remove).toHaveBeenCalledTimes(2)
  })
  it('connects ledger removal and undo to the reducer without losing mixed-command order', () => {
    const commands: Command[] = [{ type: 'SET_PRICE', skuId: 'SKU1', priceVnd: 1 }, targets[0]![0], targets[2]![0], targets[0]![0]]
    let current = commands.reduce((draft, command) => reduceDraft(draft, { type: 'add', command }), emptyDraft())
    const args = input()
    const props = () => techShopProps({ ...args, draft: { ...args.draft, commands: current.commands, canUndo: current.history.length > 0,
      remove: index => { current = reduceDraft(current, { type: 'remove', index }) },
      undo: () => { current = reduceDraft(current, { type: 'undo' }) } } })
    const lastRow = elements(props().draftLedger, n => n.type === 'li').at(-1)!
    click(one(lastRow, n => n.type === 'button'))
    expect(current.commands).toEqual(commands.slice(0, 3))
    expect(elements(props().draftLedger, n => n.type === 'li')).toHaveLength(2)
    click(button(props().draftLedger, 'Hoàn tác thay đổi cuối'))
    expect(current.commands).toEqual(commands)
    expect(elements(props().draftLedger, n => n.type === 'li')).toHaveLength(3)
    props().onUndoPurchase('offer-1')
    expect(current.commands).toEqual(commands.slice(0, 3))
    click(button(props().draftLedger, 'Hoàn tác thay đổi cuối'))
    expect(current.commands).toEqual(commands)
  })
  it('disables global undo when there is no history', () => {
    const p = techShopProps(input())
    expect(button(p.draftLedger, 'Hoàn tác thay đổi cuối').props.disabled).toBe(true)
  })
})
