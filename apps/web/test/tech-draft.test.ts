import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fixtureInventoryCase, TechFeatureSchema, type Command, type OwnerMatchState } from '@tc/contracts'
import { getDraftPreview } from '../src/api/client.ts'
import { useDraft } from '../src/api/draft.ts'
import { useTechDraft } from '../src/api/useTechDraft.ts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async () => (await import('./hook-runtime.ts')).hooks)

const { companies, publicSignals, ledgerBalances, recentSales: _recentSales, ...snapshot } = fixtureInventoryCase.state
function initial(): OwnerMatchState {
  return { ...snapshot, round: 1, phase: 'PREPARE', phaseDeadline: 1_800_000_030_000, version: 1,
    company: { ...companies[0], cash: 100_000_000 }, competitors: publicSignals, ledgerBalances: ledgerBalances[0], weeks: 52,
    tech: { company: { companyId: companies[0].id, capacityLevel: 1, capacityUpgradeWeek: 0, everOwnedActiveFamilies: [], products: [],
      shop: { week: 1, rerollsUsed: 0, lockedForWeek: null, focusProductId: null, focusMisses: 0,
        offers: Array.from({ length: 5 }, (_, i) => ({ offerId: `offer-${i}`, slot: i + 1, generatedWeek: 1, refreshIndex: 0, status: 'EMPTY', reason: 'NO_ELIGIBLE_PRODUCT' })) } },
      vendors: [], features: TechFeatureSchema.options.map(feature => ({ feature, enabled: ['dms.basic', 'erp.manual', 'hrms.manual'].includes(feature) })) },
  }
}
let state: OwnerMatchState
let locked = false
let serverVersion = 1
let requests: Command[][]
let reject: Array<{ command: Command; reason: string }>
let preview: OwnerMatchState
const response = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json' } })
const render = () => renderHooks(() => {
  const draft = useDraft(state.matchId, state.round, state.version)
  return { draft, tech: useTechDraft(state, draft, locked) }
})
const settled = async () => { await vi.waitFor(() => expect(render().tech.pending).toBe(false)); return render() }

beforeEach(() => {
  state = initial(); preview = initial(); locked = false; serverVersion = 1; requests = []; reject = []
  const storage = new Map<string, string>()
  vi.stubGlobal('sessionStorage', { get length() { return storage.size }, key: (i: number) => [...storage.keys()][i] ?? null,
    getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) })
  vi.stubGlobal('fetch', vi.fn(async (_url: string, options: RequestInit) => {
    if (options.method === 'PUT') {
      const body = JSON.parse(String(options.body))
      if (body.expectedVersion !== serverVersion) return response({ error: { code: 'VERSION_CONFLICT', message: 'Changed on server' } }, 409)
      requests.push(body.commands)
      serverVersion++
      preview = { ...preview, version: serverVersion }
      return response({ draft: body, version: serverVersion, accepted: body.commands.filter((c: Command) => !reject.some(r => JSON.stringify(r.command) === JSON.stringify(c))), rejected: reject })
    }
    return response({ state: preview })
  }))
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=${state.round}`)
  resetHooks(); vi.unstubAllGlobals()
})

it('validates the preview owner DTO, credentials and round before sending', async () => {
  await expect(getDraftPreview(state.matchId, 1)).resolves.toEqual({ state: preview })
  expect(fetch).toHaveBeenCalledWith(`/api/matches/${state.matchId}/rounds/1/draft/preview`, expect.objectContaining({ method: 'GET', credentials: 'include' }))
  await expect(getDraftPreview(state.matchId, 0)).rejects.toThrow()
  expect(fetch).toHaveBeenCalledOnce()
  vi.mocked(fetch).mockResolvedValueOnce(response({ state: { ...preview, tech: { ...preview.tech, company: { ...preview.tech!.company, companyId: 'foreign-company' } } } }))
  await expect(getDraftPreview(state.matchId, 1)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})

it('saves the shared ordered draft, projects server cash and replays undo', async () => {
  expect(render().tech.pending).toBe(true)
  await settled()
  const reroll: Command = { type: 'REROLL_SHOP' }
  render().draft.add(reroll)
  preview = { ...preview, company: { ...preview.company, cash: 95_000_000 } }
  const bought = await settled()
  expect(requests).toEqual([[], [reroll]])
  expect(bought.tech.state?.company.cash).toBe(95_000_000)
  // A poll may still carry the prepare version from before our save.
  state = { ...state, version: 2 }
  render().draft.add({ type: 'SET_PRICE_INDEX', indexBps: 11_000 })
  await settled()
  expect(requests.at(-1)).toEqual([reroll, { type: 'SET_PRICE_INDEX', indexBps: 11_000 }])
  render().draft.undo()
  await settled()
  render().draft.remove(0)
  preview = { ...preview, company: { ...preview.company, cash: state.company.cash } }
  const undone = await settled()
  expect(requests.at(-1)).toEqual([])
  expect(undone.tech.state?.company.cash).toBe(state.company.cash)
  expect(undone.tech.error).toBeNull()
})

it('keeps server rejections and accepted-only preview without deleting the local command', async () => {
  await settled()
  const command: Command = { type: 'BUY_OFFER', offerId: 'old-offer', equip: false }
  reject = [{ command, reason: 'Bench is full' }]
  render().draft.add(command)
  const result = await settled()
  expect(result.tech.rejected).toEqual(reject)
  expect(result.tech.state?.company.cash).toBe(state.company.cash)
  expect(result.draft.commands).toEqual([command])
  render().draft.remove(0); reject = []
  expect((await settled()).tech.rejected).toEqual([])
})

it('shows stale version inline, retains commands, then retries with refreshed version', async () => {
  await settled()
  serverVersion = 7
  render().draft.add({ type: 'REROLL_SHOP' })
  const failed = await settled()
  expect(failed.tech.error).toContain('phiên bản đã cũ')
  expect(failed.tech.error).toContain('Changed on server')
  expect(failed.tech.state).toBeNull()
  expect(failed.draft.commands).toEqual([{ type: 'REROLL_SHOP' }])
  state = { ...state, version: 7 }
  render().tech.retry()
  const retried = await settled()
  expect(retried.tech.error).toBeNull()
  expect(retried.tech.state?.version).toBe(8)
})

it('rejects a preview from another round and offers retry after transport failure', async () => {
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError('offline'))
  expect((await settled()).tech.error).toBe('offline')
  render().tech.retry()
  preview = { ...preview, round: 2 }
  expect((await settled()).tech.error).toContain('Trạng thái đã thay đổi')
  preview = { ...preview, round: 1 }
  render().tech.retry()
  expect((await settled()).tech.error).toBeNull()
})

it('serializes superseded saves and ignores a stale preview response', async () => {
  let finish!: (value: Response) => void
  vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  render()
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
  render().draft.add({ type: 'REROLL_SHOP' })
  expect(render().tech.pending).toBe(true)
  await Promise.resolve()
  expect(fetch).toHaveBeenCalledOnce()
  serverVersion = 2
  finish(response({ draft: { round: 1, expectedVersion: 1, idempotencyKey: 'first', commands: [] }, version: 2, accepted: [], rejected: [] }))
  const result = await settled()
  expect(requests).toEqual([[{ type: 'REROLL_SHOP' }]])
  expect(result.tech.state?.version).toBe(3)
  expect(result.tech.error).toBeNull()
})

it('does not write a new draft for another PvP seat changing only the shared version', async () => {
  await settled()
  state = { ...structuredClone(state), version: 9 }
  expect(render().tech.pending).toBe(false)
  await Promise.resolve()
  expect(requests).toHaveLength(1)
  serverVersion = 9
  render().draft.add({ type: 'REROLL_SHOP' })
  expect((await settled()).tech.state?.version).toBe(10)
})

it('previews channels without tech through the same serialized save queue and retains rejections', async () => {
  state = { ...initial(), tech: undefined, channels: { companyId: state.company.id, retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] } }
  preview = structuredClone(state)
  await settled()
  const command: Command = { type: 'OPEN_ONLINE_CHANNEL', kind: 'MARKETPLACE' }
  reject = [{ command, reason: 'Thiếu nhân sự đóng gói' }]
  render().draft.add(command)
  const result = await settled()
  expect(requests).toEqual([[], [command]])
  expect(result.tech.rejected).toEqual(reject)
  expect(result.tech.state?.channels).toEqual(state.channels)
  expect(result.draft.commands).toEqual([command])
  state = { ...state, channels: { ...state.channels!, onlinePrices: [{ skuId: 'noodle_cup', kind: 'MARKETPLACE', priceVnd: 20_000 }] } }
  preview = { ...preview, channels: state.channels }
  expect(render().tech.pending).toBe(true)
  await settled()
  expect(requests).toHaveLength(3)
})

it('fails closed when a channel preview loses its owner channel DTO', async () => {
  state = { ...initial(), channels: { companyId: state.company.id, retailSites: [], onlineChannels: [], ownedShelfLots: [], channelMix: [], onlinePrices: [], onlineOrders: [] } }
  preview = { ...state, channels: undefined }
  const result = await settled()
  expect(result.tech.state).toBeNull()
  expect(result.tech.error).toContain('Trạng thái đã thay đổi')
})

it('never saves M1, finished or ready-locked matches', async () => {
  state = { ...state, tech: undefined }
  expect(render().tech.pending).toBe(false)
  await Promise.resolve()
  expect(fetch).not.toHaveBeenCalled()
  state = { ...initial(), phase: 'FINISHED', phaseDeadline: null }
  render()
  state = initial(); locked = true
  render()
  await Promise.resolve()
  expect(fetch).not.toHaveBeenCalled()
})
