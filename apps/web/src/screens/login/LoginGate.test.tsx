import { Children, createElement, isValidElement, type ReactNode } from 'react'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LoginScreenProps } from './LoginScreen.tsx'

const mocks = vi.hoisted(() => ({
  requestLogin: vi.fn(), getMe: vi.fn(), inspectLogin: vi.fn(), confirmLogin: vi.fn(), props: null as LoginScreenProps | null,
  state: [] as unknown[], stateIndex: 0, location: null as URL | null,
  effects: [] as { deps?: readonly unknown[]; cleanup?: void | (() => void) }[], effectIndex: 0,
}))

vi.mock('react', async importOriginal => {
  const actual = await importOriginal<typeof import('react')>()
  const runEffect = (effect: () => void | (() => void), deps?: readonly unknown[]) => {
    const index = mocks.effectIndex++, previous = mocks.effects[index]
    if (previous && deps && previous.deps && deps.every((value, i) => Object.is(value, previous.deps![i]))) return
    previous?.cleanup?.()
    mocks.effects[index] = { deps, cleanup: effect() }
  }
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
    useEffect: runEffect,
    useLayoutEffect: runEffect,
    useCallback: <T extends (...args: never[]) => unknown>(callback: T) => callback,
  }
})
vi.mock('../../api/client.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/client.ts')>()
  return { ...actual, requestLogin: mocks.requestLogin, getMe: mocks.getMe, inspectLogin: mocks.inspectLogin, confirmLogin: mocks.confirmLogin }
})
vi.mock('./LoginScreen.tsx', async importOriginal => {
  const actual = await importOriginal<typeof import('./LoginScreen.tsx')>()
  return { ...actual, default: (props: LoginScreenProps) => {
    mocks.props = props
    return createElement('div', null, `${props.stage}|${props.email ? actual.maskEmail(props.email) : ''}|${props.resendIn}|${props.error?.code ?? ''}`)
  } }
})

import LoginGate from './LoginGate.tsx'

function render(url?: string) {
  mocks.stateIndex = 0
  mocks.effectIndex = 0
  if (url !== undefined || mocks.location === null) {
    const current = new URL(url ?? 'http://localhost/?signin=1')
    mocks.location = current
    vi.stubGlobal('location', current)
    vi.stubGlobal('history', { state: { navigation: 1 }, replaceState: vi.fn((_state, _title, path: string) => { current.href = new URL(path, current).href }) })
  }
  vi.stubGlobal('window', { setInterval: vi.fn(() => 1), clearInterval: vi.fn() })
  return renderToStaticMarkup(createElement(LoginGate))
}

function clickButton(label: string) {
  mocks.stateIndex = 0
  mocks.effectIndex = 0
  const find = (node: ReactNode): (() => void) | undefined => {
    if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(node)) return
    if (node.type === 'button' && node.props.children === label) return node.props.onClick
    for (const child of Children.toArray(node.props.children)) {
      const click = find(child)
      if (click) return click
    }
  }
  const click = find(LoginGate())
  expect(click).toBeTypeOf('function')
  click!()
}

describe('LoginGate', () => {
  beforeEach(() => {
    mocks.requestLogin.mockReset().mockResolvedValue(undefined)
    mocks.getMe.mockReset()
    mocks.inspectLogin.mockReset().mockResolvedValue({ email: 'a**@example.com' })
    mocks.confirmLogin.mockReset()
    mocks.props = null
    mocks.state = []
    mocks.stateIndex = 0
    mocks.effectIndex = 0
    mocks.effects = []
    mocks.location = null
    vi.unstubAllGlobals()
  })

  it('sends a login request and shows the masked address with the countdown', async () => {
    render()
    mocks.props!.onSend('anh@gmail.com')
    await vi.waitFor(() => expect(mocks.requestLogin).toHaveBeenCalledWith('anh@gmail.com'))
    const html = render()
    expect(html).toContain('sent|a**@gmail.com|60|')
    expect(html).toContain('role="status" aria-live="polite" aria-atomic="true">Đã gửi liên kết đăng nhập. Kiểm tra hộp thư và thư mục spam.')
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

  it.each([
    ['?signin=1&room=keep#confirm=secret&section=keep', '/?signin=1&room=keep#section=keep'],
    ['?room=keep&confirm=secret', '/?room=keep'],
    ['?confirm=old&signin=1#confirm=secret', '/?signin=1'],
  ])('scrubs %s before inspection and retains only the in-memory token', async (path, cleanPath) => {
    mocks.inspectLogin.mockImplementation(async () => {
      expect(history.replaceState).toHaveBeenCalledExactlyOnceWith({ navigation: 1 }, '', cleanPath)
      expect(location.href).not.toContain('confirm=')
      return { email: 'a**@example.com' }
    })
    expect(render(`http://localhost/${path}`)).toContain('Đang kiểm tra liên kết')
    await vi.waitFor(() => expect(mocks.inspectLogin).toHaveBeenCalledWith('secret'))
    expect(render()).toContain('Đăng nhập Thương Chiến Online với a**@example.com?')
    expect(mocks.confirmLogin).not.toHaveBeenCalled()
  })

  it('confirms using the captured token after the URL is scrubbed', async () => {
    mocks.getMe.mockResolvedValue({ account: { email: 'anh@example.com' } })
    render('http://localhost/?signin=1#confirm=secret')
    await vi.waitFor(() => expect(render()).toContain('Xác nhận đăng nhập'))
    expect(location.hash).toBe('')
    clickButton('Xác nhận đăng nhập')
    await vi.waitFor(() => expect(render()).toContain('Đã đăng nhập: anh@example.com'))
    expect(mocks.confirmLogin).toHaveBeenCalledExactlyOnceWith('secret')
    expect(history.replaceState).toHaveBeenCalledTimes(1)
  })

  it('retries inspection from memory without reloading the scrubbed URL', async () => {
    mocks.inspectLogin.mockRejectedValueOnce(new Error('offline'))
    render('http://localhost/?signin=1#confirm=secret')
    await vi.waitFor(() => expect(render()).toContain('Không thể kiểm tra liên kết'))
    clickButton('Thử lại')
    render()
    await vi.waitFor(() => expect(render()).toContain('Xác nhận đăng nhập'))
    expect(mocks.inspectLogin).toHaveBeenCalledTimes(2)
    expect(mocks.inspectLogin).toHaveBeenLastCalledWith('secret')
    expect(location.hash).toBe('')
  })

  it('sets a no-referrer policy before loading the app', () => {
    const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
    expect(html).toContain('<meta name="referrer" content="no-referrer" />')
    expect(html.indexOf('name="referrer"')).toBeLessThan(html.indexOf('<script'))
  })

  it('does not replace history without a token', () => {
    render()
    expect(history.replaceState).not.toHaveBeenCalled()
    expect(mocks.inspectLogin).not.toHaveBeenCalled()
  })

  it.each([[403, 'Mở liên kết trên đúng trình duyệt'], [400, 'Liên kết không còn hiệu lực'], [500, 'Không thể kiểm tra liên kết']] as const)('shows inspection error %s', async (status, copy) => {
    const { ApiError } = await import('../../api/client.ts')
    mocks.inspectLogin.mockRejectedValue(new ApiError(status, 'FAIL', 'failed'))
    render('http://localhost/?confirm=secret')
    await vi.waitFor(() => expect(render('http://localhost/?confirm=secret')).toContain(copy))
  })

  it('passes API login-limit errors to the screen', async () => {
    const { ApiError } = await import('../../api/client.ts')
    mocks.requestLogin.mockRejectedValue(new ApiError(429, 'LOGIN_LIMIT', 'limited'))
    render()
    mocks.props!.onSend('anh@gmail.com')
    await vi.waitFor(() => expect(render()).toContain('start|a**@gmail.com|0|LOGIN_LIMIT'))
  })
})
