import { Badge, Icon } from '@tc/ui'
import type { MarketNews } from '@tc/contracts'
import type { PublicContent } from '../types.ts'
import './news.css'

const rank = { WARNING: 0, EVENT: 1, SEASON: 2 } as const
export function sortNews(news: readonly MarketNews[]): MarketNews[] {
  return [...news].sort((a, b) => rank[a.kind] - rank[b.kind])
}

export function NewsPanel({ news, content, title, id }: { news?: readonly MarketNews[]; content: PublicContent; title: string; id: string }) {
  if (!news?.length) return null
  return <section id={id} tabIndex={-1} className="tc-news tc-stack tc-stack--sm" aria-labelledby={`${id}-title`}>
    <h2 className="tc-card__title" id={`${id}-title`}>{title}</h2>
    <p className="tc-sr-only" role="status" aria-live="polite" aria-atomic="true">Tin thị trường mới: {news.length} tin. {sortNews(news).slice(0, 2).map(item => item.name).join('; ')}</p>
    <ul className="tc-stack tc-stack--sm">{sortNews(news).map((item, index) => <li className="tc-card tc-news__item" key={`${item.kind}:${item.id}:${index}`}>
      <div className="tc-card__body tc-stack tc-stack--sm">
        <div className="tc-row tc-row--wrap"><Badge tone={item.kind === 'WARNING' ? 'warn' : item.kind === 'EVENT' ? 'info' : undefined}>{item.kind === 'WARNING' ? 'Cảnh báo' : item.kind === 'EVENT' ? 'Sự kiện' : 'Mùa vụ'}</Badge>{item.kind === 'WARNING' && <span className="tc-news__warning">Có thể xảy ra tuần tới</span>}</div>
        <h3 className="tc-card__title">{item.name}</h3><p>{item.text}</p>
        {(item.regionIds.length > 0 || item.categoryIds.length > 0 || item.weeksLeft > 0) && <p className="tc-card__sub">{[...item.regionIds.map(id => content.regions.find(region => region.id === id)?.name ?? id), ...item.categoryIds.map(id => content.categories.find(category => category.id === id)?.name ?? id), ...(item.weeksLeft > 0 ? [`còn ${item.weeksLeft} tuần`] : [])].join(' · ')}</p>}
      </div>
    </li>)}</ul>
  </section>
}

export function MarketEventAlert({ message, priority, targetId, hasNews }: { message: string; priority: number; targetId: string; hasNews: boolean }) {
  const content = <><span className="tc-alert__prio"><Icon name="bell" size="sm" />Sự kiện thị trường</span><span className="tc-alert__title">{message}</span>{hasNews && <span className="tc-alert__cta">Xem tin thị trường<Icon name="arrow" size="sm" /></span>}</>
  return hasNews ? <a className={`tc-alert tc-alert--p${priority}`} href={`#${targetId}`} onClick={event => {
    event.preventDefault()
    const target = document.getElementById(targetId)
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  }}>{content}</a> : <div className={`tc-alert tc-alert--p${priority}`}>{content}</div>
}
