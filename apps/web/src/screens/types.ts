// Seam between the app shell (owns App.tsx, layout, data loading) and each screen (owns screens/<Name>/).
// Coordinator-owned: change only through the coordinator.
import type { Command, Content, GetStateResponse, WeeklyReport } from '@tc/contracts'
import type { DraftStatus } from '../api/draft.ts'

/** Content the player may see: no hidden cohort demand or envelopes (GDD §10.1, no oracle). */
export type PublicContent = Omit<Content, 'cohorts' | 'market' | 'events' | 'eventRules'>

export type Route = 'setup' | 'dms' | 'erp' | 'hrms' | 'report'

/** What the draft store gives a screen. One command per type + target; undo until lock. */
export type DraftApi = {
  commands: Command[]
  add(command: Command): void
  undo(): void
  clear(): void
  status: DraftStatus
}

export type ScreenProps = {
  /** Server view for the player: own company in full, others only as public signals. */
  view: GetStateResponse
  content: PublicContent
  companyId: string
  draft: DraftApi
  /** Latest weekly report for this company, if a week has been resolved. */
  report: WeeklyReport | null
  /** Cluster to focus when arriving from an alert (alert → cluster navigation, GDD §9). */
  focusClusterId: string | null
  navigate(to: Route, options?: { clusterId?: string }): void
  /** Re-read server state, e.g. after the setup screen calls startMatch. */
  refresh(): Promise<unknown>
}
