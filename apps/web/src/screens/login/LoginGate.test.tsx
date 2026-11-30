import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LoginScreenProps } from './LoginScreen.tsx'

const mocks = vi.hoisted(() => ({
  requestLogin: vi.fn(), getMe: vi.fn(), props: null as LoginScreenProps | null,
  state: [] as unknown[], stateIndex: 0,
}))

vi.mock('react', async importOriginal => {
  const actual = await importOriginal<typeof import('react')>()
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)): [T, (value: T | ((current: T) => T)) => void] => {
      const index = mocks.stateIndex++
      if (!(index in mocks.state)) mocks.state[index] = typeof initial === 'function' ? (initial as () => T)() : initial
      return [mocks.state[index] as T, value => {
        const current = mocks.state[index] as T
        mocks.state[index] = typeof value === 'function' ? (value as (current: T) => T)(current) : value
      }]
    },
    useEffect: (effect: () => void | (() => void)) => { effect() },
    useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
  }
})
vi.mock('../../api/client.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/client.ts')>()
  return { ...actual, requestLogin: mocks.requestLogin, getMe: mocks.getMe }
})
vi.mock('./LoginScreen.tsx', async importOriginal => {
  const actual = await importOriginal<typeof import('./LoginScreen.tsx')>()
  return { ...actual, default: (props: LoginScreenProps) => {
    mocks.props = props
    return createElement('div', null, `${props.stage}|${props.email ? actual.maskEmail(props.email) : ''}|${props.resendIn}|${props.error?.code ?? ''}`)
  } }
})

import LoginGate from './LoginGate.tsx'

function render(url = 'http://localhost/?signin=1') {
  mocks.stateIndex = 0
  vi.stubGlobal('location', { search: new URL(url).search })
  vi.stubGlobal('window', { setInterval: vi.fn(() => 1), clearInterval: vi.fn() })
  return renderToStaticMarkup(createElement(LoginGate))
}

describe('LoginGate', () => {
  beforeEach(() => {
    mocks.requestLogin.mockReset().mockResolvedValue(undefined)
    mocks.getMe.mockReset()
    mocks.props = null
    mocks.state = []
    mocks.stateIndex = 0
    vi.unstubAllGlobals()
  })

  it('sends a login request and shows the masked address with the countdown', async () => {
    render()
    mocks.props!.onSend('anh@gmail.com')
    await vi.waitFor(() => expect(mocks.requestLogin).toHaveBeenCalledWith('anh@gmail.com'))
    expect(render()).toContain('sent|a**@gmail.com|60|')
    expect(mocks.props!.resendIn).toBe(60)
  })

  it('shows the home link on the login screen', () => {
    expect(render()).toContain('<a class="tc-btn tc-btn--ghost" href="/">Về trang chủ</a>')
  })

  it('shows expired token state', () => {
    expect(render('http://localhost/?login=expired')).toContain('expired||0|TOKEN_EXPIRED')
  })

  it('loads and confirms the account email for a successful login result', async () => {
    mocks.getMe.mockResolvedValue({ account: { email: 'anh@example.com' } })
    render('http://localhost/?login=ok')
    await vi.waitFor(() => expect(mocks.getMe).toHaveBeenCalled())
    expect(render('http://localhost/?login=ok')).toContain('Đã đăng nhập: anh@example.com')
  })

  it('passes API login-limit errors to the screen', async () => {
    const { ApiError } = await import('../../api/client.ts')
    mocks.requestLogin.mockRejectedValue(new ApiError(429, 'LOGIN_LIMIT', 'limited'))
    render()
    mocks.props!.onSend('anh@gmail.com')
    await vi.waitFor(() => expect(render()).toContain('start|a**@gmail.com|0|LOGIN_LIMIT'))
  })
})
