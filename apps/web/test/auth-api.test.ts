import { afterEach, describe, expect, it, vi } from 'vitest'
import { getMe, logout, startGoogleLogin } from '../src/api/client.ts'

afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name}`)
  vi.unstubAllGlobals()
})

const response = (payload?: unknown, status = 204) => new Response(payload === undefined ? null : JSON.stringify(payload), {
  status,
  headers: payload === undefined ? undefined : { 'content-type': 'application/json' },
})

describe('Google auth API', () => {
  it('starts sign-in with an empty JSON POST and validates the URL response', async () => {
    const payload = { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=test' }
    const fetchMock = vi.fn().mockResolvedValue(response(payload, 200))
    vi.stubGlobal('fetch', fetchMock)
    await expect(startGoogleLogin()).resolves.toEqual(payload)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/auth/google', {
      method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}',
    })
  })

  it.each([{ url: 'not-a-url' }, {}, { url: 'https://accounts.google.com', token: 'unexpected' }])('rejects invalid Google start response %j', async payload => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(payload, 200)))
    await expect(startGoogleLogin()).rejects.toMatchObject({ name: 'ApiError', code: 'INVALID_RESPONSE' })
  })

  it('maps disabled login to a 503 ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: { code: 'LOGIN_UNAVAILABLE', message: 'Disabled' } }, 503)))
    await expect(startGoogleLogin()).rejects.toMatchObject({ name: 'ApiError', status: 503, code: 'LOGIN_UNAVAILABLE' })
  })

  it('propagates network failures', async () => {
    const error = new TypeError('offline')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error))
    await expect(startGoogleLogin()).rejects.toBe(error)
  })

  it('reads the current account or returns null when not signed in', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ account: { email: 'user@example.com' } }, 200))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getMe()).resolves.toEqual({ account: { email: 'user@example.com' } })
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ method: 'GET', credentials: 'include' }))

    fetchMock.mockResolvedValueOnce(response({ error: { code: 'NOT_SIGNED_IN', message: 'Sign in' } }, 401))
    await expect(getMe()).resolves.toBeNull()
  })

  it('logs out using the existing session endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response())
    vi.stubGlobal('fetch', fetchMock)
    await logout()
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/auth/logout', expect.objectContaining({ method: 'POST', credentials: 'include' }))
  })
})
