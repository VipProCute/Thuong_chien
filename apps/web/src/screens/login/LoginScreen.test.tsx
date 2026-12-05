import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import LoginScreen, { type LoginScreenProps } from './LoginScreen.tsx'

const props: LoginScreenProps = { busy: false, onSignIn() {} }
const render = (extra: Partial<LoginScreenProps> = {}) => renderToStaticMarkup(createElement(LoginScreen, { ...props, ...extra }))

afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name}`)
})

describe('Google login screen', () => {
  it('renders one styled Google button without email or magic-link controls', () => {
    const html = render()
    expect(html).toContain('Đăng nhập bằng Google</button>')
    expect(html.match(/<button /g)).toHaveLength(1)
    expect(html).toContain('class="tc-btn tc-btn--primary tc-btn--block"')
    expect(html).toContain('min-height:var(--tc-touch)')
    expect(html).not.toContain('<input')
    expect(html).not.toContain('liên kết')
    expect(html).not.toContain('disabled=""')
  })

  it('disables the busy button and announces the redirect', () => {
    const html = render({ busy: true })
    expect(html).toContain('disabled="" aria-busy="true"')
    expect(html).toContain('role="status" aria-live="polite" aria-atomic="true">Đang chuyển tới Google…')
  })

  it.each([
    ['GOOGLE_ERROR', 'Đăng nhập Google không thành công. Vui lòng thử lại.'],
    ['LOGIN_UNAVAILABLE', 'Đăng nhập Google chưa được bật trên máy chủ này.'],
    ['NETWORK', 'Không thể kết nối. Vui lòng thử lại.'],
    ['OTHER', 'Không thể kết nối. Vui lòng thử lại.'],
  ])('maps error %s to announced Vietnamese copy', (code, message) => {
    const html = render({ error: { code } })
    expect(html).toContain(message)
    expect(html).toContain('role="status" aria-live="polite" aria-atomic="true"><div class="tc-alert')
  })
})
