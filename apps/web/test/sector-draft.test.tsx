import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RiskOwnerProjectionSchema, type Command, type OwnerMatchState, type PutDraftResponse } from '@tc/contracts'
import { useDraft } from '../src/api/draft.ts'
import { useTechDraft } from '../src/api/useTechDraft.ts'
import { useRiskDraft } from '../src/api/riskDraft.ts'
import { sectorSwitchProps } from '../src/api/sector-switch.ts'
import SectorSwitchScreen from '../src/screens/sector-switch/index.tsx'
import { riskOwnerFixture } from '../src/screens/risk/fixtures.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'
import { sectorContent, sectorOwner } from './sector-wiring-fixtures.ts'

vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))

let state: OwnerMatchState, preview: OwnerMatchState, locked: boolean, version: number
let requests: Command[][], rejected: PutDraftResponse['rejected']
const command: Command = { type: 'SWITCH_SECTOR', targetCategoryId: 'C01' }
const response = (value: unknown) => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } })
const render = () => renderHooks(() => {
  const draft = useDraft(state.matchId, state.round, state.version)
  const shared = useTechDraft(state, draft, locked)
  return { draft, shared, sync: useRiskDraft(state, draft, locked, shared) }
})
const settled = async () => { await vi.waitFor(() => expect(render().sync.pending).toBe(false)); return render() }
beforeEach(() => {
  state = sectorOwner(); preview = structuredClone(state); locked = false; version = state.version; requests = []; rejected = []
  const storage = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { get length() { return storage.size }, key: (i: number) => [...storage.keys()][i] ?? null,
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) })
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    if (options.method === 'PUT') {
      const body = JSON.parse(String(options.body)); requests.push(body.commands)
      expect(body.expectedVersion).toBe(version)
      preview = { ...preview, version: ++version }
      return response({ draft: body, version, accepted: body.commands.filter((row: Command) => !rejected.some(r => r.command.type === row.type)), rejected })
    }
    return response({ state: preview })
  }))
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=${state.round}`)
  resetHooks(); vi.unstubAllGlobals()
})
it('previews a sector-only match and renders a verbatim inline rejection without deleting the shared command', async () => {
  expect(render().sync.pending).toBe(true)
  let result = await settled()
  expect(result.sync).toBe(result.shared)
  const props = sectorSwitchProps({ state, content: sectorContent, draft: result.draft,
    sync: { ...result.sync, preview: result.sync.state, onRetry: result.sync.retry }, onStay: vi.fn() })
  expect(props.onCommand(command)).toBe(true)
  rejected = [{ command, reason: 'Không đủ vốn khả dụng sau lệnh PO đứng trước.' }]
  result = await settled()
  expect(requests).toEqual([[], [command]])
  expect(result.sync.state?.sector).toEqual(state.sector)
  expect(result.draft.commands).toEqual([command])
  expect(fetch).toHaveBeenCalledWith(`/api/matches/${state.matchId}/rounds/1/draft/preview`, expect.objectContaining({ method: 'GET', credentials: 'include' }))
  const rejectedProps = sectorSwitchProps({ state, content: sectorContent, draft: result.draft,
    sync: { ...result.sync, preview: result.sync.state, onRetry: result.sync.retry }, onStay: vi.fn() })
  resetHooks()
  const html = renderHooks(() => renderToStaticMarkup(createElement(SectorSwitchScreen, rejectedProps)))
  expect(html).toContain('role="alert"')
  expect(html).toContain(rejected[0]!.reason)
  expect(html).toContain('Máy chủ từ chối')
})
it('uses one serialized PUT queue for a sector+risk-only match and preserves mixed draft order and undo', async () => {
  state.risk = RiskOwnerProjectionSchema.parse(JSON.parse(JSON.stringify(riskOwnerFixture()).replaceAll('company-me', state.company.id)))
  preview = structuredClone(state)
  await settled()
  const po: Command = { type: 'PLACE_PO', supplierId: 'noodle_supplier', skuId: 'noodle_cup', qty: 1 }
  const insurance: Command = { type: 'SET_INVENTORY_INSURANCE', enabled: false }
  let finish!: () => void
  const put = vi.mocked(fetch).getMockImplementation()!
  vi.mocked(fetch).mockImplementationOnce(async (...args) => {
    await new Promise<void>(resolve => { finish = resolve })
    return put(...args)
  })
  render().draft.add(po); render()
  await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
  const callsWhileSaving = vi.mocked(fetch).mock.calls.length
  render().draft.add(command); render().draft.add(insurance)
  expect(render().sync.pending).toBe(true)
  await Promise.resolve()
  expect(fetch).toHaveBeenCalledTimes(callsWhileSaving)
  finish()
  let result = await settled()
  expect(result.sync).toBe(result.shared)
  expect(requests).toEqual([[], [po], [po, command, insurance]])
  expect(result.sync.error).toBeNull()
  result.draft.undo()
  result = await settled()
  expect(requests).toEqual([[], [po], [po, command, insurance], [po, command]])
  expect(result.draft.commands).toEqual([po, command])
})
it.each(['day', 'quote'] as const)('invalidates a cached sector preview when the server %s changes', async field => {
  await settled()
  state = structuredClone(state)
  if (field === 'day') { state.sector!.day++; state.sector!.quotes[0]!.readyDay++ }
  else { state.sector!.quotes[0]!.refitVnd++; state.sector!.quotes[0]!.twoWeekCashRequiredVnd++ }
  preview = { ...structuredClone(state), version }
  expect(render().sync.pending).toBe(true)
  expect(render().sync.state).toBeNull()
  const result = await settled()
  expect(requests).toEqual([[], []])
  expect(result.sync.state?.sector).toEqual(state.sector)
})
it('fails closed for a preview without sector and retries without clearing the draft', async () => {
  render().draft.add(command)
  delete preview.sector
  let result = await settled()
  expect(result.sync.state).toBeNull()
  expect(result.sync.error).toContain('Trạng thái đã thay đổi')
  expect(result.draft.commands).toEqual([command])
  preview = { ...structuredClone(state), version }
  result.sync.retry()
  result = await settled()
  expect(result.sync.error).toBeNull()
  expect(result.sync.state?.sector).toEqual(state.sector)
  expect(result.draft.commands).toEqual([command])
})
it('retains the risk fail-closed check when sector owns the shared queue', async () => {
  state.risk = RiskOwnerProjectionSchema.parse(JSON.parse(JSON.stringify(riskOwnerFixture()).replaceAll('company-me', state.company.id)))
  const result = await settled()
  expect(result.shared.state?.sector).toBeDefined()
  expect(result.sync.state).toBeNull()
  expect(result.sync.error).toContain('thiếu dữ liệu rủi ro')
  expect(requests).toEqual([[]])
})
it.each(['M1', 'Ready', 'REPORT', 'FINISHED'] as const)('does not save or preview a %s match', async mode => {
  if (mode === 'M1') delete state.sector
  else if (mode === 'Ready') locked = true
  else { state.phase = mode; state.phaseDeadline = null }
  expect(render().sync.pending).toBe(false)
  await Promise.resolve()
  expect(fetch).not.toHaveBeenCalled()
})
