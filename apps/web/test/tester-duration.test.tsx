import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixtureContentMini, type PlanRequest, type PlanResult } from '@tc/contracts'
import { renderHooks, resetHooks } from './hook-runtime.ts'

const mocks = vi.hoisted(() => ({ createMatch: vi.fn(), runPlan: vi.fn(), assign: vi.fn(),
  formats: null as null | ((value: string) => void), weeksMax: 0, buttons: new Map<string, () => void>(),
}))
vi.mock('react', async importOriginal => ({ ...await importOriginal<typeof import('react')>(), ...(await import('./hook-runtime.ts')).hooks }))
vi.mock('../src/api/client.ts', async importOriginal => ({ ...await importOriginal<typeof import('../src/api/client.ts')>(), createMatch: mocks.createMatch, runPlan: mocks.runPlan }))
vi.mock('@tc/ui', async importOriginal => {
  const ui = await importOriginal<typeof import('@tc/ui')>()
  return { ...ui, useToast: () => ({ toasts: [], show: vi.fn(), dismiss: vi.fn() }),
    Segmented: (props: Parameters<typeof ui.Segmented>[0]) => { if (props.label === 'Định dạng trận thử') mocks.formats = props.onChange; return createElement(ui.Segmented, props) },
    Stepper: (props: Parameters<typeof ui.Stepper>[0]) => { if (props.label === 'Số tuần') mocks.weeksMax = props.max!; return createElement(ui.Stepper, props) },
    Button: (props: Parameters<typeof ui.Button>[0]) => { mocks.buttons.set(renderToStaticMarkup(createElement('span', null, props.children)).replace(/<[^>]*>/g, ''), () => props.onClick?.({} as never)); return createElement(ui.Button, props) },
  }
})
import TesterPanel from '../src/tester/TesterPanel.tsx'

const render = () => renderHooks(() => renderToStaticMarkup(createElement(TesterPanel)))
const load = async () => { render(); await Promise.resolve(); await Promise.resolve(); return render() }
beforeEach(() => {
  vi.clearAllMocks(); mocks.buttons.clear(); mocks.formats = null; mocks.weeksMax = 0
  mocks.createMatch.mockImplementation(async (config: { contentVersion: string; weeks: number }) => ({
    state: { matchId: `test-${config.weeks}`, competitors: [] }, content: { ...fixtureContentMini, contentVersion: config.contentVersion },
  }))
  mocks.runPlan.mockImplementation(async (request: PlanRequest): Promise<PlanResult> => {
    const stat = { p10: 0, median: 0, p90: 0 }
    return { request, weeks: Array.from({ length: request.weeks }, (_, i) => ({ week: i + 1, profit: stat, cash: stat, revenue: stat, shareBps: stat, alerts: stat, stockoutDays: stat, npcShareBps: {} })),
      summary: { totalProfit: stat, finalCash: stat, cashCrisisSeeds: 0, invariantViolations: 0, bestSeed: 1, worstSeed: 1 }, elapsedMs: 1 }
  })
  vi.stubGlobal('location', { assign: mocks.assign })
})
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=52`)
  resetHooks(); vi.unstubAllGlobals()
})

describe('tester match formats', () => {
  it('creates playable M1 and Beta matches and sends their content and duration to the simulator', async () => {
    await load()
    expect(mocks.createMatch).toHaveBeenLastCalledWith({ contentVersion: 'an-phu-m1', weeks: 12, mode: 'STANDARD_PVE' })
    expect(mocks.weeksMax).toBe(12)
    mocks.buttons.get('Chơi trận thử 12 tuần')!()
    expect(mocks.assign).toHaveBeenLastCalledWith('?match=test-12')
    mocks.buttons.get('Chạy mô phỏng')!()
    await load()
    expect(mocks.runPlan).toHaveBeenLastCalledWith(expect.objectContaining({ contentVersion: 'an-phu-m1', weeks: 12 }))

    mocks.formats!('beta')
    expect(render()).toContain('Đang tải nội dung…')
    const html = await load()
    expect(mocks.createMatch).toHaveBeenLastCalledWith({ contentVersion: 'an-phu-beta', weeks: 52, mode: 'STANDARD_PVE' })
    expect(mocks.weeksMax).toBe(52)
    expect(html).toContain('Chơi trận thử 52 tuần')
    mocks.buttons.get('Chơi trận thử 52 tuần')!()
    expect(mocks.assign).toHaveBeenLastCalledWith('?match=test-52')
    mocks.buttons.get('Chạy mô phỏng')!()
    const result = await load()
    expect(mocks.runPlan).toHaveBeenLastCalledWith(expect.objectContaining({ contentVersion: 'an-phu-beta', weeks: 52 }))
    expect(result).toContain('Tuần 52')
    expect(result).toContain('>T52</text>')
    expect(result.match(/tc-tester__point/g)).toHaveLength(52)
    expect(result.match(/text-anchor="middle">T/g)!.length).toBeLessThanOrEqual(12)
    expect(result).toContain('tabindex="0" aria-label="Tuần 52:')
  })

  it('keeps format selection available after load failure and can switch back to M1', async () => {
    await load()
    mocks.createMatch.mockRejectedValueOnce(new Error('Beta unavailable'))
    mocks.formats!('beta')
    expect(await load()).toContain('Beta unavailable')
    mocks.formats!('m1')
    expect(await load()).toContain('Chơi trận thử 12 tuần')
    expect(mocks.weeksMax).toBe(12)
  })
})
