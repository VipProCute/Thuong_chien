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

const match = (overrides: Partial<import('../../api/client.ts').MyMatch> = {}) => ({ matchId: 'match-123', mode: 'STANDARD_PVE' as const, phase: 'PREPARE' as const, round: 4, updatedAt: Date.parse('2026-11-30T10:00:00.000Z'), ...overrides })
const renderHome = (matches?: import('../../api/client.ts').MyMatch[] | null, matchesLoading = false) => renderToStaticMarkup(HomeScreen({ onPve: vi.fn(), onPvp: vi.fn(), onSignIn: vi.fn(), matches, matchesLoading }))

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

  it('renders resumable matches with mode, week, phase and link', () => {
    const html = renderHome([match()])
    expect(html).toContain('Tiếp tục trận')
    expect(html).toContain('Chơi với máy')
    expect(html).toContain('Tuần 4/12 · Chuẩn bị')
    expect(html).toContain('href="?match=match-123"')
    expect(html).toContain('Tiếp tục</a>')
  })

  it('puts finished matches under the disclosure', () => {
    const html = renderHome([match({ matchId: 'finished-1', phase: 'FINISHED', round: 12 })])
    expect(html).toContain('<summary>Xem trận đã xong (1)</summary>')
    expect(html).toContain('href="?match=finished-1"')
    expect(html).not.toContain('<h2 class="tc-home__matches-title">Tiếp tục trận</h2>')
  })

  it('shows a loading skeleton and hides the matches card after an error or empty response', () => {
    expect(renderHome(undefined, true)).toContain('class="tc-home__skeleton"')
    expect(renderHome(null)).not.toContain('tc-home__matches')
    expect(renderHome([])).not.toContain('tc-home__matches')
  })
})
