import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { fixtureContentMini, fixtureInventoryCase, type OwnerMatchState, type RoomView } from '@tc/contracts'
import SeasonCalendar from '../src/shell/SeasonCalendar.tsx'
import { matchWeeks } from '../src/shell/duration.ts'

const { companies, publicSignals, ledgerBalances, ...snapshot } = fixtureInventoryCase.state
const state: OwnerMatchState = { ...snapshot, company: companies[0], competitors: publicSignals, ledgerBalances: ledgerBalances[0] }
const room: RoomView = { matchId: state.matchId, weeks: 52, status: 'ACTIVE', isHost: true, seats: [{ name: 'Bạn', you: true, ready: false, connected: true }] }
afterEach(({ task }) => {
  if (task.result?.state === 'fail') console.error(`ERROR ${task.name} seed=1 week=52`)
})

describe('match duration', () => {
  it('prefers stored owner duration, then room duration, and keeps legacy responses at 12', () => {
    expect(matchWeeks(state)).toBe(12)
    expect(matchWeeks({ ...state, room })).toBe(52)
    expect(matchWeeks({ ...state, weeks: 26, room })).toBe(26)
    expect(matchWeeks({ ...state, weeks: 12, room })).toBe(12)
  })

  it('shows an honest empty state when the legacy save has no calendar anchor', () => {
    const html = renderToStaticMarkup(createElement(SeasonCalendar, { state: { ...state, weeks: 52, startWeekOfYear: undefined }, content: fixtureContentMini }))
    expect(html).toContain('Chưa có lịch mùa vụ')
    expect(html).not.toContain('s52-quarters')
  })

  it('renders all 52 weeks and wraps public seasons without inventing event dates', () => {
    const html = renderToStaticMarkup(createElement(SeasonCalendar, {
      state: { ...state, weeks: 52, round: 51, startWeekOfYear: 51, marketNews: [{ kind: 'EVENT', id: 'warning', name: 'Tin cảnh báo', text: 'Chưa có lịch', regionIds: [], categoryIds: [], weeksLeft: 2 }] },
      content: { ...fixtureContentMini, seasons: [{ id: 'new-year', name: 'Đầu năm', fromWeek: 1, toWeek: 2, scope: {}, effects: [] }] },
    }))
    expect(html).toContain('aria-label="Tuần 3, đã qua, Đầu năm"')
    expect(html).toContain('aria-label="Tuần 51, hiện tại"')
    expect(html).toContain('aria-label="Tuần 52, sắp tới"')
    expect(html).not.toContain('Tin cảnh báo')
    expect(html).not.toContain('/12')
  })
})
