import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Command, OwnerMatchState } from '@tc/contracts'
import type { SectorSwitchProps } from '../src/api/sector-switch.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'
import { sectorOwner } from './sector-wiring-fixtures.ts'

const mocks = vi.hoisted(() => ({ state: null as OwnerMatchState | null, sector: null as SectorSwitchProps | null,
  status: null as SectorSwitchProps | null, pending: false, error: null as string | null, contentSector: true,
  commands: [] as Command[], add: vi.fn(), undo: vi.fn(), save: vi.fn(), ready: vi.fn(), refresh: vi.fn(), focus: vi.fn(),
  shortcuts: {} as Record<string, () => void>,
}))
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
vi.mock('../src/api/client.ts', async original => {
  const actual = await original<typeof import('../src/api/client.ts')>()
  const { sectorContent } = await import('./sector-wiring-fixtures.ts')
  const { fixtureContentMini } = await import('@tc/contracts')
  return { ...actual, getContent: async () => mocks.contentSector ? sectorContent : fixtureContentMini,
    getReport: async () => ({ report: null }), ready: mocks.ready }
})
vi.mock('../src/api/useMatch.ts', () => ({ useMatch: () => ({ state: mocks.state, secondsLeft: 22, error: null, errorCount: 0, refresh: mocks.refresh }) }))
vi.mock('../src/api/draft.ts', () => ({ useDraft: () => ({ commands: mocks.commands, canUndo: true, status: 'idle', save: mocks.save,
  add: mocks.add, undo: mocks.undo, remove: vi.fn(), replace: vi.fn(), clear: vi.fn(), markCommitted: vi.fn() }) }))
vi.mock('../src/api/useTechDraft.ts', () => ({ useTechDraft: () => ({ state: null, pending: mocks.pending, error: mocks.error, rejected: [], retry: vi.fn() }) }))
vi.mock('../src/api/riskDraft.ts', () => ({ useRiskDraft: (_state: unknown, _draft: unknown, _locked: unknown, shared: unknown) => shared }))
vi.mock('../src/screens/sector-switch/index.tsx', () => ({
  default: (p: SectorSwitchProps) => { mocks.sector = p; return createElement('h1', null, 'Live sector screen') },
  SectorSwitchStatus: (p: SectorSwitchProps) => { mocks.status = p; return createElement('aside', { 'aria-label': 'Live sector status' }) },
}))
vi.mock('../src/screens/dms/index.tsx', () => ({ default: () => createElement('h1', null, 'DMS operational') }))
vi.mock('../src/screens/erp/index.tsx', () => ({ default: () => createElement('h1', null, 'ERP operational') }))
vi.mock('../src/screens/hrms/index.tsx', () => ({ default: () => createElement('h1', null, 'HRMS operational') }))
vi.mock('../src/screens/report/index.tsx', () => ({ default: () => createElement('h1', null, 'Weekly report') }))
vi.mock('../src/screens/setup-beta/SetupBetaScreen.tsx', () => ({ default: () => createElement('h1', null, 'Setup') }))
vi.mock('../src/shell/SeasonCalendar.tsx', () => ({ default: () => null }))
vi.mock('@tc/ui', async original => ({ ...await original<typeof import('@tc/ui')>(),
  useShortcuts: (p: Record<string, () => void>) => { mocks.shortcuts = p }, useToast: () => ({ toasts: [], show: vi.fn(), dismiss: vi.fn() }),
}))
import App from '../src/App.tsx'

type Props = Record<string, any>
function nodes(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(nodes)
  if (!isValidElement<Props>(node)) return []
  let child = node.props.children
  if (typeof node.type === 'function') child = node.type.prototype?.render ? new (node.type as any)(node.props).render() : (node.type as (p: Props) => ReactNode)(node.props)
  return [node, ...Children.toArray(child).flatMap(nodes)]
}
const text = (node: ReactNode): string => typeof node === 'string' || typeof node === 'number' ? String(node)
  : Array.isArray(node) ? node.map(text).join('') : isValidElement<Props>(node) ? text(node.props.children) : ''
const render = () => renderHooks(() => nodes(App()))
const button = (label: string) => render().find(node => node.type === 'button' && text(node) === label)
const load = async () => { render(); await Promise.resolve(); await Promise.resolve(); return render() }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.state = sectorOwner(); mocks.status = null; mocks.sector = null; mocks.pending = false; mocks.error = null; mocks.contentSector = true; mocks.commands = []
  mocks.save.mockResolvedValue({ version: 2, rejected: [] }); mocks.ready.mockResolvedValue({ state: mocks.state, report: null }); mocks.refresh.mockResolvedValue(undefined)
  vi.stubGlobal('location', { href: `http://localhost/?match=${mocks.state.matchId}` })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  vi.stubGlobal('document', { activeElement: { focus: mocks.focus, isConnected: true }, getElementById: () => ({ focus: mocks.focus }), addEventListener: vi.fn(), removeEventListener: vi.fn() })
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=${mocks.state!.round}`)
  resetHooks(); vi.unstubAllGlobals()
})
it('mounts the labeled sector panel from its shell button using the shared draft and returns to DMS', async () => {
  await load()
  expect(button('Chuyển ngành')?.props['aria-pressed']).toBe(false)
  expect(mocks.status?.owner).toEqual(mocks.state!.sector)
  button('Chuyển ngành')!.props.onClick()
  const tree = render()
  expect(button('Chuyển ngành')?.props['aria-pressed']).toBe(true)
  expect(tree.some(node => node.type === 'section' && node.props['aria-label'] === 'Chuyển ngành giữa trận')).toBe(true)
  expect(tree.some(node => node.type === 'aside' && node.props['aria-label'] === 'Live sector status')).toBe(false)
  expect(mocks.focus).toHaveBeenCalledOnce()
  expect(mocks.sector!.onCommand({ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' })).toBe(true)
  expect(mocks.add).toHaveBeenCalledExactlyOnceWith({ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' })
  mocks.sector!.onStay()
  expect(render().filter(node => node.type === 'h1').map(text)).toEqual(['DMS operational'])
  expect(mocks.focus).toHaveBeenCalledTimes(2)
})
it.each(['dms', 'erp', 'hrms', 'report'] as const)('mounts the status banner only on the specified operational routes: %s', async route => {
  if (route === 'report') { mocks.state!.phase = 'REPORT'; mocks.state!.phaseDeadline = null }
  await load()
  if (route !== 'report') { mocks.shortcuts[route === 'dms' ? '1' : route === 'erp' ? '2' : '3']!() }
  const tree = render()
  expect(tree.some(node => node.type === 'aside' && node.props['aria-label'] === 'Live sector status')).toBe(route !== 'hrms')
  expect(button('Chuyển ngành')).toBeDefined()
})
it.each(['content-only', 'M1', 'setup'] as const)('renders no sector button, screen or banner for %s', async mode => {
  if (mode === 'setup') { mocks.state!.phase = 'SETUP'; mocks.state!.round = 0; mocks.state!.phaseDeadline = null; mocks.state!.contentVersion = 'an-phu-beta' }
  else delete mocks.state!.sector
  if (mode === 'M1') { mocks.contentSector = false; mocks.state!.contentVersion = 'an-phu-m1'; mocks.state!.weeks = 12 }
  const tree = await load()
  expect(button('Chuyển ngành')).toBeUndefined()
  expect(mocks.sector).toBeNull(); expect(mocks.status).toBeNull()
  expect(tree.some(node => node.type === 'aside' && node.props['aria-label'] === 'Live sector status')).toBe(false)
  if (mode === 'M1') expect(tree.some(node => node.type === 'nav' && node.props['aria-label'] === 'Dữ liệu, rủi ro và chuyển ngành')).toBe(false)
})
it('removes sector UI when the owner projection disappears, even with the panel selected', async () => {
  await load(); button('Chuyển ngành')!.props.onClick(); render()
  const staleOnStay = mocks.sector!.onStay
  const opener = document.activeElement as unknown as { isConnected: boolean }
  opener.isConnected = false
  delete mocks.state!.sector
  const tree = render()
  expect(button('Chuyển ngành')).toBeUndefined()
  expect(tree.filter(node => node.type === 'h1').map(text)).toEqual(['DMS operational'])
  expect(tree.some(node => node.type === 'aside' && node.props['aria-label'] === 'Live sector status')).toBe(false)
  mocks.state = sectorOwner()
  expect(render().filter(node => node.type === 'h1').map(text)).toEqual(['DMS operational'])
  expect(button('Chuyển ngành')?.props['aria-pressed']).toBe(false)
  staleOnStay()
  expect(mocks.focus).toHaveBeenCalledOnce()
  opener.isConnected = true
  button('Chuyển ngành')!.props.onClick()
  expect(render().filter(node => node.type === 'h1').map(text)).toEqual(['Live sector screen'])
})
it.each(['Ready', 'REPORT', 'FINISHED'] as const)('preserves extra-panel browsing outside the disabled fieldset for %s', async mode => {
  if (mode === 'Ready') mocks.state!.room = { matchId: mocks.state!.matchId, status: 'ACTIVE', isHost: true, seats: [{ name: 'Bạn', ready: true, connected: true, you: true }] }
  else { mocks.state!.phase = mode; mocks.state!.phaseDeadline = null }
  await load(); button('Chuyển ngành')!.props.onClick()
  const tree = render()
  expect(tree.find(node => node.type === 'fieldset')?.props.disabled).toBe(mode === 'Ready' ? false : undefined)
  expect(mocks.sector!.lockedReason).toContain('Đã chốt')
  expect(mocks.sector!.onCommand({ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' })).toBe(false)
  mocks.sector!.onUndo(); expect(mocks.add).not.toHaveBeenCalled(); expect(mocks.undo).not.toHaveBeenCalled()
  mocks.sector!.onStay(); expect(button('Chuyển ngành')?.props['aria-pressed']).toBe(false)
})
it.each(['pending', 'error'] as const)('locks Ready and sector confirmation while preview verification is %s', async mode => {
  mocks.pending = mode === 'pending'; mocks.error = mode === 'error' ? 'Không kiểm tra được' : null
  await load(); button('Chuyển ngành')!.props.onClick(); render()
  expect(mocks.sector!.pending).toBe(mocks.pending); expect(mocks.sector!.error).toBe(mocks.error)
  expect(mocks.sector!.onCommand({ type: 'SWITCH_SECTOR', targetCategoryId: 'C01' })).toBe(false)
  const ready = render().find(node => node.type === 'button' && String(node.props.className).includes('tc-ready'))!
  expect(ready.props.disabled).toBe(true)
  ready.props.onClick?.(); await Promise.resolve()
  expect(mocks.save).not.toHaveBeenCalled(); expect(mocks.ready).not.toHaveBeenCalled()
})
