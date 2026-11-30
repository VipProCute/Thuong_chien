import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RoomView } from '@tc/contracts'
import LobbyScreen, { submitCreate, submitJoin, type LobbyScreenProps } from './LobbyScreen.tsx'

const props: LobbyScreenProps = { busy: false, onCreate() {}, onJoin() {}, onStart() {}, onCopyCode() {} }
const room: RoomView = {
  matchId: 'match-1', status: 'LOBBY', isHost: true, inviteCode: 'ABCD2345',
  seats: [{ name: 'An', ready: false, connected: true, you: true }, { name: 'Bình', ready: false, connected: false, you: false }],
}
const render = (extra: Partial<LobbyScreenProps> = {}) => renderToStaticMarkup(createElement(LobbyScreen, { ...props, ...extra }))

describe('lobby screen', () => {
  it('renders labelled create and join forms', () => {
    const html = render()
    for (const text of ['Tạo phòng', 'Vào phòng', 'Tên hiển thị', 'Mã mời', 'maxLength="8"']) expect(html).toContain(text)
    expect(html).toContain('<a class="tc-btn tc-btn--ghost" href="/">Về trang chủ</a>')
  })

  it('shows host controls and eight seats, with identity and connection states', () => {
    const html = render({ room })
    for (const text of ['ABCD2345', 'Sao chép mã', 'Bắt đầu', '2 người · 6 NPC', 'Đang kết nối', 'Mất kết nối']) expect(html).toContain(text)
    expect(html).toMatch(/An<\/strong><span class="tc-badge tc-badge--me">Bạn/)
    expect(html.match(/Ghế trống — NPC sẽ chơi/g)).toHaveLength(6)
    expect(html).toContain('aria-live="polite"')
  })

  it('R07-16 presents clipboard outcome in a polite status and visible guidance', () => {
    const html = render({ room, copyStatus: 'Không sao chép được. Hãy chọn mã mời để sao chép thủ công.' })
    expect(html).toContain('role="status" aria-live="polite" aria-atomic="true">Không sao chép được. Hãy chọn mã mời để sao chép thủ công.')
    expect(html).toContain('<p class="tc-card__sub">Không sao chép được. Hãy chọn mã mời để sao chép thủ công.</p>')
  })

  it('hides the code and start controls from guests', () => {
    const html = render({ room: { ...room, isHost: false, inviteCode: undefined, seats: room.seats.map((seat, i) => ({ ...seat, you: i === 1 })) } })
    expect(html).not.toContain('ABCD2345')
    expect(html).not.toContain('Bắt đầu</button>')
    expect(html).toContain('Chờ chủ phòng bắt đầu…')
    expect(html).toMatch(/Bình<\/strong><span class="tc-badge tc-badge--me">Bạn/)
  })

  it.each([
    ['ROOM_NOT_FOUND', 'Không tìm thấy phòng'], ['ROOM_FULL', 'Phòng đã đủ 8 người'],
    ['ROOM_CLOSED', 'Phòng đã đóng'], ['JOIN_LIMIT', 'Bạn đã thử quá nhiều lần'],
    ['NOT_HOST', 'Chỉ chủ phòng'], ['OTHER', 'Không thể kết nối'],
  ])('renders error %s', (code, message) => expect(render({ error: { code } })).toContain(message))

  it('shows loading and disables actions while busy', () => {
    expect(render({ busy: true })).toContain('Đang xử lý…')
    expect(render({ busy: true, room })).toMatch(/disabled=""[^>]*>Bắt đầu/)
  })

  it('passes trimmed values to create and join callbacks and rejects invalid values', () => {
    const create = vi.fn(), join = vi.fn()
    submitCreate('  An  ', create)
    submitJoin(' Bình ', ' ABCD2345 ', join)
    submitCreate('  ', create)
    submitJoin('Bình', 'invalid', join)
    expect(create).toHaveBeenCalledOnce()
    expect(create).toHaveBeenCalledWith('An')
    expect(join).toHaveBeenCalledOnce()
    expect(join).toHaveBeenCalledWith('Bình', 'ABCD2345')
  })
})
