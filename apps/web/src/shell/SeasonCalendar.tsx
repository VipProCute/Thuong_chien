import { useId } from 'react'
import type { OwnerMatchState, WeeklyReport } from '@tc/contracts'
import { EmptyState } from '@tc/ui'
import SeasonCalendarView from '../screens/season-52/calendar.tsx'
import { NewsPanel } from '../screens/dms/news.tsx'
import type { PublicContent } from '../screens/types.ts'
import { matchWeeks } from './duration.ts'

export default function SeasonCalendar({ state, content, report }: { state: OwnerMatchState; content: PublicContent; report?: WeeklyReport | null }) {
  const id = useId(), weeks = matchWeeks(state), week = Math.max(1, report?.round ?? state.round)
  return <div className="season52">
    <h2 className="tc-card__title">Lịch mùa vụ · Tuần {week}/{weeks}</h2>
    {state.startWeekOfYear === undefined ? <EmptyState title="Chưa có lịch mùa vụ" text="Trận lưu cũ chưa có tuần bắt đầu trong năm." /> :
      <SeasonCalendarView week={week} weeksTotal={weeks} startWeekOfYear={state.startWeekOfYear} seasons={content.seasons ?? []} events={[]} />}
    {/* News has no date range; keep it visible without inventing calendar windows. */}
    <NewsPanel id={`${id}-calendar-news`} title="Tin thị trường đã công bố" news={report === undefined ? state.marketNews : report?.marketNews} content={content} />
  </div>
}
