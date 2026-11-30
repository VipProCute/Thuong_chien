import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHooks, resetHooks } from './hook-runtime.ts'

vi.mock('react', async () => (await import('./hook-runtime.ts')).hooks)
const mocks = vi.hoisted(() => ({ putDraft: vi.fn() }))
vi.mock('../src/api/client.ts', () => ({ putDraft: mocks.putDraft, ApiError: class extends Error { status = 0 } }))
import { useDraft } from '../src/api/draft.ts'

const command = { type: 'SET_PRICE_INDEX' as const, indexBps: 10_000 }
let round = 1
const render = () => renderHooks(() => useDraft('match1', round, 1, 'company1'))

beforeEach(() => {
  round = 1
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
afterEach(() => { resetHooks(); vi.unstubAllGlobals() })

describe('useDraft persistence', () => {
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
