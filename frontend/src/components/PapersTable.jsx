import { Fragment, useMemo, useState } from 'react'
import {
  arxivUrl, authorsText, citationsOf, dateText, downloadText, fileSlug,
  filterAndSortPapers, paperKey, papersToBibtex, papersToCsv, topicLabel,
} from '../lib/papers'

const PAGE_SIZE = 10

// 1 … 4 5 6 … 25 instead of one button per page
function pageWindow(current, count) {
  const pages = new Set([1, count, current - 1, current, current + 1])
  const sorted = [...pages].filter((p) => p >= 1 && p <= count).sort((a, b) => a - b)
  const out = []
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push('…')
    out.push(p)
  })
  return out
}

/** Pass onToggleSave to show bookmark buttons; leave it out for a read-only table. */
export default function PapersTable({
  title = 'Recent research papers', papers, topicMap = {}, labelFor, fileName, savedKeys, onToggleSave,
  emptyText = 'No papers loaded yet. Run an analysis to populate the table.',
}) {
  const [text, setText] = useState('')
  const [topic, setTopic] = useState('all')
  const [sort, setSort] = useState('relevance')
  const [page, setPage] = useState(1)
  const [openKey, setOpenKey] = useState(null)

  const label = labelFor ?? ((paper) => topicLabel(topicMap, paper.topic_id))
  const topicIds = useMemo(() => [...new Set(papers.map((p) => p.topic_id))].filter((id) => id != null).sort((a, b) => a - b), [papers])
  const visible = useMemo(() => filterAndSortPapers(papers, { text, topic, sort }), [papers, text, topic, sort])

  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount)
  const current = visible.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
  const columns = onToggleSave ? 6 : 5
  const change = (setter) => (event) => { setter(event.target.value); setPage(1) }
  const slug = fileSlug(fileName)

  return (
    <div className="glass-card table-card">
      <div className="table-header">
        <h2 className="table-title">{title}</h2>
        <div className="table-actions">
          <button type="button" className="table-action-button" disabled={!visible.length} onClick={() => downloadText(`papermind-${slug}.csv`, papersToCsv(visible, label), 'text/csv')}>
            Export CSV
          </button>
          <button type="button" className="table-action-button" disabled={!visible.length} onClick={() => downloadText(`papermind-${slug}.bib`, papersToBibtex(visible))}>
            Export BibTeX
          </button>
        </div>
      </div>

      {papers.length > 0 && (
        <div className="paper-filters">
          <input type="search" aria-label="Filter papers" placeholder="Filter by title, author or abstract" value={text} onChange={change(setText)} />
          {topicIds.length > 1 && (
            <select aria-label="Topic" value={topic} onChange={change(setTopic)}>
              <option value="all">All topics</option>
              {topicIds.map((id) => <option key={id} value={String(id)}>{topicLabel(topicMap, id)}</option>)}
            </select>
          )}
          <select aria-label="Sort papers" value={sort} onChange={change(setSort)}>
            <option value="relevance">{labelFor ? 'Recently saved' : 'Most relevant'}</option>
            <option value="newest">Newest</option>
            <option value="citations">Most cited</option>
          </select>
        </div>
      )}

      <div className="table-content">
        <table className="table papers-table">
          <thead>
            <tr>
              {onToggleSave && <th><span className="visually-hidden">Save</span></th>}
              <th>Paper title</th>
              <th>Authors</th>
              <th>Date</th>
              <th>Topic</th>
              <th>Citations</th>
            </tr>
          </thead>
          <tbody>
            {current.map((paper) => {
              const key = paperKey(paper)
              const open = openKey === key
              const isSaved = savedKeys?.has(key)
              const authors = Array.isArray(paper.authors) ? paper.authors : []
              return (
                <Fragment key={key}>
                  <tr className="table-row">
                    {onToggleSave && (
                      <td>
                        <button type="button" className={`save-button${isSaved ? ' is-saved' : ''}`} aria-pressed={Boolean(isSaved)} aria-label={`${isSaved ? 'Remove from' : 'Save to'} library: ${paper.title}`} onClick={() => onToggleSave(paper, label(paper))}>
                          <span className="material-symbols-outlined" aria-hidden="true">bookmark</span>
                        </button>
                      </td>
                    )}
                    <td>
                      <button type="button" className="paper-title-button" aria-expanded={open} onClick={() => setOpenKey(open ? null : key)}>
                        {paper.title || paper.id || 'Untitled paper'}
                      </button>
                    </td>
                    <td>{authors.length > 3 ? `${authors.slice(0, 3).join(', ')} +${authors.length - 3}` : authorsText(paper.authors)}</td>
                    <td className="nowrap">{dateText(paper.published_date)}</td>
                    <td><span className="topic-pill">{label(paper)}</span></td>
                    <td>{citationsOf(paper) ?? '—'}</td>
                  </tr>
                  {open && (
                    <tr className="paper-detail">
                      <td colSpan={columns}>
                        <p>{paper.abstract || 'No abstract available.'}</p>
                        {authors.length > 3 && <p className="metric-label">{authorsText(authors)}</p>}
                        {arxivUrl(paper) && <a href={arxivUrl(paper)} target="_blank" rel="noreferrer">Read on arXiv</a>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {!current.length && (
              <tr><td colSpan={columns} className="table-empty">{papers.length ? 'No papers match these filters.' : emptyText}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="paper-footer">
        <span>
          {visible.length
            ? `Showing ${(safePage - 1) * PAGE_SIZE + 1}–${(safePage - 1) * PAGE_SIZE + current.length} of ${visible.length.toLocaleString()} papers`
            : '0 papers'}
        </span>
        {pageCount > 1 && (
          <div className="table-actions">
            <button type="button" className="table-action-button" onClick={() => setPage(safePage - 1)} disabled={safePage === 1}>Prev</button>
            {pageWindow(safePage, pageCount).map((p, i) => (p === '…'
              ? <span key={`gap-${i}`} className="page-gap">…</span>
              : <button key={p} type="button" className="table-action-button" aria-current={safePage === p ? 'page' : undefined} onClick={() => setPage(p)}>{p}</button>
            ))}
            <button type="button" className="table-action-button" onClick={() => setPage(safePage + 1)} disabled={safePage === pageCount}>Next</button>
          </div>
        )}
      </div>
    </div>
  )
}
