import { Children, isValidElement } from 'react'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHooks, resetHooks } from '../../../test/hook-runtime.ts'
import LoginScreen, { type LoginScreenProps } from './LoginScreen.tsx'

const mocks = vi.hoisted(() => ({ startGoogleLogin: vi.fn(), assign: vi.fn() }))
vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('../../../test/hook-runtime.ts')).hooks }))
vi.mock('../../api/client.ts', async original => ({ ...await original<typeof import('../../api/client.ts')>(), startGoogleLogin: mocks.startGoogleLogin }))

import { ApiError } from '../../api/client.ts'
import LoginGate from './LoginGate.tsx'
import App from '../../App.tsx'

const googleUrl = 'https://accounts.google.com/o/oauth2/v2/auth?state=test'
function render() {
  return renderHooks(() => {
    const tree = LoginGate()
    const screen = Children.toArray(tree.props.children).find(node => isValidElement(node) && node.type === LoginScreen)
    if (!isValidElement<LoginScreenProps>(screen)) throw new Error('LoginScreen missing')
    return { html: renderToStaticMarkup(tree), props: screen.props }
  })
}
function setLocation(search = '') {
  vi.stubGlobal('location', { href: `http://localhost/${search}`, search, hash: '', assign: mocks.assign })
}

beforeEach(() => {
  mocks.startGoogleLogin.mockReset().mockResolvedValue({ url: googleUrl })
  mocks.assign.mockReset()
  setLocation('?signin=1')
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name}`)
  resetHooks(); vi.unstubAllGlobals()
})

describe('Google LoginGate', () => {
  it.each(['?signin=1', '?signin=1&auth=error', '?auth=error'])('routes %s to Google login', search => {
    setLocation(search)
    expect(renderHooks(App).type).toBe(LoginGate)
  })

  it.each(['?auth=ok', '?login=ok', '?confirm=secret', '#confirm=secret'])('does not route %s to a legacy login stage', search => {
    setLocation(search)
    expect(renderHooks(App).type).not.toBe(LoginGate)
  })

  it('starts Google sign-in, navigates to the returned URL, and stays busy until navigation', async () => {
    render().props.onSignIn()
    expect(render().props.busy).toBe(true)
    await vi.waitFor(() => expect(mocks.assign).toHaveBeenCalledExactlyOnceWith(googleUrl))
    expect(mocks.startGoogleLogin).toHaveBeenCalledExactlyOnceWith()
    expect(render().props.busy).toBe(true)
  })

  it('ignores repeated sign-in clicks while a request or navigation is pending', async () => {
    const { onSignIn } = render().props
    onSignIn()
    onSignIn()
    await vi.waitFor(() => expect(mocks.assign).toHaveBeenCalledOnce())
    render().props.onSignIn()
    expect(mocks.startGoogleLogin).toHaveBeenCalledOnce()
  })

  it('shows the callback failure message without starting a request', () => {
    setLocation('?signin=1&auth=error')
    const { html, props } = render()
    expect(html).toContain('Đăng nhập Google không thành công. Vui lòng thử lại.')
    expect(props.busy).toBe(false)
    expect(mocks.startGoogleLogin).not.toHaveBeenCalled()
  })

  it.each([
    [new ApiError(503, 'LOGIN_UNAVAILABLE', 'disabled'), 'Đăng nhập Google chưa được bật trên máy chủ này.'],
    [new TypeError('offline'), 'Không thể kết nối. Vui lòng thử lại.'],
    [new ApiError(500, 'INTERNAL', 'failed'), 'Không thể kết nối. Vui lòng thử lại.'],
  ])('shows a recoverable error for %s', async (error, message) => {
    mocks.startGoogleLogin.mockRejectedValueOnce(error)
    render().props.onSignIn()
    await vi.waitFor(() => expect(render().html).toContain(message))
    expect(render().props.busy).toBe(false)
    expect(mocks.assign).not.toHaveBeenCalled()
    render().props.onSignIn()
    expect(render().props.error).toBeUndefined()
    await vi.waitFor(() => expect(mocks.assign).toHaveBeenCalledExactlyOnceWith(googleUrl))
  })

  it('clears a callback error when retrying Google sign-in', async () => {
    setLocation('?auth=error')
    render().props.onSignIn()
    expect(render().props.error).toBeUndefined()
    await vi.waitFor(() => expect(mocks.assign).toHaveBeenCalledOnce())
  })

  it('keeps the home link and ignores legacy magic-link parameters and fragments', () => {
    setLocation('?signin=1&login=expired&confirm=secret')
    location.hash = '#confirm=secret'
    expect(render().html).toContain('<a class="tc-btn tc-btn--ghost" href="/">Về trang chủ</a>')
    expect(render().props.error).toBeUndefined()
    expect(mocks.startGoogleLogin).not.toHaveBeenCalled()
    expect(mocks.assign).not.toHaveBeenCalled()
  })

  it('sets a no-referrer policy before loading the app', () => {
    const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
    expect(html).toContain('<meta name="referrer" content="no-referrer" />')
    expect(html.indexOf('name="referrer"')).toBeLessThan(html.indexOf('<script'))
  })
})
