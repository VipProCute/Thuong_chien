import { afterEach, describe, expect, it, vi } from 'vitest'
import { confirmLogin, getMe, inspectLogin, logout, readLoginResult, requestLogin } from '../src/api/client.ts'

afterEach(() => vi.unstubAllGlobals())

const response = (payload?: unknown, status = 204) => new Response(payload === undefined ? null : JSON.stringify(payload), {
  status,
  headers: payload === undefined ? undefined : { 'content-type': 'application/json' },
})

describe('magic-link auth API', () => {
  it('requests a login using the normalized email DTO', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response())
    vi.stubGlobal('fetch', fetchMock)
    await requestLogin(' USER@Example.COM ')
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/auth/request', expect.objectContaining({
      method: 'POST', credentials: 'include', body: JSON.stringify({ email: 'user@example.com' }),
    }))
  })

  it('sends inspection and confirmation tokens only in POST bodies', async () => {
    const token = 's'.repeat(43)
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ email: 's***@example.com' }, 200)).mockResolvedValueOnce(response())
    vi.stubGlobal('fetch', fetchMock)
    await expect(inspectLogin(token)).resolves.toEqual({ email: 's***@example.com' })
    await confirmLogin(token)
    for (const [path] of fetchMock.mock.calls) expect(path).not.toContain(token)
    expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/auth/inspect', expect.objectContaining({
      method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }),
    }))
    expect(fetchMock).toHaveBeenNthCalledWith(2, '/api/auth/confirm', expect.objectContaining({
      method: 'POST', credentials: 'include', body: JSON.stringify({ token }),
    }))
  })

  it('maps the login throttle response to ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ error: { code: 'LOGIN_LIMIT', message: 'Try later' } }, 429)))
    await expect(requestLogin('user@example.com')).rejects.toMatchObject({ name: 'ApiError', status: 429, code: 'LOGIN_LIMIT' })
  })

  it('reads the current account or returns null when not signed in', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ account: { email: 'user@example.com' } }, 200))
    vi.stubGlobal('fetch', fetchMock)
    await expect(getMe()).resolves.toEqual({ account: { email: 'user@example.com' } })
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ method: 'GET', credentials: 'include' }))

    fetchMock.mockResolvedValueOnce(response({ error: { code: 'NOT_SIGNED_IN', message: 'Sign in' } }, 401))
    await expect(getMe()).resolves.toBeNull()
  })

  it('logs out and reads only known login query results', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response())
    vi.stubGlobal('fetch', fetchMock)
    await logout()
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/api/auth/logout', expect.objectContaining({ method: 'POST', credentials: 'include' }))
    expect(readLoginResult('?login=ok')).toBe('ok')
    expect(readLoginResult('?other=ok')).toBeNull()
    expect(readLoginResult('?login=unknown')).toBeNull()
  })
})
