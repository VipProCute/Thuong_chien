import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase } from '@tc/contracts'
import { Drawer } from '@tc/ui'
import { renderHooks, resetHooks } from './hook-runtime.ts'
import DmsScreen from '../src/screens/dms/index.tsx'
import LobbyScreen from '../src/screens/lobby/LobbyScreen.tsx'

vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks, useId: () => 'test-id' }))

type Props = Record<string, any>
function elements(node: ReactNode, match: (node: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (!isValidElement<Props>(node)) return []
  return [...(match(node) ? [node] : []), ...Children.toArray(node.props.children).flatMap(child => elements(child, match))]
}
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name}`)
  resetHooks(); vi.unstubAllGlobals()
})

describe('accessibility control regressions', () => {
  it('R07-04 lets Tab and Shift+Tab leave the non-modal DMS drawer, retaining Escape and focus restoration', () => {
    const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
    const state = { ...snapshot, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
    const screen = renderHooks(() => DmsScreen({ view: { state }, content: fixtureContentMini, companyId: state.company.id,
      report: null, focusClusterId: null, draft: { commands: [], status: 'idle', add() {}, undo() {}, clear() {} }, navigate() {}, refresh: async () => {},
    }))
    const wrapper = elements(screen, node => Boolean(node.props.onKeyDownCapture))[0]
    expect(wrapper).toBeDefined()
    for (const shiftKey of [false, true]) {
      const event = { key: 'Tab', shiftKey, stopPropagation: vi.fn(), preventDefault: vi.fn() }
      wrapper.props.onKeyDownCapture(event)
      expect(event.stopPropagation).toHaveBeenCalledOnce()
      expect(event.preventDefault).not.toHaveBeenCalled()
    }
    const escape = { key: 'Escape', stopPropagation: vi.fn() }
    wrapper.props.onKeyDownCapture(escape)
    expect(escape.stopPropagation).not.toHaveBeenCalled()
    resetHooks()
    class Opener { isConnected = true; focus = vi.fn() }
    const opener = new Opener()
    vi.stubGlobal('HTMLElement', Opener)
    vi.stubGlobal('document', { activeElement: opener })
    const onClose = vi.fn()
    const drawer = renderHooks(() => Drawer({ open: true, title: 'Cụm', children: 'Nội dung', onClose }))
    expect(renderToStaticMarkup(drawer)).toContain('aria-modal="false"')
    elements(drawer, node => node.type === 'aside')[0].props.onKeyDown(escape)
    expect(onClose).toHaveBeenCalledOnce()
    renderHooks(() => Drawer({ open: false, title: 'Cụm', children: 'Nội dung', onClose }))
    expect(opener.focus).toHaveBeenCalledOnce()
  })

  it('R07-07 associates and announces errors for whitespace names and short invite codes, then submits corrected values', () => {
    const onCreate = vi.fn(), onJoin = vi.fn()
    const render = () => renderHooks(() => LobbyScreen({ busy: false, onCreate, onJoin, onStart() {}, onCopyCode() {} }))
    const inputs = () => elements(render(), node => node.type === 'input')
    const forms = () => elements(render(), node => node.type === 'form')
    inputs()[0].props.onChange({ target: { value: '   ' } })
    forms()[0].props.onSubmit({ preventDefault() {} })
    expect(onCreate).not.toHaveBeenCalled()
    let html = renderToStaticMarkup(render())
    expect(html).toContain('aria-invalid="true" aria-describedby="create-name-error"')
    expect(html).toContain('id="create-name-error" class="tc-field__hint" role="alert"')
    inputs()[1].props.onChange({ target: { value: '   ' } })
    inputs()[2].props.onChange({ target: { value: 'abc' } })
    forms()[1].props.onSubmit({ preventDefault() {} })
    html = renderToStaticMarkup(render())
    expect(onJoin).not.toHaveBeenCalled()
    expect(html).toContain('aria-invalid="true" aria-describedby="join-name-error"')
    expect(html).toContain('aria-invalid="true" aria-describedby="join-code-error"')
    expect(html).toContain('Vui lòng nhập đủ 8 ký tự mã mời hợp lệ.')
    expect(html).toContain('id="join-code-error" class="tc-field__hint" role="alert"')
    inputs()[0].props.onChange({ target: { value: ' An ' } })
    forms()[0].props.onSubmit({ preventDefault() {} })
    inputs()[1].props.onChange({ target: { value: ' Bình ' } })
    inputs()[2].props.onChange({ target: { value: 'abcd2345' } })
    forms()[1].props.onSubmit({ preventDefault() {} })
    expect(onCreate).toHaveBeenCalledExactlyOnceWith('An')
    expect(onJoin).toHaveBeenCalledExactlyOnceWith('Bình', 'ABCD2345')
    expect(renderToStaticMarkup(render())).not.toContain('aria-invalid="true"')
  })
})
