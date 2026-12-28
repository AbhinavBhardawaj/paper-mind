import PapersTable from './PapersTable'

const savedTopic = (paper) => paper.topic || 'Ungrouped'

export function RecentAnalyses({ history, onOpen, onRemove, disabled }) {
  return (
    <ul className="history-list">
      {history.map((entry) => (
        <li key={entry.query}>
          <button type="button" className="history-open" disabled={disabled} onClick={() => onOpen(entry)}>
            <strong>{entry.query}</strong>
            <span>{entry.result?.papers?.length ?? 0} papers · {new Date(entry.saved_at).toLocaleDateString()}</span>
          </button>
          {onRemove && (
            <button type="button" className="save-button" aria-label={`Remove ${entry.query} from recent analyses`} onClick={() => onRemove(entry.query)}>
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

export default function LibraryPage({ library, savedKeys, onToggleSave, onOpenHistory, loading }) {
  return (
    <div className="page-section">
      <div className="section-heading">
        <h2>Library</h2>
        <p>Your saved papers and last five analyses. They are stored in this browser only.</p>
      </div>
      <div className="glass-card library-history">
        <h2 className="chart-title">Recent analyses</h2>
        {library.history.length
          ? <RecentAnalyses history={library.history} onOpen={onOpenHistory} onRemove={library.removeHistory} disabled={loading} />
          : <p className="metric-label">Analyses you run appear here, and reopening one does not use your daily limit.</p>}
      </div>
      <PapersTable
        title="Saved papers"
        papers={library.saved}
        labelFor={savedTopic}
        fileName="library"
        savedKeys={savedKeys}
        onToggleSave={onToggleSave}
        emptyText="No saved papers yet. Use the bookmark next to any paper to keep it here."
      />
    </div>
  )
}
