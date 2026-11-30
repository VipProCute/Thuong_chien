import { Children, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import HomeScreen from './HomeScreen.tsx'

function buttons(node: ReactNode): Array<{ text: string; click: () => void }> {
  if (!isValidElement(node)) return []
  const props = node.props as { children?: ReactNode; onClick?: () => void; type?: string }
  if (node.type === 'button') return [{ text: renderToStaticMarkup(node), click: props.onClick ?? (() => {}) }]
  return Children.toArray(props.children).flatMap(buttons)
}

describe('HomeScreen', () => {
  it('renders the three choices and invokes each handler', () => {
    const onPve = vi.fn()
    const onPvp = vi.fn()
    const onSignIn = vi.fn()
    const screen = HomeScreen({ onPve, onPvp, onSignIn })
    const html = renderToStaticMarkup(screen)
    expect(html).toContain('Thương Chiến Online')
    expect(html).toContain('Điều hành nhà phân phối hàng tiêu dùng trong 12 tuần.')
    expect(html).toContain('1 người + 3 NPC')
    expect(html).toContain('2–8 người · mã mời')
    expect(html).toContain('Không bắt buộc khi chơi thử')
    const actions = buttons(screen)
    expect(actions).toHaveLength(3)
    actions.forEach(action => action.click())
    expect(onPve).toHaveBeenCalledOnce()
    expect(onPvp).toHaveBeenCalledOnce()
    expect(onSignIn).toHaveBeenCalledOnce()
  })
})
