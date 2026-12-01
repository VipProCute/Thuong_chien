import type { OwnerMatchState } from '@tc/contracts'
import { EmptyState } from '@tc/ui'
import Season52 from '../screens/season-52/index.tsx'
import type { PublicContent } from '../screens/types.ts'
import { matchWeeks } from './duration.ts'
import './season-calendar.css'

const noop = () => {}

export default function SeasonCalendar({ state, content }: { state: OwnerMatchState; content: PublicContent }) {
  const weeks = matchWeeks(state), week = Math.max(1, state.round)
  if (state.startWeekOfYear === undefined) return <EmptyState title="Chưa có lịch mùa vụ" text="Trận lưu cũ chưa có tuần bắt đầu trong năm." />
  // Public news has no start/end dates; never invent event windows.
  return <div className="tc-duration-calendar">
    {/* The merged screen owns its calendar; summary and sector controls stay outside this calendar-only embed. */}
    <Season52 week={week} weeksTotal={weeks} startWeekOfYear={state.startWeekOfYear} seasons={content.seasons ?? []}
      events={[]}
      summary={{ state: 'unfinished', result: null, playerCompanyId: state.company.id, names: {}, quarterlyProfit: [], moments: [] }}
      sector={{ state: 'ready', view: null, names: {}, selectedCategoryId: null, dialogOpen: false, impacts: [] }}
      onRetrySummary={noop} onViewCalendar={noop} onViewReport={noop} onNewMatch={noop}
      onSelectSector={noop} onOpenSwitch={noop} onCloseSwitch={noop} onRetrySwitch={noop} onConfirmSwitch={noop}
      onUndoSwitch={noop} onViewSwitchDetails={noop} onStaySector={noop} onOpenDms={noop} onOpenErp={noop} />
  </div>
}
