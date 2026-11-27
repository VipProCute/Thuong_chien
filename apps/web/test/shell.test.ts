import { describe, expect, it } from 'vitest'
import { mayShowDraftToast, SCREENS } from '../src/App.tsx'
import { hasOperationalChrome, routeFor, tabForKey } from '../src/shell/routing.ts'
import { shortcutMap } from '../src/shell/shortcuts.ts'

describe('shell routing', () => {
  it('only shows draft toasts during preparation', () => {
    expect(['SETUP', 'PREPARE', 'LOCKED', 'RESOLVING', 'REPORT', 'FINISHED'].map(phase => mayShowDraftToast(phase as import('@tc/contracts').Phase))).toEqual([false, true, false, false, false, false])
    expect(mayShowDraftToast(undefined)).toBe(false)
  })

  it('has a screen for every route', () => {
    expect(Object.keys(SCREENS).sort()).toEqual(['dms', 'erp', 'hrms', 'report', 'setup'])
  })

  it('shows operational chrome only while a week is being prepared or resolved', () => {
    expect(['PREPARE', 'LOCKED', 'RESOLVING'].map(phase => hasOperationalChrome(phase as 'PREPARE' | 'LOCKED' | 'RESOLVING'))).toEqual([true, true, true])
    expect(['SETUP', 'REPORT', 'FINISHED'].map(phase => hasOperationalChrome(phase as 'SETUP' | 'REPORT' | 'FINISHED'))).toEqual([false, false, false])
  })

  it('maps number keys to tabs only while operational chrome is shown', () => {
    expect(['1', '2', '3', 'x'].map(key => tabForKey('PREPARE', key))).toEqual(['dms', 'erp', 'hrms', null])
    expect(['1', '2', '3'].map(key => tabForKey('LOCKED', key))).toEqual(['dms', 'erp', 'hrms'])
    expect(['1', '2', '3'].map(key => tabForKey('SETUP', key))).toEqual([null, null, null])
    expect(['1', '2', '3'].map(key => tabForKey('REPORT', key))).toEqual([null, null, null])
  })

  it('routes phases and preserves the chosen operational tab', () => {
    expect(routeFor('SETUP', 'erp')).toBe('setup')
    expect(routeFor('PREPARE', 'dms')).toBe('dms')
    expect(routeFor('PREPARE', 'erp')).toBe('erp')
    expect(routeFor('PREPARE', 'hrms')).toBe('hrms')
    expect(routeFor('LOCKED', 'erp')).toBe('erp')
    expect(routeFor('RESOLVING', 'hrms')).toBe('hrms')
    expect(routeFor('REPORT', 'dms')).toBe('report')
    expect(routeFor('FINISHED', 'dms')).toBe('report')
  })
})

describe('shell shortcuts', () => {
  it('maps the documented keys to actions', () => {
    expect(shortcutMap).toEqual({ '1': 'dms', '2': 'erp', '3': 'hrms', Enter: 'ready', m: 'marketplace', Escape: 'close' })
  })
})
