import { dateText, topicLabel } from '../lib/papers'

export default function StatsCards({ result }) {
  const papers = result?.papers ?? []
  const topicMap = result?.topic_map ?? {}
  const dates = papers.map((p) => p.published_date).filter(Boolean).map(dateText).sort()
  const ungrouped = papers.filter((p) => p.topic_id === -1).length
  const top = (result?.momentum ?? []).reduce((best, item) => (!best || Number(item.momentum) > Number(best.momentum) ? item : best), null)
  const fastest = (result?.velocity ?? []).reduce((best, item) => (!best || Number(item.velocity) > Number(best.velocity) ? item : best), null)

  const cards = [
    { title: 'Papers analyzed', icon: 'library_books', value: papers.length.toLocaleString(), subtitle: dates.length ? `${dates[0]} to ${dates.at(-1)}` : '' },
    { title: 'Topics found', icon: 'hub', value: Object.keys(topicMap).length, subtitle: ungrouped ? `${ungrouped} papers not grouped` : 'Every paper grouped' },
    { title: 'Highest momentum', icon: 'bolt', value: top ? topicLabel(topicMap, top.topic_id) : '—', subtitle: top ? `Score ${Number(top.momentum).toFixed(2)}` : 'Not enough data' },
    fastest && Number(fastest.velocity) <= 0
      ? { title: 'Fastest growing', icon: 'trending_up', value: 'None', subtitle: 'No topic is growing right now' }
      : { title: 'Fastest growing', icon: 'trending_up', value: fastest ? topicLabel(topicMap, fastest.topic_id) : '—', subtitle: fastest ? `Velocity +${Number(fastest.velocity).toFixed(2)}` : 'Not enough data' },
  ]

  return (
    <section className="stats-grid section-grid">
      {cards.map((card) => (
        <div key={card.title} className="glass-card">
          <div className="kpi-title">
            <span>{card.title}</span>
            <span className="material-symbols-outlined" aria-hidden="true">{card.icon}</span>
          </div>
          <div className={`kpi-value${typeof card.value === 'string' && /[a-z]/i.test(card.value) ? ' is-text' : ''}`}>{card.value}</div>
          <div className="kpi-subtitle">{card.subtitle}</div>
        </div>
      ))}
    </section>
  )
}
