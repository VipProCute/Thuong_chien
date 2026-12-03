import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { sectorSwitchProps } from '../src/api/sector-switch.ts'
import SectorSwitchScreen, { SectorSwitchDialog, SectorSwitchStatus } from '../src/screens/sector-switch/index.tsx'
import { renderHooks, resetHooks } from './hook-runtime.ts'
import { sectorContent, sectorOwner } from './sector-wiring-fixtures.ts'

vi.mock('react', async original => ({ ...await original<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks, useId: () => 'sector-w11' }))

type Props = Record<string, any>
function elements(node: ReactNode, match: (node: ReactElement<Props>) => boolean): ReactElement<Props>[] {
  if (!isValidElement<Props>(node)) return []
  return [...(match(node) ? [node] : []), ...Children.toArray(node.props.children).flatMap(child => elements(child, match))]
}
function props() {
  return sectorSwitchProps({ state: sectorOwner(), content: structuredClone(sectorContent), onStay: vi.fn(),
    draft: { commands: [], add: vi.fn(), undo: vi.fn(), clear: vi.fn(), status: 'idle' },
    sync: { preview: null, pending: false, error: null, rejected: [], onRetry: vi.fn() } })
}
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=1`)
  resetHooks(); vi.unstubAllGlobals()
})

it.each([1, 4])('renders a zero-duration preparation meter with finite width and a valid ARIA range on day %i', day => {
  const p = props()
  p.owner!.day = day
  p.owner!.sector.activeProject = { id: 'zero-duration', fromCategoryId: 'C07', toCategoryId: 'C01', kind: 'NEAR',
    committedDay: 1, readyDay: 1, chargedFeeVnd: 12_000_000, initialRecognitionBps: 5000 }
  const html = renderToStaticMarkup(<SectorSwitchStatus {...p} />)
  expect(html).toContain('aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"')
  expect(html).toContain('width:100%')
  expect(html).toContain('đang chờ máy chủ xác nhận')
  expect(html).not.toMatch(/NaN|Infinity/)
})

it.each([true, false])('traps modal focus, handles Escape from descendants and returns only to a connected opener (%s)', connected => {
  const doc = { activeElement: null as unknown, addEventListener: vi.fn(), removeEventListener: vi.fn() }
  function control(disabled = false, visible = true, tabIndex = 0) {
    const item = { tabIndex, isConnected: true, matches: () => disabled, getClientRects: () => visible ? [{}] : [],
      focus: vi.fn(() => { doc.activeElement = item }) }
    return item
  }
  const opener = control(), first = control(), last = control(), disabled = control(true), hidden = control(false, false), skipped = control(false, true, -1)
  opener.isConnected = connected
  doc.activeElement = opener
  let items = [first, disabled, hidden, skipped, last]
  class Background { inert = false }
  const background = new Background(), alreadyInert = new Background()
  alreadyInert.inert = true
  const parent = { parentElement: null, children: [] as unknown[] }
  const node = { parentElement: parent, focus: vi.fn(() => { doc.activeElement = node }), querySelectorAll: vi.fn(() => items),
    contains: (target: unknown) => target === node || items.includes(target as typeof first) }
  parent.children = [node, background, alreadyInert]
  vi.stubGlobal('HTMLElement', Background)
  vi.stubGlobal('document', doc)
  const onClose = vi.fn()
  const tree = renderHooks(() => {
    const tree = SectorSwitchDialog({ p: props(), targetId: 'C01', onClose })
    elements(tree, row => row.props.role === 'dialog')[0].props.ref.current = node
    return tree
  })
  const dialog = elements(tree, row => row.props.role === 'dialog')[0]
  expect(dialog.props['aria-modal']).toBe('true')
  expect(doc.activeElement).toBe(node)
  expect(background.inert).toBe(true)
  function key(key: string, shiftKey = false, target: unknown = doc.activeElement) {
    return { key, shiftKey, target, currentTarget: node, preventDefault: vi.fn(), stopPropagation: vi.fn() }
  }
  let event = key('Tab')
  dialog.props.onKeyDown(event)
  expect(event.preventDefault).toHaveBeenCalledOnce()
  expect(doc.activeElement).toBe(first)
  event = key('Tab', true)
  dialog.props.onKeyDown(event)
  expect(event.preventDefault).toHaveBeenCalledOnce()
  expect(doc.activeElement).toBe(last)
  event = key('Tab')
  dialog.props.onKeyDown(event)
  expect(event.preventDefault).toHaveBeenCalledOnce()
  expect(doc.activeElement).toBe(first)
  dialog.props.onKeyDown(key('Tab'))
  expect(doc.activeElement).toBe(first)
  for (const item of [disabled, hidden, skipped]) expect(item.focus).not.toHaveBeenCalled()
  const keepFocus = doc.addEventListener.mock.calls.find(([name]) => name === 'focusin')![1]
  doc.activeElement = opener
  keepFocus({ target: opener })
  expect(doc.activeElement).toBe(node)
  first.focus()
  keepFocus({ target: first })
  expect(doc.activeElement).toBe(first)
  for (const target of [node, first, last]) {
    const escape = key('Escape', false, target)
    dialog.props.onKeyDownCapture(escape)
    expect(escape.preventDefault).toHaveBeenCalledOnce()
    expect(escape.stopPropagation).toHaveBeenCalledOnce()
  }
  expect(onClose).toHaveBeenCalledTimes(3)
  items = []
  node.focus()
  event = key('Tab')
  dialog.props.onKeyDown(event)
  expect(event.preventDefault).toHaveBeenCalledOnce()
  expect(doc.activeElement).toBe(node)
  resetHooks()
  expect(doc.removeEventListener).toHaveBeenCalledExactlyOnceWith('focusin', keepFocus)
  expect(background.inert).toBe(false)
  expect(alreadyInert.inert).toBe(true)
  expect(opener.focus).toHaveBeenCalledTimes(connected ? 1 : 0)
})

it('closes permanently when the chosen target disappears, without fallback or reopening until another click', () => {
  const p = props()
  const chosen = p.targets.find(row => row.category.id === 'C01')!
  const other = { ...chosen, category: { ...chosen.category, id: 'another-sector', name: 'Ngành khác' },
    quote: { ...chosen.quote!, toCategoryId: 'another-sector' } }
  p.targets = [chosen, other]
  const draw = () => renderHooks(() => SectorSwitchScreen(p))
  const detailButton = (tree: ReactNode) => elements(tree, row => Children.toArray(row.props.children).includes('Xem dự toán chi tiết'))[0]
  const dialogs = (tree: ReactNode) => elements(tree, row => row.type === SectorSwitchDialog)
  let tree = draw()
  detailButton(tree).props.onClick()
  tree = draw()
  expect(dialogs(tree)[0].props.targetId).toBe('C01')
  p.targets = [other]
  tree = draw()
  expect(dialogs(tree)).toHaveLength(0)
  expect(detailButton(tree).props.disabled).toBe(true)
  p.targets = [chosen, other]
  tree = draw()
  expect(dialogs(tree)).toHaveLength(0)
  detailButton(tree).props.onClick()
  expect(dialogs(draw())[0].props.targetId).toBe('C01')
  p.targets = []
  expect(dialogs(draw())).toHaveLength(0)
  p.targets = [chosen, other]
  expect(dialogs(draw())).toHaveLength(0)
})
