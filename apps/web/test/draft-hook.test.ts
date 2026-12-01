import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async () => (await import('./hook-runtime.ts')).hooks)
const mocks = vi.hoisted(() => ({ putDraft: vi.fn() }))
vi.mock('../src/api/client.ts', () => ({ putDraft: mocks.putDraft, ApiError: class extends Error { status = 0 } }))
import { useDraft } from '../src/api/draft.ts'

const command = { type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }
let round = 1
let version = 1
const render = () => renderHooks(() => useDraft('match1', round, version, 'company1'))
const renderPve = () => renderHooks(() => useDraft('match1', round, version))

beforeEach(() => {
  round = 1
  version = 1
  const storage = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    get length() { return storage.size },
    key: (index: number) => [...storage.keys()][index] ?? null,
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  })
  mocks.putDraft.mockReset().mockResolvedValue({ version: 2, rejected: [] })
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=${round}`)
  resetHooks(); vi.unstubAllGlobals()
})

describe('useDraft repeat saves', () => {
  it.each(['failed Ready', 'rejected commands'])('R08-04 retries unchanged PvE commands after %s without an idempotency mismatch', async scenario => {
    const requests = new Map<string, string>()
    let serverVersion = 1
    mocks.putDraft.mockImplementation(async (_matchId, _round, body) => {
      const previous = requests.get(body.idempotencyKey)
      if (previous !== undefined && previous !== JSON.stringify(body)) throw new Error('IDEMPOTENCY_MISMATCH')
      if (previous === undefined) {
        if (body.expectedVersion !== serverVersion) throw new Error('VERSION_CONFLICT')
        requests.set(body.idempotencyKey, JSON.stringify(body))
        serverVersion++
      }
      return { version: serverVersion, rejected: scenario === 'rejected commands' ? [{ command, reason: 'Unavailable' }] : [] }
    })
    renderPve().add(command)
    const first = await renderPve().save()
    expect(first).toBeDefined()
    // Ready failure or command rejection leaves the saved revision uncommitted.
    expect(sessionStorage.getItem('tc:draft:match1:1')).toBe(JSON.stringify([command]))
    const retry = await renderPve().save()
    expect(retry).toBeDefined()
    expect(renderPve().status).toBe('saved')
    expect(mocks.putDraft.mock.calls[1][2].commands).toEqual([command])
    renderPve().add({ ...command, indexBps: 11_000 })
    expect(await renderPve().save()).toBeDefined()
    expect(mocks.putDraft.mock.calls[2][2].expectedVersion).toBe(retry!.version)
    expect(mocks.putDraft.mock.calls[2][2].idempotencyKey).not.toBe(mocks.putDraft.mock.calls[1][2].idempotencyKey)
  })

  it('replays an identical request after a network error and changes the key after a version refresh', async () => {
    renderPve().add(command)
    mocks.putDraft.mockRejectedValueOnce(new TypeError('offline'))
    expect(await renderPve().save()).toBeUndefined()
    expect(await renderPve().save()).toBeDefined()
    expect(mocks.putDraft.mock.calls[1]).toEqual(mocks.putDraft.mock.calls[0])
    version = 3
    renderPve()
    await renderPve().save()
    expect(mocks.putDraft.mock.calls[2][2].expectedVersion).toBe(3)
    expect(mocks.putDraft.mock.calls[2][2].idempotencyKey).not.toBe(mocks.putDraft.mock.calls[0][2].idempotencyKey)
  })
})

describe('useDraft persistence', () => {
  it('ignores a completed save from the previous round when tracking the new draft version', async () => {
    let finish!: (value: { version: number; rejected: [] }) => void
    mocks.putDraft.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const oldSave = render().save()
    round = 2
    version = 3
    render()
    render()
    finish({ version: 20, rejected: [] })
    await oldSave
    await render().save()
    expect(mocks.putDraft.mock.calls[1][2].expectedVersion).toBe(3)
  })

  it('retains a saved draft through refresh and removes it after the round changes', async () => {
    render().add(command)
    await render().save()
    resetHooks()
    expect(render().commands).toEqual([command])
    round = 2
    render()
    expect(render().commands).toEqual([])
    expect(sessionStorage.getItem('tc:draft:match1:company1:1')).toBeNull()
  })

  it('removes the draft when Ready is confirmed', () => {
    render().add(command)
    render().markCommitted()
    expect(sessionStorage.getItem('tc:draft:match1:company1:1')).toBeNull()
  })
})
