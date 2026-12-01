import type { MarketNews, Season } from '@tc/contracts'
import { Icon } from '@tc/ui'
import './styles.css'

export type SeasonEvent = { news: MarketNews; fromWeek: number; toWeek: number }
export function quarterRanges(weeks: number) {
  return Array.from({ length: 4 }, (_, i) => ({ start: Math.floor(i * weeks / 4) + 1, end: Math.floor((i + 1) * weeks / 4) }))
}

export default function SeasonCalendarView({ week, weeksTotal, startWeekOfYear, seasons, events }: {
  week: number; weeksTotal: 12 | 26 | 52; startWeekOfYear: number; seasons: Season[]; events: SeasonEvent[]
}) {
  const quarters = quarterRanges(weeksTotal), currentQuarter = quarters.findIndex(q => week >= q.start && week <= q.end)
  const calendarItems = [
    ...seasons.flatMap(season => {
      const spans: SeasonEvent[] = []
      for (let w = 1; w <= weeksTotal; w++) {
        const calendarWeek = (startWeekOfYear + w - 2) % 52 + 1
        const active = season.fromWeek <= season.toWeek ? calendarWeek >= season.fromWeek && calendarWeek <= season.toWeek : calendarWeek >= season.fromWeek || calendarWeek <= season.toWeek
        if (!active) continue
        const previous = spans.at(-1)
        if (previous?.toWeek === w - 1) previous.toWeek = w
        else spans.push({ fromWeek: w, toWeek: w, news: { kind: 'SEASON', id: season.id, name: season.name, text: 'Mùa vụ theo kịch bản.', regionIds: season.scope.regionIds ?? [], categoryIds: season.scope.categoryIds ?? [], weeksLeft: 0 } })
      }
      return spans
    }), ...events,
  ].sort((a, b) => a.fromWeek - b.fromWeek || a.toWeek - b.toWeek)
  const upcoming = calendarItems.filter(item => item.toWeek >= week && item.fromWeek <= weeksTotal).slice(0, 3)
  return <>
    <section className="s52-weekbar" aria-label="Tiến độ trận"><h2 className="tc-sr-only">Lộ trình mùa giải · Tuần {week}/{weeksTotal}</h2>
      <ol className="s52-qline" aria-label={`Tiến độ 4 quý, hiện ở tuần ${week} trên ${weeksTotal}`}>{quarters.map((q, i) => {
        const length = q.end - q.start + 1, elapsed = Math.max(0, Math.min(length, week - q.start + 1))
        return <li className="s52-qline__seg" key={q.start} aria-current={i === currentQuarter ? 'step' : undefined}><span><span>Q{i + 1}</span><span className="s52-qline__wk">{elapsed}/{length}</span></span><span className="s52-qline__track"><span className="s52-qline__fill" style={{ width: `${elapsed / length * 100}%` }} /></span></li>
      })}</ol>
      {weeksTotal === 52 && <ol className="s52-phases" aria-label="Giai đoạn của trận">{[['Khởi đầu', 1, 10], ['Mở rộng', 11, 25], ['Tối ưu', 26, 45], ['Về đích', 46, 52]].map(([label, start, end]) => <li key={label} className="tc-chip" aria-current={week >= Number(start) && week <= Number(end) ? 'step' : undefined}>{label} · T{start}–{end}</li>)}</ol>}
    </section>
    <div className="s52-quarters">{quarters.map((q, i) => <article className={`s52-q ${i === currentQuarter ? 's52-q--now' : ''}`} key={q.start} aria-label={`Quý ${i + 1}`}>
      <header className="s52-q__head"><h3 className="s52-q__title">Quý {i + 1} {i === currentQuarter && <span className="tc-badge tc-badge--primary">Hiện tại</span>}</h3><span className="s52-q__range">Tuần {q.start}–{q.end}</span></header>
      <ol className="s52-weeks" aria-label={`Quý ${i + 1}, tuần ${q.start} đến ${q.end}`}>{Array.from({ length: q.end - q.start + 1 }, (_, n) => {
        const w = q.start + n, active = calendarItems.filter(event => w >= event.fromWeek && w <= event.toWeek)
        return <li key={w} aria-current={w === week ? 'step' : undefined} aria-label={`Tuần ${w}, ${w === week ? 'hiện tại' : w < week ? 'đã qua' : 'sắp tới'}${active.length ? `, ${active.map(e => e.news.name).join(', ')}` : ''}`} className={`s52-wk ${w < week ? 's52-wk--done' : ''} ${w === week ? 's52-wk--now' : ''} ${active.length ? 's52-wk--ev' : ''} ${w === weeksTotal ? 's52-wk--end' : ''}`}><span aria-hidden="true">{w}</span></li>
      })}</ol>
      <ul className="s52-events">{calendarItems.filter(e => e.fromWeek <= q.end && e.toWeek >= q.start).map(e => <li key={`${e.news.kind}-${e.news.id}-${e.fromWeek}`}><span className="tc-badge tc-badge--warn">T{e.fromWeek}{e.toWeek !== e.fromWeek ? `–${e.toWeek}` : ''}</span><span><b>{e.news.name}</b> · {e.news.text}</span></li>)}{!calendarItems.some(e => e.fromWeek <= q.end && e.toWeek >= q.start) && <li className="s52-events__empty">Chưa có mùa hoặc sự kiện</li>}</ul>
    </article>)}</div>
    <ul className="s52-wk-legend" aria-label="Chú giải">{[['done', 'Đã qua'], ['now', 'Tuần này'], ['', 'Sắp tới'], ['ev', 'Có sự kiện (thanh vàng)'], ['end', 'Tuần cuối']].map(([state, label]) => <li key={label}><span className={`s52-wk ${state ? `s52-wk--${state}` : ''}`} aria-hidden="true">{state === 'end' ? weeksTotal : state === 'now' ? week : '1'}</span>{label}</li>)}</ul>
    <section className="tc-card"><header className="tc-card__head"><h2 className="tc-card__title">Sắp tới</h2><span className="tc-card__sub">Tối đa 3 mục</span></header><div className="tc-card__body">{upcoming.length ? <ul className="s52-next">{upcoming.map(e => <li key={`${e.news.kind}-${e.news.id}-${e.fromWeek}`}><span className={`tc-badge tc-badge--${e.fromWeek <= week ? 'warn' : 'info'}`}><Icon name={e.fromWeek <= week ? 'alert' : 'clock'} size="sm" />{e.fromWeek <= week ? 'Đang diễn ra' : 'Báo trước'}</span><span><b>{e.news.name}</b><br /><span className="tc-muted">Tuần {e.fromWeek}–{e.toWeek} · {e.news.text}</span></span><span className="tc-badge">{e.fromWeek <= week ? `Còn ${e.toWeek - week + 1} tuần` : `Sau ${e.fromWeek - week} tuần`}</span></li>)}</ul> : <p className="tc-muted">Chưa có sự kiện được công bố.</p>}</div></section>
  </>
}
