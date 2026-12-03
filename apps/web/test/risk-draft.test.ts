import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fixtureInventoryCase, GetStateResponseSchema, RiskOwnerProjectionSchema, type Command, type OwnerMatchState, type PutDraftResponse } from '@tc/contracts'
import { useDraft } from '../src/api/draft.ts'
import { useRiskDraft } from '../src/api/riskDraft.ts'
import { riskOwnerFixture } from '../src/screens/risk/fixtures.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async () => (await import('./hook-runtime.ts')).hooks)
const { companies, publicSignals, ledgerBalances, recentSales: _recentSales, ...snapshot } = fixtureInventoryCase.state
const shared = { state: null, pending: false, error: null, rejected: [], retry: vi.fn() }
function initial(): OwnerMatchState {
  return GetStateResponseSchema.parse({ state: { ...snapshot, round: 10, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 1, weeks: 52,
    company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0],
    risk: RiskOwnerProjectionSchema.parse(JSON.parse(JSON.stringify(riskOwnerFixture()).replaceAll('company-me', companies[0]!.id))),
  } }).state
}
let state: OwnerMatchState, preview: OwnerMatchState, locked = false, requests: Command[][], rejected: PutDraftResponse['rejected'], version: number
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const render = () => renderHooks(() => {
  const draft = useDraft(state.matchId, state.round, state.version)
  return { draft, sync: useRiskDraft(state, draft, locked, shared) }
})
const settled = async () => { await vi.waitFor(() => expect(render().sync.pending).toBe(false)); return render() }
beforeEach(() => {
  state = initial(); preview = structuredClone(state); locked = false; requests = []; rejected = []; version = 1
  const storage = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { get length() { return storage.size }, key: (i: number) => [...storage.keys()][i] ?? null,
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) })
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    if (options.method === 'PUT') {
      const body = JSON.parse(String(options.body)); requests.push(body.commands)
      preview.version = ++version
      return response({ draft: body, version, accepted: [], rejected })
    }
    return response({ state: preview })
  }))
})
afterEach(({ task }) => { if (task.result?.state === 'fail') console.error(`ERROR ${task.name} week=10`); resetHooks(); vi.unstubAllGlobals() })
it('previews risk-only matches with the shared ordered commands, accepted-only insurance and cash, and undo', async () => {
  expect(render().sync.pending).toBe(true); await settled()
  const command: Command = { type: 'SET_INVENTORY_INSURANCE', enabled: false }
  render().draft.add(command)
  preview.risk!.insurance.enabled = false; preview.company.cash = 1234
  let result = await settled()
  expect(requests).toEqual([[], [command]])
  expect(result.sync.state?.risk?.insurance.enabled).toBe(false); expect(result.sync.state?.company.cash).toBe(1234)
  expect(state.risk!.insurance.enabled).toBe(true)
  render().draft.undo(); preview = { ...structuredClone(state), version }
  result = await settled()
  expect(requests.at(-1)).toEqual([]); expect(result.sync.state?.risk?.insurance.enabled).toBe(true)
})
it('keeps server rejections and local commands until the user removes them', async () => {
  await settled()
  const command: Command = { type: 'PLAY_DISRUPTION_CARD', cardId: 'malware', targetCompanyId: 'rival-a' }
  rejected = [{ command, reason: 'Mục tiêu có khiên' }]; render().draft.add(command)
  const result = await settled()
  expect(result.sync.rejected).toEqual(rejected); expect(result.draft.commands).toEqual([command])
  render().draft.remove(0); rejected = []
  expect((await settled()).sync.rejected).toEqual([])
})
it('does not save when Ready-locked, risk is absent or the existing tech/channel preview owns synchronization', async () => {
  locked = true; render(); await Promise.resolve(); expect(fetch).not.toHaveBeenCalled()
  locked = false; state.risk = undefined; render(); await Promise.resolve(); expect(fetch).not.toHaveBeenCalled()
  state = initial(); state.channels = { companyId: state.company.id, retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] }
  expect(render().sync).toBe(shared); await Promise.resolve(); expect(fetch).not.toHaveBeenCalled()
})
it('surfaces a transport error, retains edits and retries; rejects a different round or omitted risk preview', async () => {
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError('offline'))
  expect((await settled()).sync.error).toBe('offline')
  render().sync.retry(); preview.round = 11
  expect((await settled()).sync.error).toContain('Trạng thái đã thay đổi')
  preview.round = 10; preview.risk = undefined; render().sync.retry()
  expect((await settled()).sync.error).toContain('Trạng thái đã thay đổi')
  preview = { ...initial(), version }; render().sync.retry()
  expect((await settled()).sync.error).toBeNull()
})
it('serializes superseded saves and never publishes a stale preview', async () => {
  let finish!: (value: Response) => void
  vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  render(); await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
  render().draft.add({ type: 'SET_INVENTORY_INSURANCE', enabled: false }); render()
  expect(fetch).toHaveBeenCalledOnce()
  finish(response({ draft: { round: 10, expectedVersion: 1, idempotencyKey: 'first', commands: [] }, version: 1, accepted: [], rejected: [] }))
  expect((await settled()).sync.state?.version).toBe(2)
  expect(requests).toEqual([[{ type: 'SET_INVENTORY_INSURANCE', enabled: false }]])
})
