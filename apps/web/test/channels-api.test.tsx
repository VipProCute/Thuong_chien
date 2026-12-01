import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { CommandSchema, fixtureBetaContent, fixtureBetaMatchState, GetStateResponseSchema, OwnerChannelStateSchema, PublicContentSchema, TechFeatureSchema, type ChannelCommand, type Command } from '@tc/contracts'
import { channelsProps } from '../src/api/channels.ts'
import { reduceDraft } from '../src/api/draft.ts'
import Channels from '../src/screens/channels/index.tsx'
import DmsScreen from '../src/screens/dms/index.tsx'
import { channelInventory, channelProducts, channelSiteViews, channelStars } from '../src/screens/channels/selectors.ts'
import { Action, NumberControl } from '../src/screens/channels/presentation.tsx'

const { cohorts: _cohorts, market: _market, onlineReach: _reach, events: _events, eventRules: _eventRules, ...publicData } = fixtureBetaContent
const content = PublicContentSchema.parse(publicData)
const companyId = 'company_player'
const skuId = 'noodle_cup'
const siteId = 'site_factory'
export function channelOwnerFixture() {
  const engine = fixtureBetaMatchState
  return GetStateResponseSchema.parse({ state: {
    matchId: engine.matchId, contentVersion: engine.contentVersion, round: 9, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 1, weeks: 52,
    company: engine.companies[0], competitors: [{ companyId: 'rival', name: 'RIVAL PRIVATE SENTINEL', regionId: 'industrial', categoryId: 'C07', observedPrices: [], activeOutletCount: 99, marketShareBps: null }],
    inventoryLots: engine.inventoryLots, purchaseOrders: engine.purchaseOrders, gtOrders: engine.gtOrders, receivables: engine.receivables, payables: engine.payables,
    ledgerBalances: engine.ledgerBalances[0],
    channels: OwnerChannelStateSchema.parse({ ...engine.channelsState!.companies[0],
      retailSites: [{ siteId, companyId, status: 'OPEN', signedWeek: 1, activationWeek: 2, closedWeek: null, openingCostVnd: 60_000_000, weeklyRentVnd: 1_000_000, weeklyFixedCashCostVnd: 6_000_000 }],
      ownedShelfLots: [{ id: 'own-shelf-lot', skuId, owner: { kind: 'COMPANY', companyId }, location: { kind: 'OWNED_SHELF', companyId, siteId }, supplierCompanyId: null, qty: 37, unitCostVnd: 8000, costRemainderVnd: 0, receivedDay: 1, expiryDay: 100 }],
      onlineOrders: [{ id: 'own-order', companyId, kind: 'MARKETPLACE', payment: 'PLATFORM', status: 'PLACED', lines: [{ skuId, qty: 2, unitPriceVnd: 13_000 }], allocations: [], placedDay: 50, dispatchedDay: null, deliveredDay: null, refusedDay: null, returnedDay: null,
        grossVnd: 26_000, recognizedRevenueVnd: 0, fees: { platformVnd: 0, paymentVnd: 0, packingVnd: 0, sellerShippingVnd: 0, returnHandlingVnd: 0, marketingVnd: 0 }, settlement: null }],
    }),
    tech: { company: engine.techState!.companies[0], vendors: [], features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) })) },
  } }).state
}
type Input = Parameters<typeof channelsProps>[0]
const input = (extra: Partial<Input> = {}): Input => ({ state: channelOwnerFixture(), preview: null, content,
  draft: { commands: [], add: vi.fn(), remove: vi.fn(), undo: vi.fn(), canUndo: true }, rejected: [], pending: false, error: null, onRetry: vi.fn(),
  controls: { selectedSiteId: siteId, rentVnd: 1_100_000, selectedSkuId: skuId, priceKind: 'MARKETPLACE', view: 'dms', onViewChange: vi.fn(), onSelectSite: vi.fn(), onRentChange: vi.fn(), onSelectSku: vi.fn(), onPriceKindChange: vi.fn(), onOpenRegions: vi.fn(), onOpenTechShop: vi.fn() }, ...extra })
type Props = Record<string, any>
function elements(node: ReactNode, match: (node: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(child => elements(child, match))
  if (!isValidElement<Props>(node)) return []
  const children = typeof node.type === 'function' ? (node.type as (props: Props) => ReactNode)(node.props) : node.props.children
  return [...(match(node) ? [node] : []), ...Children.toArray(children).flatMap(child => elements(child, match))]
}
function one(node: ReactNode, match: (node: ReactElement<Props>) => boolean) {
  const found = elements(node, match); expect(found).toHaveLength(1); return found[0]!
}
const action = (node: ReactNode, id: string) => one(one(node, n => n.type === Action && n.props.id === id), n => n.type === 'button')
const commands: ChannelCommand[] = [
  { type: 'OPEN_RETAIL_SITE', siteId, maxWeeklyRentVnd: 1_100_000 }, { type: 'CLOSE_RETAIL_SITE', siteId },
  { type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' }, { type: 'CLOSE_ONLINE_CHANNEL', kind: 'MARKETPLACE' },
  { type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' }, { type: 'CLOSE_ONLINE_CHANNEL', kind: 'D2C' },
  { type: 'SET_ONLINE_PRICE', kind: 'MARKETPLACE', skuId, priceVnd: 14_000 }, { type: 'SET_ONLINE_PRICE', kind: 'D2C', skuId, priceVnd: 15_000 },
  { type: 'SET_CHANNEL_MIX', skuId, gtBps: 4000, ownedStoreBps: 3000, marketplaceBps: 2000, d2cBps: 1000 },
]
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=9`) })

it('renders contract-built owner sites, shelf stock, online catalogue, prices, orders and no rival or hidden identifiers', () => {
  const args = input(); const before = structuredClone(args.state)
  const p = channelsProps(args)
  let html = renderToStaticMarkup(<Channels {...p} />)
  for (const value of ['Cửa hàng cổng nhà máy', 'own-shelf-lot', '37', 'value="13000"', 'Chợ Mạng Sen', 'Đang bán']) expect(html).toContain(value)
  html += renderToStaticMarkup(<Channels {...p} view="erp" />)
  expect(html).toContain('own-order')
  expect(html).not.toMatch(/RIVAL PRIVATE SENTINEL|cohortId|demandOriginId|factory_households|Viettel|VNPT|MISA/)
  expect(args.state).toEqual(before)
  expect(args.draft.add).not.toHaveBeenCalled()
})
it('renders the real DMS mount only when the owner DTO has channels; M1 remains unchanged', () => {
  const args = input()
  const p = { view: { state: args.state }, content, companyId, draft: { commands: [], add: vi.fn(), undo: vi.fn(), clear: vi.fn(), status: 'idle' as const }, report: null, focusClusterId: null, navigate: vi.fn(), refresh: vi.fn(), onOpenChannels: vi.fn() }
  expect(renderToStaticMarkup(<DmsScreen {...p} />)).toContain('Kênh bán · Cửa hàng, sàn và web riêng')
  delete args.state.channels
  expect(renderToStaticMarkup(<DmsScreen {...p} />)).not.toContain('Kênh bán · Cửa hàng, sàn và web riêng')
})
it('takes server preview ownership and zero cash without applying economics locally', () => {
  const args = input(); const preview = structuredClone(args.state)
  preview.company.cash = 0; preview.channels!.ownedShelfLots[0]!.qty = 12
  preview.channels!.onlinePrices[0]!.priceVnd = 20_000; args.preview = preview
  const p = channelsProps(args)
  expect(p.owner).toBe(preview.channels); expect(p.cashVnd).toBe(0)
  expect(one(Channels(p), n => n.type === NumberControl && n.props.label.startsWith('Giá online ')).props.value).toBe(20_000)
  expect(args.state.channels!.ownedShelfLots[0]!.qty).toBe(37)
})
it.each(commands)('sends the exact contract command through the shared draft: %j', command => {
  const args = input(); channelsProps(args).onCommand(command)
  expect(args.draft.add).toHaveBeenCalledExactlyOnceWith(CommandSchema.parse(command))
})
it('rejects invalid payloads instead of queuing unvalidated commands', () => {
  const args = input(); const p = channelsProps(args)
  p.onCommand({ ...commands[6], priceVnd: 1.5 } as ChannelCommand)
  p.onCommand({ ...commands[8], gtBps: 9000 } as ChannelCommand)
  expect(args.draft.add).not.toHaveBeenCalled()
})
it('preserves open/close/reopen and price/mix order, removes original mixed indexes, and undoes', () => {
  const all: Command[] = [{ type: 'SET_PRICE_INDEX', indexBps: 10_500 }, commands[2]!, commands[3]!, commands[2]!, commands[6]!, commands[6]!, commands[8]!, commands[8]!]
  let current = all.reduce((s, command) => reduceDraft(s, { type: 'add', command }), { commands: [] as Command[], history: [] as Command[][], idempotencyKey: 'initial' })
  expect(current.commands).toEqual(all)
  const args = input()
  const props = () => channelsProps({ ...args, draft: { ...args.draft, commands: current.commands,
    remove: index => { current = reduceDraft(current, { type: 'remove', index }) }, undo: () => { current = reduceDraft(current, { type: 'undo' }) } } })
  expect(props().drafts.map(row => row.id)).toEqual(['1', '2', '3', '4', '5', '6', '7'])
  props().onUndoDraft('3'); expect(current.commands).toEqual(all.filter((_, index) => index !== 3))
  props().onUndo!(); expect(current.commands).toEqual(all)
  for (const id of ['-1', 'x', '0', '1.5', '100']) props().onUndoDraft(id)
  expect(current.commands).toEqual(all)
})
it.each(['pending', 'locked', 'error'])('blocks commands while %s, keeping errored drafts removable', kind => {
  const args = input({ pending: kind === 'pending', lockedReason: kind === 'locked' ? 'Đã chốt' : undefined, error: kind === 'error' ? 'Mất kết nối' : null })
  args.draft.commands = commands
  const p = channelsProps(args); commands.forEach(p.onCommand)
  expect(args.draft.add).not.toHaveBeenCalled()
  expect(p.lockedReason).toBeTruthy()
  p.onUndoDraft('0'); p.onUndo!()
  expect(args.draft.remove).toHaveBeenCalledTimes(kind === 'error' ? 1 : 0)
  expect(args.draft.undo).toHaveBeenCalledTimes(kind === 'error' ? 1 : 0)
  const html = renderToStaticMarkup(<Channels {...p} />)
  expect(html).toContain(kind === 'error' ? 'Mất kết nối' : kind === 'pending' ? 'Đang kiểm tra bản nháp' : 'Đã chốt')
  if (kind === 'error') { action(Channels(p), 'draft-retry').props.onClick(); expect(args.onRetry).toHaveBeenCalledOnce() }
})
it('shows server rejections inline with action labels and keeps duplicate commands separate', () => {
  const args = input({ rejected: [{ command: commands[0]!, reason: 'Không đủ nhân sự' }, { command: commands[6]!, reason: 'Giá không hợp lệ' }, { command: { type: 'HIRE', role: 'sales', count: 1 }, reason: 'OTHER SCREEN' }] })
  args.draft.commands = [commands[0]!, commands[0]!, commands[6]!]
  const p = channelsProps(args); const tree = Channels(p)
  expect(p.drafts).toHaveLength(3); expect(p.rejections).toHaveLength(2)
  expect(elements(tree, node => node.props.role === 'alert')).toHaveLength(2)
  const html = renderToStaticMarkup(tree)
  expect(html).toContain('Không đủ nhân sự'); expect(html).toContain('Giá không hợp lệ'); expect(html).not.toContain('OTHER SCREEN')
  action(tree, 'undo-1').props.onClick(); expect(args.draft.remove).toHaveBeenCalledExactlyOnceWith(1)
})
it('keeps first-week empty sites and absent mix usable, including a price before online stock allocation', () => {
  const args = input(); args.state.channels!.retailSites = []; args.state.channels!.ownedShelfLots = []; args.state.channels!.channelMix = []
  const p = channelsProps(args); const tree = Channels(p)
  const html = renderToStaticMarkup(tree)
  expect(html).toContain('Chưa có cửa hàng riêng'); expect(html).toContain('Chưa có hàng trên kệ')
  one(tree, n => n.type === NumberControl && n.props.label.startsWith('Giá online ')).props.onChange(17_000)
  expect(args.draft.add).toHaveBeenCalledExactlyOnceWith({ type: 'SET_ONLINE_PRICE', skuId, kind: 'MARKETPLACE', priceVnd: 17_000 })
  one(tree, n => n.type === 'button' && n.props.role === 'radio' && n.props.tabIndex === 0).props.onClick()
  expect(args.draft.add).toHaveBeenLastCalledWith({ type: 'SET_CHANNEL_MIX', skuId, gtBps: 5000, ownedStoreBps: 5000, marketplaceBps: 0, d2cBps: 0 })
})
it('marks unsupported transfer, product switches and overflow policy unavailable instead of pretending to save them', () => {
  const args = input(); const p = channelsProps(args); const tree = Channels(p)
  expect(action(tree, 'shelf-transfer').props.disabled).toBe(true)
  expect(action(tree, `product-${skuId}`).props.disabled).toBe(true)
  expect(one(tree, n => n.type === 'select' && n.props['aria-label'] === 'Hàng dư ở một kênh').props.disabled).toBe(true)
  p.onProductOnlineChange(skuId, true); p.onOverflowChange('KEEP_IN_WAREHOUSE')
  expect(args.draft.add).not.toHaveBeenCalled()
})
it('uses active feature flags rather than owned stars and leaves unknown availability and capacities honest', () => {
  const args = input()
  const family = content.tech!.families.find(row => row.id === 'dms')!
  args.state.tech!.company.products = [{ productId: 'viettel_dms', familyId: 'dms', vendorId: 'viettel', stars: 3, equipped: true, purchasePaymentsVnd: [1, 1, 1], lastUpkeepWeek: 0, suspendedFromWeek: null, arrears: [] }]
  expect(channelStars(args.state, content).DMS).toBe(0)
  if (family.kind === 'ACTIVE') {
    for (const flag of args.state.tech!.features) flag.enabled = family.stars.slice(0, 2).some(star => star.features.includes(flag.feature))
  }
  expect(channelStars(args.state, content).DMS).toBe(2)
  expect(channelSiteViews(args.state, content)[0]!.availabilityText).toContain('Máy chủ kiểm tra')
  expect(channelProducts(args.state, content)[0]!.onlineEnabled).toBe(true)
  expect(channelInventory(args.state).returnsPacks).toBeNull()
  const p = channelsProps(args)
  expect(p.pickCapacityPacks).toBeNull(); expect(p.finance).toBeNull(); expect(p.reach).toBeNull()
  expect(renderToStaticMarkup(<Channels {...p} />)).toContain('Cần ERP 2★')
})
