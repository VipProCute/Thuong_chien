import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fixtureBetaContent, fixtureContentMini, fixtureInventoryCase, TechFeatureSchema, type OwnerMatchState } from '@tc/contracts'
import { betaTech } from '../../../packages/content/src/beta-tech.ts'
import type { TechShopProps } from '../src/screens/tech-shop/index.tsx'
import type { ScreenProps } from '../src/screens/types.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

const mocks = vi.hoisted(() => ({
  state: null as OwnerMatchState | null, preview: null as OwnerMatchState | null,
  tech: null as TechShopProps | null, screen: null as ScreenProps | null, open: null as (() => void) | null,
  erpOpen: null as (() => void) | null, readyClick: null as (() => void) | null,
  channelsOpen: null as (() => void) | null,
  channels: null as Parameters<typeof import('../src/screens/channels/ChannelsMatch.tsx').default>[0] | null,
  pending: false, error: null as string | null, rejected: [] as import('@tc/contracts').PutDraftResponse['rejected'],
  save: vi.fn(), ready: vi.fn(), refresh: vi.fn(), retry: vi.fn(), add: vi.fn(), remove: vi.fn(), undo: vi.fn(),
  tab: null as ((tab: 'dms' | 'erp' | 'hrms') => void) | null,
}))
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
vi.mock('../src/api/client.ts', async original => ({ ...await original<typeof import('../src/api/client.ts')>(),
  getContent: async () => ({ ...fixtureContentMini, tech: betaTech, channels: fixtureBetaContent.channels }), ready: mocks.ready,
}))
vi.mock('../src/api/useMatch.ts', () => ({ useMatch: () => ({ state: mocks.state, secondsLeft: 22, error: null, errorCount: 0, refresh: mocks.refresh }) }))
vi.mock('../src/api/draft.ts', () => ({ useDraft: () => ({ commands: [{ type: 'REROLL_SHOP' }], canUndo: true, status: 'idle', save: mocks.save,
  add: mocks.add, remove: mocks.remove, undo: mocks.undo, clear: vi.fn(), replace: vi.fn(), markCommitted: vi.fn() }) }))
vi.mock('../src/api/useTechDraft.ts', () => ({ useTechDraft: () => ({ state: mocks.preview, pending: mocks.pending, error: mocks.error, rejected: mocks.rejected, retry: mocks.retry }) }))
vi.mock('@tc/ui', async original => {
  const actual = await original<typeof import('@tc/ui')>()
  return { ...actual, useShortcuts: () => {}, useToast: () => ({ toasts: [], show: () => {}, dismiss: () => {} }),
    AppTabs: (p: Parameters<typeof actual.AppTabs>[0]) => { mocks.tab = p.onChange; return actual.AppTabs(p) },
    ReadyButton: (p: Parameters<typeof actual.ReadyButton>[0]) => { mocks.readyClick = p.onToggle; return actual.ReadyButton(p) },
  }
})
vi.mock('../src/screens/dms/index.tsx', () => ({ default: (p: ScreenProps & { onOpenChannels?: () => void }) => { mocks.screen = p; mocks.channelsOpen = p.onOpenChannels ?? null; return createElement('h1', null, 'DMS screen') } }))
vi.mock('../src/screens/channels/ChannelsMatch.tsx', async original => {
  const actual = await original<typeof import('../src/screens/channels/ChannelsMatch.tsx')>()
  return { default: (p: Parameters<typeof actual.default>[0]) => { mocks.channels = p; return actual.default(p) } }
})
vi.mock('../src/screens/hrms/index.tsx', () => ({ default: (p: ScreenProps) => { mocks.screen = p; return createElement('h1', null, 'HRMS screen') } }))
vi.mock('../src/screens/erp/index.tsx', async original => {
  const actual = await original<typeof import('../src/screens/erp/index.tsx')>()
  return { default: (p: Parameters<typeof actual.default>[0]) => { mocks.erpOpen = p.onOpenTech ?? null; return actual.default(p) } }
})
vi.mock('../src/screens/tech-shop/index.tsx', async original => {
  const actual = await original<typeof import('../src/screens/tech-shop/index.tsx')>()
  return { ...actual,
    default: (p: TechShopProps) => { mocks.tech = p; return actual.default(p) },
    TechShopShortcut: (p: { onOpen: () => void }) => { mocks.open = p.onOpen; return actual.TechShopShortcut(p) },
  }
})
import App from '../src/App.tsx'

const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
function state(): OwnerMatchState {
  return { ...snapshot, phase: 'PREPARE', round: 1, phaseDeadline: 1_800_000_030_000,
    company: { ...companies[0], cash: 38_000_000 }, competitors: publicSignals, ledgerBalances: ledgerBalances[0], weeks: 52,
    tech: { company: { companyId: companies[0].id, capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [], products: [],
      shop: { week: 1, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
        offers: Array.from({ length: 5 }, (_, i) => ({ offerId: `offer-${i}`, slot: i + 1, generatedWeek: 1, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) } }, vendors: [],
      features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) })) },
  }
}
const render = () => renderHooks(() => renderToStaticMarkup(createElement(App)))
const load = async () => { render(); await Promise.resolve(); await Promise.resolve(); return render() }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.state = state(); mocks.preview = { ...mocks.state, company: { ...mocks.state.company, cash: 13_000_000 } }
  mocks.tech = null; mocks.screen = null; mocks.open = null; mocks.erpOpen = null; mocks.readyClick = null
  mocks.channels = null; mocks.channelsOpen = null
  mocks.pending = false; mocks.error = null; mocks.rejected = []
  mocks.refresh.mockResolvedValue(mocks.state)
  mocks.save.mockResolvedValue({ version: 2, rejected: [] })
  mocks.ready.mockResolvedValue({ state: mocks.state, report: null })
  vi.stubGlobal('location', { href: `http://localhost/?match=${snapshot.matchId}` })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=${mocks.state?.round}`)
  resetHooks(); vi.unstubAllGlobals()
})

it('opens the shop inside ERP from every operational tab and keeps HUD draft cash visible', async () => {
  let html = await load()
  expect(html).toContain('DMS screen')
  expect(html).toContain('38 tr → 13 tr')
  expect(html).toContain('(dự thảo)')
  expect(html.indexOf('Công nghệ và tiền mặt dự thảo')).toBeLessThan(html.indexOf('tc-subbar'))
  mocks.open!()
  html = render()
  expect(html).toContain('ERP · Shop công nghệ')
  expect(html).not.toContain('DMS screen')
  expect(mocks.tech?.owner).toBe(mocks.preview!.tech)
  mocks.tech!.onBack()
  html = render()
  expect(html).toContain('ERP · Tài chính và nguồn lực')
  expect(mocks.erpOpen).toBeTypeOf('function')
  mocks.erpOpen!()
  expect(render()).toContain('ERP · Shop công nghệ')
  mocks.tab!('hrms')
  html = render()
  expect(html).toContain('HRMS screen')
  expect(html).not.toContain('ERP · Shop công nghệ')
  expect(html).toContain('38 tr → 13 tr')
  mocks.open!()
  expect(render()).toContain('ERP · Shop công nghệ')
})

it('hides both HUD and ERP shop entries when the owner has no tech view', async () => {
  mocks.state = { ...mocks.state!, tech: undefined }; mocks.preview = null
  expect(await load()).not.toContain('Cửa hàng công nghệ')
  mocks.tab!('erp')
  expect(render()).not.toContain('Cửa hàng công nghệ')
  expect(mocks.erpOpen).toBeNull()
})

it.each(['pending', 'error'] as const)('blocks Ready during an unverified %s preview and shows recovery inline', async kind => {
  mocks.pending = kind === 'pending'; mocks.error = kind === 'error' ? 'Bản nháp xung đột: phiên bản đã cũ' : null
  mocks.preview = null
  await load(); mocks.open!()
  const html = render()
  expect(html).toContain(kind === 'pending' ? 'Đang kiểm tra bản nháp' : 'phiên bản đã cũ')
  mocks.readyClick!()
  await Promise.resolve()
  expect(mocks.save).not.toHaveBeenCalled()
  expect(mocks.ready).not.toHaveBeenCalled()
  if (kind === 'error') {
    mocks.tech!.onRetry()
    await vi.waitFor(() => expect(mocks.retry).toHaveBeenCalledOnce())
    expect(mocks.refresh).toHaveBeenCalledOnce()
  }
})

it('renders short-cash/full-bench rejections inline and routes undo through the shared draft', async () => {
  mocks.rejected = [{ command: { type: 'REROLL_SHOP' }, reason: 'Không đủ tiền mặt' },
    { command: { type: 'BUY_OFFER', offerId: 'old-offer', equip: false }, reason: 'Hàng chờ đã đầy' }]
  await load(); mocks.open!()
  const html = render()
  expect(html).toContain('Không đủ tiền mặt')
  expect(html).toContain('Hàng chờ đã đầy')
  expect(html).toContain('Hoàn tác thay đổi cuối')
  mocks.tech!.onReroll()
  expect(mocks.add).toHaveBeenCalledWith({ type: 'REROLL_SHOP' })
  mocks.tech!.onUndoPurchase('old-offer')
  expect(mocks.remove).not.toHaveBeenCalled()
})

it('mounts channels from DMS only for Beta owners and switches the matching shell tab to ERP', async () => {
  await load()
  expect(mocks.channelsOpen).toBeNull()
  mocks.state = { ...mocks.state!, channels: { companyId: mocks.state!.company.id, retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] } }
  mocks.preview = mocks.state
  render(); expect(mocks.channelsOpen).toBeTypeOf('function')
  mocks.channelsOpen!()
  let html = render()
  expect(html).toContain('DMS · Kênh bán'); expect(html).toContain('Chưa có cửa hàng riêng')
  expect(mocks.channels!.draft.add).toBe(mocks.add)
  mocks.channels!.onViewChange('erp')
  html = render()
  expect(html).toContain('ERP · Kênh bán'); expect(html).toContain('Đơn online và đối soát')
  mocks.channels!.onBack()
  expect(render()).toContain('ERP · Tài chính và nguồn lực')
  mocks.tab!('dms'); render(); mocks.channelsOpen!(); render()
  mocks.channels!.onOpenTech()
  const shop = render()
  expect(shop).toContain('ERP · Cửa hàng công nghệ')
  expect(shop).not.toContain('DMS · Kênh bán')
  expect(mocks.tech).not.toBeNull()
})

it('passes channel server rejections and pending state inline, locks edits after Ready', async () => {
  mocks.state = { ...mocks.state!, channels: { companyId: mocks.state!.company.id, retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] } }
  mocks.preview = mocks.state
  mocks.rejected = [{ command: { type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' }, reason: 'Thiếu nhân sự đóng gói' }]
  await load(); mocks.channelsOpen!()
  expect(render()).toContain('Thiếu nhân sự đóng gói')
  mocks.pending = true
  expect(render()).toContain('Đang kiểm tra bản nháp kênh bán')
  mocks.pending = false
  mocks.state = { ...mocks.state!, room: { matchId: snapshot.matchId, isHost: true, status: 'ACTIVE', seats: [{ name: 'Player', you: true, ready: true, connected: true }] } }
  render()
  expect(mocks.channels!.lockedReason).toContain('Đã chốt')
  mocks.channels!.draft.add({ type: 'OPEN_ONLINE_CHANNEL', kind: 'D2C' })
  mocks.channels!.draft.remove(0)
  expect(mocks.add).not.toHaveBeenCalled(); expect(mocks.remove).not.toHaveBeenCalled()
})

it('locks all tech mutations after the PvP seat is ready', async () => {
  mocks.state = { ...mocks.state!, room: { matchId: snapshot.matchId, isHost: true, status: 'ACTIVE', seats: [{ name: 'Player', you: true, ready: true, connected: true }] } }
  await load(); mocks.open!(); render()
  expect(mocks.tech!.lockedReason).toContain('Đã chốt')
  mocks.tech!.onReroll(); mocks.tech!.onBuy({ type: 'BUY_OFFER', offerId: 'old-offer', equip: true }); mocks.tech!.onUndoDirectPurchase('misa_dms')
  expect(mocks.add).not.toHaveBeenCalled()
  expect(mocks.remove).not.toHaveBeenCalled()
})
