import { Children, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HomeScreen from './HomeScreen.tsx'
import { readFileSync } from 'node:fs'

function buttons(node: ReactNode): Array<{ text: string; click: () => void }> {
  if (!isValidElement(node)) return []
  const props = node.props as { children?: ReactNode; onClick?: () => void; type?: string }
  if (node.type === 'button') return [{ text: renderToStaticMarkup(node), click: props.onClick ?? (() => {}) }]
  return Children.toArray(props.children).flatMap(buttons)
}

const match = (overrides: Partial<import('../../api/client.ts').MyMatch> = {}) => ({ matchId: 'match-123', mode: 'STANDARD_PVE' as const, phase: 'PREPARE' as const, round: 4, updatedAt: Date.parse('2026-11-30T10:00:00.000Z'), ...overrides })
const renderHome = (matches?: import('../../api/client.ts').MyMatch[] | null, matchesLoading = false) => renderToStaticMarkup(HomeScreen({ onPve: vi.fn(), onPvp: vi.fn(), onSignIn: vi.fn(), matches, matchesLoading }))

afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name}`)
})

describe('HomeScreen', () => {
  it('renders the three choices and invokes each handler', () => {
    const onPve = vi.fn()
    const onPvp = vi.fn()
    const onSignIn = vi.fn()
    const screen = HomeScreen({ onPve, onPvp, onSignIn })
    const html = renderToStaticMarkup(screen)
    expect(html).toContain('Thương Chiến Online')
    expect(html).toContain('Điều hành nhà phân phối hàng tiêu dùng trong 52 tuần.')
    expect(html).toContain('1 người + 7 NPC')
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
    expect(html).toContain('Tuần 4 · Chuẩn bị')
    expect(html).toContain('href="?match=match-123"')
    expect(html).toContain('Tiếp tục</a>')
  })

  it('ERROR saved-match-duration seed=1 week=52: never guesses a 12-week denominator for late matches', () => {
    const html = renderHome([match({ round: 13 }), match({ matchId: 'beta-finished', phase: 'FINISHED', round: 52 })])
    expect(html).toContain('Tuần 13 · Chuẩn bị')
    expect(html).toContain('Tuần 52 · Kết thúc')
    expect(html).not.toContain('/12')
  })

  it('puts finished matches under the disclosure', () => {
    const html = renderHome([match({ matchId: 'finished-1', phase: 'FINISHED', round: 12 })])
    expect(html).toContain('<summary>Xem trận đã xong (1)</summary>')
    expect(html).toContain('href="?match=finished-1"')
    expect(html).not.toContain('<h2 class="tc-home__matches-title">Tiếp tục trận</h2>')
  })

  it('R07-15 uses the tc container width rather than viewport width for the phone layout', () => {
    const css = readFileSync(new URL('./home.css', import.meta.url), 'utf8')
    expect(css).toContain('@container tc (max-width: 767px)')
    expect(css).not.toMatch(/@media\s*\(max-width:\s*767px\)/)
  })

  it('R07-02 allocates the full short viewport to a scrolling row even with five saved matches', () => {
    const css = readFileSync(new URL('./home.css', import.meta.url), 'utf8')
    const sharedCss = readFileSync(new URL('../../../../../packages/ui/src/styles/components.css', import.meta.url), 'utf8')
    expect(css).toContain('.tc-home-entry { grid-template-rows: minmax(0, 1fr); }')
    expect(css).toContain('.tc-home-entry > .tc-main { grid-row: 1; height: 100%; }')
    expect(sharedCss).toContain('.tc-main { grid-row: 3; overflow: auto; min-height: 0; }')
    const html = renderHome(Array.from({ length: 5 }, (_, i) => match({ matchId: `saved-${i}` })))
    expect(html.match(/Tiếp tục<\/a>/g)).toHaveLength(5)
    expect(html).toContain('Đăng nhập</button>')
  })

  it('R07-09 displays an announced history error and invokes retry without hiding the play choices', () => {
    const onRetryMatches = vi.fn()
    const screen = HomeScreen({ onPve: vi.fn(), onPvp: vi.fn(), onSignIn: vi.fn(), matchesFailed: true, onRetryMatches })
    const html = renderToStaticMarkup(screen)
    expect(html).toContain('role="alert">Không tải được danh sách trận')
    expect(html).toContain('Bắt đầu chơi')
    buttons(screen).find(action => action.text.includes('Thử lại'))!.click()
    expect(onRetryMatches).toHaveBeenCalledOnce()
  })

  it('shows a loading skeleton and hides the matches card after an empty response', () => {
    expect(renderHome(undefined, true)).toContain('class="tc-home__skeleton"')
    expect(renderHome(null)).not.toContain('tc-home__matches')
    expect(renderHome([])).not.toContain('tc-home__matches')
  })
})
