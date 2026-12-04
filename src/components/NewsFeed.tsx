import { useGameStore } from '../store/gameStore'
import { fmtDate, fmtPct } from '../utils/format'

export function NewsFeed() {
  const news = useGameStore((s) => s.news)
  return (
    <div className="panel news-panel">
      <h3>Новости</h3>
      {news.length === 0 ? (
        <div className="empty">Пока тихо… Следите за лентой: новости двигают рынок.</div>
      ) : (
        <ul className="news-list">
          {news.map((n) => (
            <li key={n.id} className={n.sentiment > 0 ? 'news-up' : 'news-down'}>
              <div className="news-meta">
                <span className="muted small">{fmtDate(n.time)}</span>
                <span className={`small ${n.sentiment > 0 ? 'up' : 'down'}`}>{fmtPct(n.sentiment * n.impact)}</span>
              </div>
              <div>{n.title}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
