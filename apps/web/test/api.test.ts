import { afterEach, describe, expect, it, vi } from 'vitest'
import { ackReport, ApiError, createRoom, getContent, getRoom, getState, joinRoom, nextWeek, startRoom } from '../src/api/client.ts'
import { loadDraft, reduceDraft, saveDraft } from '../src/api/draft.ts'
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
const room = { matchId: 'match1', status: 'LOBBY', isHost: true, seats: [{ name: 'Host', ready: false, connected: true, you: true }], inviteCode: 'ABCDEFGH' }

afterEach(() => vi.unstubAllGlobals())

describe('web API', () => {
  it('creates, joins, reads and starts rooms with validated DTOs', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(response({ room })))
    vi.stubGlobal('fetch', fetchMock)
    await expect(createRoom({ contentVersion: 'v1', displayName: 'Host' })).resolves.toEqual({ room })
    expect(fetchMock).toHaveBeenLastCalledWith('/api/rooms', expect.objectContaining({ method: 'POST', body: JSON.stringify({ contentVersion: 'v1', displayName: 'Host' }) }))
    await joinRoom({ inviteCode: ' abcdefgh ', displayName: 'Guest' })
    expect(fetchMock).toHaveBeenLastCalledWith('/api/rooms/join', expect.objectContaining({ method: 'POST', body: JSON.stringify({ inviteCode: 'ABCDEFGH', displayName: 'Guest' }) }))
    await expect(joinRoom({ inviteCode: ' abcd efgh ', displayName: 'Guest' })).rejects.toThrow()
    await getRoom('match1')
    expect(fetchMock).toHaveBeenLastCalledWith('/api/rooms/match1', expect.objectContaining({ method: 'GET' }))
    await startRoom('match1')
    expect(fetchMock).toHaveBeenLastCalledWith('/api/rooms/match1/start', expect.objectContaining({ method: 'POST' }))
  })

  it('preserves room API error codes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: { code: 'ROOM_FULL', message: 'Full' } }, 409)))
    await expect(joinRoom({ inviteCode: 'ABCDEFGH', displayName: 'Guest' })).rejects.toMatchObject({ name: 'ApiError', status: 409, code: 'ROOM_FULL' })
  })

  it('isolates saved drafts by company and migrates an old draft to its company key', () => {
    const command: Command = { type: 'SET_PRICE', skuId: 'SKU1', priceVnd: 10 }
    const originalStorage = globalThis.sessionStorage
    const values = new Map<string, string>()
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) } })
    try {
      values.set('tc:draft:match1:1', JSON.stringify([command]))
      expect(loadDraft('match1', 'company1', 1)).toEqual([command])
      expect(values.get('tc:draft:match1:company1:1')).toEqual(JSON.stringify([command]))
      expect(loadDraft('match1', 'company2', 1)).toEqual([])
      values.set('tc:draft:match1:company1:1', JSON.stringify([]))
      expect(loadDraft('match1', 'company1', 1)).toEqual([])
    } finally {
      if (originalStorage) Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: originalStorage })
      else Reflect.deleteProperty(globalThis, 'sessionStorage')
    }
  })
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

  it('acks the report with a validated round and response', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(response({ state: ownerState })))
    vi.stubGlobal('fetch', fetchMock)
    await expect(ackReport('match1', 1)).resolves.toEqual({ state: ownerState })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/matches/match1/rounds/1/ack', expect.objectContaining({ method: 'POST', credentials: 'include', body: JSON.stringify({ round: 1 }) }))
    await expect(ackReport('match1', 0)).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledOnce()
    fetchMock.mockResolvedValueOnce(response({ state: {} }))
    await expect(ackReport('match1', 1)).rejects.toBeInstanceOf(ApiError)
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
