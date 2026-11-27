import type { Phase } from '@tc/contracts'
import type { Route } from '../screens/types.js'

export type Tab = 'dms' | 'erp' | 'hrms'

export function routeFor(phase: Phase, tab: Tab): Route {
  switch (phase) {
    case 'SETUP': return 'setup'
    case 'REPORT':
    case 'FINISHED': return 'report'
    default: return tab
  }
}
