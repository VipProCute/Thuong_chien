import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, getContent, getState, nextWeek } from '../src/api/client.ts'
import { reduceDraft, saveDraft } from '../src/api/draft.ts'
import { fixtureContentMini } from '@tc/contracts'
import type { Command } from '@tc/contracts'

const ownerState = {
  matchId: 'match1', contentVersion: 'v1', round: 1, phase: 'PREPARE', phaseDeadline: 1_800_000_000_000, version: 2,
  company: {
    id: 'player', name: 'Player', profile: 'PLAYER', cash: 1000, regionId: 'R1', categoryId: 'C1', partnerOutletIds: [], warehouseCapacityUnits: 0,
    policies: { priceIndexBps: 10_000, prices: [], deliveryLimits: [], replenishment: [] }, workforce: [],
  },
  competitors: [], inventoryLots: [], purchaseOrders: [], gtOrders: [], receivables: [], payables: [],
  ledgerBalances: { companyId: 'player', balances: Object.fromEntries(['cash', 'inventory', 'receivable', 'payable', 'equity', 'revenue', 'cogs', 'wages', 'logistics', 'rent', 'spoilage', 'hiring', 'severance'].map(account => [account, 0])) },
}
const response = (payload: unknown, status = 200) => new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json', date: new Date(1_800_000_000_000).toUTCString() } })

afterEach(() => vi.unstubAllGlobals())

describe('web API', () => {
  it('parses a valid state response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ state: ownerState })))
    await expect(getState('match1')).resolves.toEqual({ state: ownerState })
    expect(fetch).toHaveBeenCalledWith('/api/matches/match1/state', expect.objectContaining({ credentials: 'include' }))
  })

  it('starts the next week and validates the response', async () => {
    const state = { ...ownerState, round: 2, phaseDeadline: 1_800_000_030_000 }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ state })))
    await expect(nextWeek('match1', 3)).resolves.toEqual({ state })
    expect(fetch).toHaveBeenCalledWith('/api/matches/match1/next?round=3', expect.objectContaining({ method: 'POST', credentials: 'include' }))
  })

  it('fetches and validates public match content', async () => {
    const { cohorts: _cohorts, events: _events, ...content } = fixtureContentMini
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(content)))
    await expect(getContent('match1')).resolves.toEqual(content)
    expect(fetch).toHaveBeenCalledWith('/api/matches/match1/content', expect.objectContaining({ credentials: 'include' }))
  })

  it('localizes invalid JSON responses without changing the error code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not json', { status: 502 })))
    await expect(getState('match1')).rejects.toMatchObject({ name: 'ApiError', status: 502, code: 'INVALID_RESPONSE', message: 'Không kết nối được máy chủ. Kiểm tra máy chủ đã chạy rồi thử lại.' })
  })

  it('throws ApiError with the contract error code', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: { code: 'NOT_FOUND', message: 'Missing' } }, 404)))
    await expect(getState('match1')).rejects.toMatchObject({ name: 'ApiError', status: 404, code: 'NOT_FOUND' })
  })

  it('replaces a command with the same type and target', () => {
    const first: Command = { type: 'SET_GT_DELIVERY_LIMIT', clusterId: 'CL1', skuId: 'SKU1', maxPacksPerDay: 2 }
    const last: Command = { ...first, maxPacksPerDay: 5 }
    const result = reduceDraft({ commands: [], history: [], idempotencyKey: 'k0' }, { type: 'add', command: first })
    const replaced = reduceDraft(result, { type: 'add', command: last })
    expect(replaced.commands).toEqual([last])
  })

  it('reuses the idempotency key across saves of one revision and changes it on a new revision', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: { code: 'VERSION_CONFLICT', message: 'Changed' } }, 409)))
    const command: Command = { type: 'SET_PRICE', skuId: 'SKU1', priceVnd: 10 }
    const draft = reduceDraft({ commands: [], history: [], idempotencyKey: 'k0' }, { type: 'add', command })
    await saveDraft('match1', 1, 2, draft.commands, draft.idempotencyKey, vi.fn())
    await saveDraft('match1', 1, 2, draft.commands, draft.idempotencyKey, vi.fn())
    const sentKeys = vi.mocked(fetch).mock.calls.map(call => JSON.parse(String((call[1] as RequestInit).body)).idempotencyKey)
    expect(sentKeys).toEqual([draft.idempotencyKey, draft.idempotencyKey])
    const changed = reduceDraft(draft, { type: 'replace', targetKey: 'SKU1', command: { ...command, priceVnd: 20 } })
    expect(changed.idempotencyKey).not.toBe(draft.idempotencyKey)
  })

  it('undo restores the previous command list', () => {
    const first: Command = { type: 'SET_PRICE', skuId: 'SKU1', priceVnd: 10 }
    const second: Command = { type: 'SET_PRICE', skuId: 'SKU1', priceVnd: 20 }
    let draft = reduceDraft({ commands: [], history: [], idempotencyKey: 'k0' }, { type: 'add', command: first })
    draft = reduceDraft(draft, { type: 'replace', targetKey: 'SKU1', command: second })
    expect(reduceDraft(draft, { type: 'undo' }).commands).toEqual([first])
  })

  it('sets conflict status on a 409 save', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: { code: 'VERSION_CONFLICT', message: 'Changed' } }, 409)))
    const status = vi.fn()
    await saveDraft('match1', 1, 2, [], 'k0', status)
    expect(status).toHaveBeenLastCalledWith('conflict')
    expect(fetch).toHaveBeenCalledWith('/api/matches/match1/rounds/1/draft', expect.objectContaining({ method: 'PUT' }))
  })

  it('rejects schema-mismatched successful responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ state: {} })))
    await expect(getState('match1')).rejects.toBeInstanceOf(ApiError)
  })
})
