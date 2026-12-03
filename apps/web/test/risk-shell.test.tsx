import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fixtureInventoryCase, type Command, type OwnerMatchState } from '@tc/contracts'
import { renderHooks, resetHooks } from './hook-runtime.ts'
import type RiskMatch from '../src/screens/risk/RiskMatch.tsx'
import type ResearchMatch from '../src/screens/data-panels/ResearchMatch.tsx'

const mocks = vi.hoisted(() => ({ state: null as OwnerMatchState | null, risk: null as Parameters<typeof RiskMatch>[0] | null,
  research: null as Parameters<typeof ResearchMatch>[0] | null, preview: null as OwnerMatchState | null,
  pending: false, error: null as string | null, ready: vi.fn(), save: vi.fn(), add: vi.fn(), undo: vi.fn(), remove: vi.fn(), refresh: vi.fn(),
  focus: vi.fn(), commands: [] as Command[], shortcuts: {} as Record<string, () => void>, betaContent: true,
}))
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
vi.mock('../src/api/client.ts', async original => {
  const actual = await original<typeof import('../src/api/client.ts')>()
  const { fixtureContentMini } = await import('@tc/contracts')
  const { riskContentFixture } = await import('../src/screens/risk/fixtures.ts')
  return { ...actual, getContent: async () => mocks.betaContent ? ({ ...fixtureContentMini, risk: riskContentFixture, research: { historyWeeksByStar: [4, 12, 52], forecastMinHistoryWeeks: 4 } }) : fixtureContentMini,
    getReport: async () => ({ report: null }), ready: mocks.ready }
})
vi.mock('../src/shell/SeasonCalendar.tsx', () => ({ default: () => null }))
vi.mock('../src/api/useMatch.ts', () => ({ useMatch: () => ({ state: mocks.state, secondsLeft: 22, error: null, errorCount: 0, refresh: mocks.refresh }) }))
vi.mock('../src/api/draft.ts', () => ({ useDraft: () => ({ commands: mocks.commands, canUndo: true, status: 'idle', save: mocks.save, add: mocks.add,
  undo: mocks.undo, remove: mocks.remove, replace: vi.fn(), clear: vi.fn(), markCommitted: vi.fn() }) }))
vi.mock('../src/api/useTechDraft.ts', () => ({ useTechDraft: () => ({ state: mocks.preview, pending: mocks.pending, error: mocks.error, rejected: [], retry: vi.fn() }) }))
vi.mock('../src/api/riskDraft.ts', () => ({ useRiskDraft: (_state: unknown, _draft: unknown, _locked: unknown, shared: unknown) => shared }))
vi.mock('../src/screens/risk/RiskMatch.tsx', () => ({ default: (p: Parameters<typeof RiskMatch>[0]) => { mocks.risk = p; return createElement('h1', null, 'Live risk panel') } }))
vi.mock('../src/screens/data-panels/ResearchMatch.tsx', () => ({ default: (p: Parameters<typeof ResearchMatch>[0]) => { mocks.research = p; return createElement('h1', null, 'Live research panel') } }))
vi.mock('../src/screens/dms/index.tsx', () => ({ default: () => createElement('h1', null, 'DMS operational') }))
vi.mock('../src/screens/erp/index.tsx', () => ({ default: () => createElement('h1', null, 'ERP operational') }))
vi.mock('../src/screens/hrms/index.tsx', () => ({ default: () => createElement('h1', null, 'HRMS operational') }))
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
const text = (node: ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(text).join('')
  return isValidElement<Props>(node) ? text(node.props.children) : ''
}
const render = () => renderHooks(() => nodes(App()))
const click = (label: string) => {
  const button = render().find(node => node.type === 'button' && text(node) === label)
  expect(button).toBeDefined(); expect(button!.props.disabled).not.toBe(true); button!.props.onClick()
}
const load = async () => { render(); await Promise.resolve(); await Promise.resolve(); return render() }
beforeEach(() => {
  vi.clearAllMocks()
  const { companies, publicSignals, ledgerBalances, recentSales: _history, ...snapshot } = fixtureInventoryCase.state
  mocks.state = { ...snapshot, round: 1, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000,
    company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0], weeks: 52 }
  mocks.risk = null; mocks.research = null; mocks.preview = null; mocks.pending = false; mocks.error = null; mocks.betaContent = true
  mocks.commands = [{ type: 'SET_INVENTORY_INSURANCE', enabled: true }]
  mocks.save.mockResolvedValue({ version: 2, rejected: [] }); mocks.ready.mockResolvedValue({ state: mocks.state, report: null }); mocks.refresh.mockResolvedValue(undefined)
  vi.stubGlobal('location', { href: `http://localhost/?match=${snapshot.matchId}` })
  vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() })
  vi.stubGlobal('document', { activeElement: { focus: mocks.focus, isConnected: true }, getElementById: () => ({ focus: mocks.focus }), addEventListener: vi.fn(), removeEventListener: vi.fn() })
})
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=1`); resetHooks(); vi.unstubAllGlobals() })
it('mounts risk-off and research-absent Beta panels from keyboard-operable labeled shell buttons', async () => {
  const initial = await load()
  expect(initial.some(node => node.type === 'nav' && node.props['aria-label'] === 'Dữ liệu, rủi ro và chuyển ngành')).toBe(true)
  click('Rủi ro và bảo hiểm'); render()
  expect(mocks.risk?.state).toBe(mocks.state); expect(mocks.risk?.draft.add).toBe(mocks.add)
  expect(mocks.risk?.onOpenChannels).toBeUndefined()
  expect(mocks.focus).toHaveBeenCalled()
  expect(render().find(node => node.type === 'button' && text(node) === 'Rủi ro và bảo hiểm')?.props['aria-pressed']).toBe(true)
  mocks.risk!.onBack(); render()
  expect(mocks.focus).toHaveBeenCalledTimes(2)
  click('Dữ liệu và nghiên cứu'); render()
  expect(mocks.research?.view.state).toBe(mocks.state)
  expect(render().filter(node => node.type === 'h1').map(text)).toEqual(['Live research panel'])
  mocks.shortcuts['1']!(); expect(render().filter(node => node.type === 'h1').map(text)).toEqual(['DMS operational'])
})
it.each(['Rủi ro và bảo hiểm', 'Dữ liệu và nghiên cứu'])('does not reopen %s after availability is restored', async label => {
  await load(); click(label); render()
  const onBack = label === 'Rủi ro và bảo hiểm' ? mocks.risk!.onBack : mocks.research!.onBack!
  const opener = document.activeElement as unknown as { isConnected: boolean }
  opener.isConnected = false
  mocks.state!.phase = 'SETUP'; mocks.state!.round = 0; mocks.state!.phaseDeadline = null
  render()
  mocks.state!.phase = 'PREPARE'; mocks.state!.round = 1; mocks.state!.phaseDeadline = 1_800_000_000_000
  expect(render().filter(node => node.type === 'h1').map(text)).toEqual(['DMS operational'])
  expect(render().find(node => node.type === 'button' && text(node) === label)?.props['aria-pressed']).toBe(false)
  onBack()
  expect(mocks.focus).toHaveBeenCalledOnce()
})
it('leaves the M1 shell unchanged when both Beta DTOs and content are absent', async () => {
  mocks.betaContent = false
  const tree = await load()
  expect(tree.some(node => node.type === 'nav' && node.props['aria-label'] === 'Dữ liệu, rủi ro và chuyển ngành')).toBe(false)
  expect(tree.filter(node => node.type === 'h1').map(text)).toEqual(['DMS operational'])
  expect(mocks.risk).toBeNull(); expect(mocks.research).toBeNull()
})
it('leaves browsing usable after Ready but passes locked/no-op command handlers to the risk screen', async () => {
  mocks.state!.room = { matchId: mocks.state!.matchId, status: 'ACTIVE', isHost: true, seats: [{ name: 'Bạn', ready: true, connected: true, you: true }] }
  await load(); click('Rủi ro và bảo hiểm')
  const tree = render()
  expect(mocks.risk!.lockedReason).toContain('Đã chốt')
  mocks.risk!.draft.add(mocks.commands[0]!); expect(mocks.add).not.toHaveBeenCalled()
  expect(tree.find(node => node.type === 'fieldset')?.props.disabled).toBe(false)
  click('Dữ liệu và nghiên cứu'); render(); expect(mocks.research).not.toBeNull()
})
it.each(['pending', 'error'] as const)('locks Ready while shared risk draft verification is %s', async mode => {
  mocks.pending = mode === 'pending'; mocks.error = mode === 'error' ? 'Không kiểm tra được' : null
  await load(); click('Rủi ro và bảo hiểm'); render()
  expect(mocks.risk!.sync.pending).toBe(mocks.pending); expect(mocks.risk!.sync.error).toBe(mocks.error)
  mocks.shortcuts['1']!(); render()
  const ready = render().find(node => node.type === 'button' && String(node.props.className).includes('tc-ready'))!
  expect(ready.props.disabled).toBe(true)
  ready.props.onClick?.(); await Promise.resolve()
  expect(mocks.save).not.toHaveBeenCalled(); expect(mocks.ready).not.toHaveBeenCalled()
})
