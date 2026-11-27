import type { Phase } from '@tc/contracts'
import type { Route } from '../screens/types.ts'

export type Tab = 'dms' | 'erp' | 'hrms'

export function hasOperationalChrome(phase: Phase): boolean {
  return phase === 'PREPARE' || phase === 'LOCKED' || phase === 'RESOLVING'
}

// Keys 1/2/3 pick a tab only while the operational tabs are visible.
export function tabForKey(phase: Phase, key: string): Tab | null {
  const tab = ({ '1': 'dms', '2': 'erp', '3': 'hrms' } as Record<string, Tab>)[key]
  return tab && hasOperationalChrome(phase) ? tab : null
}

export function routeFor(phase: Phase, tab: Tab): Route {
  switch (phase) {
    case 'SETUP': return 'setup'
    case 'REPORT':
    case 'FINISHED': return 'report'
    default: return tab
  }
}
