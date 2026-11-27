import type { Content, MatchConfig, MatchState } from '@tc/contracts'
import { eventSchedule, newsFor } from '../events/index.ts'

export function newsBelief(state: MatchState, company: MatchState['companies'][number], content: Content,
  params: { newsTrust: number; warningCoverDays: number }, config?: MatchConfig) {
  let demandMultiplier = 1, extraCoverDays = 0
  if (config?.events !== 'on') return { demandMultiplier, extraCoverDays }
  // Only public directions adjust the history fit, never hidden effect magnitudes.
  for (const item of newsFor(config, content, eventSchedule(config, content), state.round)) {
    if (!item.regionIds.includes(company.regionId!) || !item.categoryIds.includes(company.categoryId!)) continue
    if (item.kind === 'WARNING') extraCoverDays = params.warningCoverDays
    else if (item.demandDirection === 'UP') demandMultiplier *= 1 + params.newsTrust
    else if (item.demandDirection === 'DOWN') demandMultiplier *= 1 - params.newsTrust
  }
  return { demandMultiplier, extraCoverDays }
}
