import { Children, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { RoomSeatView } from '@tc/contracts'
import { ConnectionAlert, ReadyWaitPanel, ReportAckBar } from './index.tsx'

const seats: RoomSeatView[] = [
  { name: 'An', you: true, connected: true, ready: true },
  { name: 'Bình', you: false, connected: true, ready: false },
  { name: 'Chi', you: false, connected: false, ready: true },
]

function button(node: ReactNode): { onClick(): void, disabled: boolean } | undefined {
  if (!isValidElement<{ children?: ReactNode, onClick(): void, disabled: boolean }>(node)) return
  if (node.type === 'button') return node.props
  for (const child of Children.toArray(node.props.children)) {
    const found = button(child)
    if (found) return found
  }
}

describe('PvP waiting components', () => {
  it('shows connected ready counts, self, disconnect takeover and the deadline', () => {
    const html = renderToStaticMarkup(<ReadyWaitPanel seats={seats} phase="PREPARE" secondsLeft={30} />)
    expect(html).toContain('1/2 người đang kết nối đã sẵn sàng')
    expect(html).toContain('Bạn · An')
    expect(html).toContain('… Đang quyết định')
    expect(html).toContain('⚠ Mất kết nối — NPC tạm chơi')
    expect(html).toContain('0:30')
    expect(html).toContain('aria-live="polite"')
    expect(renderToStaticMarkup(<ReadyWaitPanel seats={seats} phase="RESOLVING" secondsLeft={0} />)).toContain('Đang xử lý tuần…')
  })

  it('shows acknowledgement count and calls the action, then hides it when acknowledged', () => {
    const onAck = vi.fn()
    const props = { seats, acknowledged: false, secondsLeft: 30, busy: false, onAck }
    const html = renderToStaticMarkup(<ReportAckBar {...props} />)
    expect(html).toContain('1/2 người đã xem · tự sang tuần sau 0:30')
    expect(html).toContain('Đã xem xong')
    button(ReportAckBar(props))?.onClick()
    expect(onAck).toHaveBeenCalledOnce()
    const acknowledged = renderToStaticMarkup(<ReportAckBar {...props} acknowledged />)
    expect(acknowledged).toContain('Chờ người khác xem báo cáo…')
    expect(acknowledged).not.toContain('Đã xem xong')
    expect(button(ReportAckBar({ ...props, busy: true }))?.disabled).toBe(true)
  })

  it('offers retry and disables it while retrying', () => {
    const onRetry = vi.fn()
    const props = { retrying: false, onRetry }
    expect(renderToStaticMarkup(<ConnectionAlert {...props} />)).toContain('Mất kết nối, đang thử lại…')
    button(ConnectionAlert(props))?.onClick()
    expect(onRetry).toHaveBeenCalledOnce()
    expect(button(ConnectionAlert({ ...props, retrying: true }))?.disabled).toBe(true)
  })
})
