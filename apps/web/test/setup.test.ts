import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { fixtureContentMini, fixtureInventoryCase, type RoomView } from '@tc/contracts'
import SetupScreen from '../src/screens/setup/index.tsx'
import type { PublicContent } from '../src/screens/types.ts'
import { canStartMatch, getClusterPins, getOpenRegions, getWarehouseMarker, isReadyShortcut, levelLabel, sharePercent, wholesaleMargin } from '../src/screens/setup/selectors.ts'

describe('setup public facts', () => {
  it('renders public profiles and falls back for old content', () => {
    const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
    const state = { ...snapshot, company: { ...companies[0], regionId: 'industrial', categoryId: 'C07' }, competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
    const render = (content: PublicContent, room?: RoomView) => renderToStaticMarkup(createElement(SetupScreen, {
      view: { state: { ...state, ...(room ? { room } : {}) } }, content, companyId: state.company.id, report: null, focusClusterId: null,
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    const content: PublicContent = {
      ...fixtureContentMini,
      regions: [{ ...fixtureContentMini.regions[0], publicProfile: { purchasingPower: 'HIGH', warehouseName: 'Kho thử', deliveryNote: 'Giao theo ca', customerGroups: [{ name: 'Công nhân', shareBps: 10000 }], traits: { shiftBuying: 0, priceSensitivity: 55, outletDensity: 80, localSupply: 100 } } }],
      categories: [{ ...fixtureContentMini.categories[0], publicProfile: { buyingPattern: 'Mua đều', regionFit: { industrial: 'MID' } } }],
    }
    const html = render(content)
    for (const text of ['Kho thử', 'Giao theo ca', 'Công nhân: 100%', 'Mua theo ca: 0/100', 'Nhạy giá: 55/100', 'Nhịp mua: Mua đều', 'biên sỉ: 30%', 'Độ phù hợp: TB', 'tc-badge--warn']) expect(html).toContain(text)
    const legacy = render({ ...content, regions: [{ ...content.regions[0], publicProfile: undefined }], categories: [{ ...content.categories[0], publicProfile: undefined }] })
    for (const text of ['Nhịp mua: —', 'Độ phù hợp: —', 'Chưa có dữ liệu']) expect(legacy).toContain(text)
  })

  it('restores the PvP pick, leaves an unconfirmed PvP setup empty, and preserves PvE defaults', () => {
    const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
    const state = { ...snapshot, company: { ...companies[0], regionId: 'industrial', categoryId: 'C07' }, competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
    const props = (room?: RoomView) => createElement(SetupScreen, {
      view: { state: { ...state, ...(room ? { room } : {}) } }, content: fixtureContentMini, companyId: state.company.id, report: null, focusClusterId: null,
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    })
    const room: RoomView = { matchId: state.matchId, status: 'SETUP', isHost: true, seats: [{ name: 'An', you: true, ready: false, connected: true }], yourPick: { regionId: 'industrial', categoryId: 'C07' } }
    const selected = renderToStaticMarkup(props(room))
    expect(selected).toContain('tc-map__region--selected')
    expect(selected).toContain('checked="" value="C07"')
    const unconfirmed = renderToStaticMarkup(props({ ...room, yourPick: undefined }))
    expect(unconfirmed).not.toContain('tc-map__region--selected')
    expect(unconfirmed).not.toContain(' checked=""')
    const pve = renderToStaticMarkup(props())
    expect(pve).toContain('tc-map__region--selected')
    expect(pve).toContain('checked="" value="C07"')
  })

  it.each([12, 52] as const)('ERROR setup-duration seed=1 week=1: renders %i weeks without stale copy', weeks => {
    const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
    const state = { ...snapshot, weeks, startWeekOfYear: 1, company: { ...companies[0], regionId: 'industrial' }, competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
    const content = { ...fixtureContentMini, seasons: [{ id: 'late-season', name: 'Mùa cuối năm', fromWeek: 50, toWeek: 52, scope: {}, effects: [] }] }
    const html = renderToStaticMarkup(createElement(SetupScreen, {
      view: { state }, content, companyId: state.company.id, report: null, focusClusterId: null,
      draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    expect(html).toContain(`bản chơi thử ${weeks} tuần`)
    if (weeks === 52) {
      expect(html).toContain('aria-label="Tuần 52, sắp tới, Mùa cuối năm"')
      expect(html).toContain('Lộ trình mùa giải')
      expect(html).not.toContain('12 tuần')
      expect(html).not.toContain('tc-season__weeks')
    } else expect(html).not.toContain('s52-quarters')
  })

  it('translates levels and preserves fractional shares', () => {
    expect(['LOW', 'MID', 'HIGH', undefined].map(level => levelLabel(level as 'LOW' | 'MID' | 'HIGH' | undefined))).toEqual(['Thấp', 'Trung bình', 'Cao', '—'])
    expect(levelLabel('MID', true)).toBe('TB')
    expect(sharePercent(6255)).toBe('62,55%')
    expect(sharePercent(0)).toBe('0%')
  })

  it('uses the cheapest offer per SKU and the median, including even and missing cases', () => {
    const sku = fixtureContentMini.skus[0]
    const offer = fixtureContentMini.suppliers[0].offers[0]
    const content = {
      ...fixtureContentMini,
      skus: [sku, { ...sku, id: 'two' }, { ...sku, id: 'three' }],
      suppliers: [{ ...fixtureContentMini.suppliers[0], offers: [offer, { ...offer, skuId: sku.id, unitCostVnd: 9000 }, { ...offer, skuId: 'two', unitCostVnd: 5000 }, { ...offer, skuId: 'three', unitCostVnd: 9000 }] }],
    }
    expect(wholesaleMargin(content, sku.categoryId)).toBe(30)
    expect(wholesaleMargin({ ...content, skus: content.skus.slice(0, 2) }, sku.categoryId)).toBe(40)
    expect(wholesaleMargin(content, 'missing')).toBeUndefined()
    expect(wholesaleMargin({ ...content, suppliers: [] }, sku.categoryId)).toBeUndefined()
    expect(wholesaleMargin({ ...content, suppliers: [{ ...content.suppliers[0], offers: [offer] }] }, sku.categoryId)).toBeUndefined()
  })
})

describe('setup selectors', () => {
  it('filters out locked regions', () => {
    const content = {
      ...fixtureContentMini,
      regions: [...fixtureContentMini.regions, { id: 'locked', name: 'Khu khóa', open: false, households: 0, outletCount: 0, weeklyRentVnd: 0 }],
    } as PublicContent
    expect(getOpenRegions(content).map(region => region.id)).toEqual(['industrial'])
  })

  it('places cluster pins at outlet-centroid percent coordinates within the map frame', () => {
    const [pin] = getClusterPins(fixtureContentMini)
    expect(pin).toMatchObject({ id: 'factory_gate', count: 3, xPct: 14, yPct: 26.25, x: 140, y: 183.75 })
    expect(pin.xPct).toBeGreaterThanOrEqual(0)
    expect(pin.xPct).toBeLessThanOrEqual(100)
    expect(pin.yPct).toBeGreaterThanOrEqual(0)
    expect(pin.yPct).toBeLessThanOrEqual(100)
  })

  it('uses distinct schematic warehouse markers for the open map regions', () => {
    expect(getWarehouseMarker('industrial')).toEqual({ x: 535, y: 128 })
    expect(getWarehouseMarker('residential')).toEqual({ x: 105, y: 215 })
    expect(getWarehouseMarker('unknown')).toBeUndefined()
  })

  it('accepts only an unmodified, non-repeating Enter shortcut', () => {
    const event = { key: 'Enter', defaultPrevented: false, repeat: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: null }
    expect(isReadyShortcut(event)).toBe(true)
    expect(isReadyShortcut({ ...event, defaultPrevented: true })).toBe(false)
    expect(isReadyShortcut({ ...event, repeat: true })).toBe(false)
    expect(isReadyShortcut({ ...event, ctrlKey: true })).toBe(false)
    expect(isReadyShortcut({ ...event, key: ' ' })).toBe(false)
  })

  it('enables ready only after a region and category are chosen', () => {
    expect(canStartMatch(null, null)).toBe(false)
    expect(canStartMatch('industrial', null)).toBe(false)
    expect(canStartMatch(null, 'C07')).toBe(false)
    expect(canStartMatch('industrial', 'C07')).toBe(true)
  })
})
