import { describe, expect, it } from 'vitest'
import { SCREENS } from '../src/App.tsx'
import { routeFor } from '../src/shell/routing.ts'
import { shortcutMap } from '../src/shell/shortcuts.ts'

describe('shell routing', () => {
  it('has a screen for every route', () => {
    expect(Object.keys(SCREENS).sort()).toEqual(['dms', 'erp', 'hrms', 'report', 'setup'])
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
