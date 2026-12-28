import { topicLabel } from '../lib/papers'

export default function VelocityChart({ velocity, topicMap = {}, compact = false }) {
  const rows = (Array.isArray(velocity) ? velocity : [])
    .filter((item) => item?.topic_id != null && item?.velocity != null)
    .map((item) => ({ id: item.topic_id, value: Number(item.velocity) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8)
  const max = Math.max(0.01, ...rows.map((row) => Math.abs(row.value)))

  return (
    <div className={`glass-card chart-card${compact ? ' velocity-chart-compact' : ''}`}>
      <div className="chart-header">
        <div>
          <h2 className="chart-title">Publication velocity</h2>
          <p className="metric-label">Weekly change in topic strength. Right of the line is growing, left is shrinking.</p>
        </div>
      </div>
      <div className="chart-body">
        {rows.length ? (
          <ul className="velocity-rows">
            {rows.map((row) => (
              <li key={row.id}>
                <div className="progress-title">
                  <span>{topicLabel(topicMap, row.id)}</span>
                  <span className="momentum-trend">{row.value > 0 ? '+' : ''}{row.value.toFixed(2)}</span>
                </div>
                <div className="velocity-track" aria-hidden="true">
                  <div
                    className={row.value < 0 ? 'is-negative' : 'is-positive'}
                    style={{ width: `${(Math.abs(row.value) / max) * 50}%`, [row.value < 0 ? 'right' : 'left']: '50%' }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-state">Run an analysis to see which topics are growing.</div>
        )}
      </div>
    </div>
  )
}
