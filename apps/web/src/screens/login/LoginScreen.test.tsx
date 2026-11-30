import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import LoginScreen, { maskEmail, submitEmail, type LoginScreenProps } from './LoginScreen.tsx'

const props: LoginScreenProps = { stage: 'start', resendIn: 0, busy: false, onSend() {}, onResend() {}, onChangeEmail() {} }
const render = (extra: Partial<LoginScreenProps> = {}) => renderToStaticMarkup(createElement(LoginScreen, { ...props, ...extra }))

describe('login screen', () => {
  it.each([
    ['start', 'Đăng nhập'], ['sent', 'Kiểm tra hộp thư'], ['verifying', 'Đang đăng nhập…'], ['expired', 'Liên kết không còn hiệu lực'],
  ] as const)('renders the %s stage', (stage, copy) => expect(render({ stage, email: 'anh@gmail.com', busy: stage === 'verifying' })).toContain(copy))

  it('masks all but the first local-part character', () => {
    expect(maskEmail('anh@gmail.com')).toBe('a**@gmail.com')
    expect(maskEmail('a@gmail.com')).toBe('a**@gmail.com')
  })

  it('sends the trimmed email address', () => {
    const onSend = vi.fn()
    submitEmail('  anh@gmail.com  ', onSend)
    expect(onSend).toHaveBeenCalledExactlyOnceWith('anh@gmail.com')
  })

  it('disables resend while the countdown is active', () => {
    expect(render({ stage: 'sent', email: 'anh@gmail.com', resendIn: 60 })).toMatch(/disabled=""[^>]*>Gửi lại sau 60 giây/)
    expect(render({ stage: 'sent', email: 'anh@gmail.com', resendIn: 0 })).toContain('>Gửi lại</button>')
  })

  it.each([
    ['TOKEN_EXPIRED', 'Liên kết đăng nhập đã hết hạn.'],
    ['TOKEN_USED', 'Liên kết đăng nhập đã được sử dụng.'],
  ])('shows %s explanation once without an alert', (code, message) => {
    const html = render({ stage: 'expired', error: { code } })
    expect(html.split(message)).toHaveLength(2)
    expect(html).not.toContain('tc-alert')
  })

  it('keeps other errors visible on the expired screen', () => {
    expect(render({ stage: 'expired', error: { code: 'OTHER' } })).toContain('tc-alert')
  })

  it.each([
    ['BAD_EMAIL', 'Vui lòng nhập địa chỉ email hợp lệ.'],
    ['LOGIN_LIMIT', 'Bạn đã yêu cầu quá nhiều lần. Vui lòng thử lại sau.'],
    ['TOKEN_EXPIRED', 'Liên kết đăng nhập đã hết hạn.'],
    ['TOKEN_USED', 'Liên kết đăng nhập đã được sử dụng.'],
    ['OTHER', 'Không thể kết nối. Vui lòng thử lại.'],
  ])('maps error %s to Vietnamese copy', (code, message) => expect(render({ error: { code } })).toContain(message))
})
