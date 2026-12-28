import { useEffect, useMemo, useRef, useState } from 'react'
import Sidebar from '../components/Sidebar'
import SearchBar from '../components/SearchBar'
import StatsCards from '../components/StatsCards'
import VelocityChart from '../components/VelocityChart'
import MomentumChart, { MomentumCombinations } from '../components/MomentumChart'
import ForecastChart from '../components/ForecastChart'
import TopicTable from '../components/TopicTable'
import PapersTable from '../components/PapersTable'
import LibraryPage, { RecentAnalyses } from '../components/LibraryPage'
import SettingsPage from '../components/SettingsPage'
import SupportPage from '../components/SupportPage'
import { fetchResearchGaps, fetchUsage, runPipeline } from '../services/api'
import { paperKey } from '../lib/papers'
import { useLibrary } from '../lib/useLibrary'
import ResearchGaps from '../components/ResearchGaps'
import AnalysisLoader from '../components/AnalysisLoader'
import { Link, useNavigate } from 'react-router-dom'

const SIDEBAR_KEY = 'papermind.sidebarCollapsed'

function readCollapsed() {
  try {
    const saved = localStorage.getItem(SIDEBAR_KEY)
    return window.innerWidth < 768 || saved === '1'
  } catch {
    return false
  }
}

export default function Dashboard({ demo = false, sampleResult = null, sampleQuery = '', user = null, onSignOut }) {
  const navigate = useNavigate()
  const [query, setQuery] = useState(() => {
    if (demo) return sampleQuery
    try {
      const pending = sessionStorage.getItem('papermind.pendingQuery')
      return pending || 'federated learning'
    } catch {
      return 'federated learning'
    }
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(() => (demo ? sampleResult : null))
  const [activePage, setActivePage] = useState('Dashboard')
  const [resultQuery, setResultQuery] = useState(demo ? sampleQuery : '')
  const [notice, setNotice] = useState('')
  const [usage, setUsage] = useState(null)
  const [gapRequest, setGapRequest] = useState({}) // { query, loading, error }
  const library = useLibrary(demo ? 'demo' : user?.id ?? 'local')
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [accountOpen, setAccountOpen] = useState(false)
  const [searchHelper] = useState(() => [
    'Follow a field from its foundational papers to its newest ideas.',
    'Start with a topic you are curious about; the trends will come into focus.',
    'Explore what researchers are publishing, and where the field may be headed.',
  ][Math.floor(Math.random() * 3)])
  const inputRef = useRef(null)

  useEffect(() => {
    if (demo) return
    try { sessionStorage.removeItem('papermind.pendingQuery') } catch { /* storage may be unavailable */ }
  }, [demo])

  useEffect(() => {
    if (!demo) fetchUsage().then(setUsage)
  }, [demo])

  useEffect(() => {
    const handleShortcut = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  const toggleSidebar = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0')
      } catch {
        /* storage unavailable: ignore */
      }
      return next
    })
  }

  const handleSearch = async () => {
    if (demo) return
    if (!query.trim()) {
      setError('Enter a research query before analyzing.')
      return
    }
    setError('')
    setLoading(true)
    setResult(null)
    try {
      const searched = query.trim()
      const data = await runPipeline(searched)
      setResult(data)
      setResultQuery(searched)
      library.addHistory(searched, data)
    } catch (fetchError) {
      setError(fetchError?.message || 'Unable to reach the analysis API.')
    } finally {
      setLoading(false)
      fetchUsage().then(setUsage)
    }
  }

  const handleNewAnalysis = () => {
    if (demo) {
      navigate('/signup')
      return
    }
    setActivePage('Dashboard')
    setResult(null)
    setError('')
    setQuery('')
    inputRef.current?.focus()
  }

  const papers = result?.papers ?? []
  const topicMap = result?.topic_map ?? {}

  const velocityItems = useMemo(
    () => (Array.isArray(result?.velocity) ? result.velocity.filter(Boolean) : []),
    [result]
  )
  const citationItems = useMemo(
    () => (Array.isArray(result?.citation_velocity) ? result.citation_velocity.filter(Boolean) : []),
    [result]
  )
  const backendMomentum = useMemo(
    () => (Array.isArray(result?.momentum) ? result.momentum.filter(Boolean) : []),
    [result]
  )

  // Same 50/50 blend as the backend, used only if the backend sent no momentum
  const fallbackMomentum = useMemo(() => {
    const ids = new Set(
      [...velocityItems, ...citationItems].map((i) => i.topic_id).filter((id) => id != null)
    )
    return [...ids].map((id) => {
      const pub = Number(velocityItems.find((v) => v.topic_id === id)?.velocity ?? 0)
      const cit = Number(citationItems.find((c) => c.topic_id === id)?.citation_velocity ?? 0)
      const m = 0.5 * pub + 0.5 * cit
      return {
        topic_id: id,
        publication_velocity: pub,
        citation_velocity: cit,
        momentum: m,
        momentum_trend: m > 0.1 ? '↑' : m < -0.1 ? '↓' : '→',
      }
    })
  }, [velocityItems, citationItems])

  const dashboardMomentum = backendMomentum.length ? backendMomentum : fallbackMomentum

  const derivedResult = useMemo(
    () => ({ ...result, momentum: dashboardMomentum }),
    [result, dashboardMomentum]
  )

  const maxPredicted = useMemo(
    () => Math.max(0.0001, ...(result?.forecast ?? []).map((f) => Number(f.predicted_score ?? 0))),
    [result]
  )

  const savedKeys = useMemo(() => new Set(library.saved.map(paperKey)), [library.saved])
  const toggleSave = (paper, topic) => {
    const ok = library.toggleSaved(paper, topic, resultQuery)
    setNotice(ok ? '' : 'This browser is out of storage space, so the paper was not saved. Remove some recent analyses in your library.')
  }
  const generateGaps = async () => {
    const source = result
    const sourceQuery = resultQuery
    setGapRequest({ query: sourceQuery, loading: true })
    try {
      const next = { ...source, research_gaps: await fetchResearchGaps(sourceQuery, source) }
      // The user may have opened another analysis while waiting
      setResult((current) => (current === source ? next : current))
      library.updateHistory(sourceQuery, next)
      setGapRequest({})
    } catch (gapError) {
      setGapRequest({ query: sourceQuery, error: gapError.message })
    }
  }
  const currentGapRequest = gapRequest.query === resultQuery ? gapRequest : {}

  const openHistory = (entry) => {
    setResult(entry.result)
    setResultQuery(entry.query)
    setQuery(entry.query)
    setError('')
    setActivePage('Dashboard')
  }

  const papersTable = (
    <PapersTable
      key={resultQuery}
      papers={papers}
      topicMap={topicMap}
      fileName={resultQuery}
      savedKeys={savedKeys}
      onToggleSave={demo ? undefined : toggleSave}
    />
  )

  return (
    <div className={`app-shell${collapsed ? ' sidebar-collapsed' : ' sidebar-expanded'}${result ? ' has-results' : ''}${demo ? ' demo-shell' : ''}`}>
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        onNewAnalysis={handleNewAnalysis}
        collapsed={collapsed}
        user={user}
        demo={demo}
      />
      <main className="main">
        <div className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-circle"
              aria-label={collapsed ? 'Open sidebar' : 'Close sidebar'}
              aria-expanded={!collapsed}
              onClick={toggleSidebar}
            >
              <span className="material-symbols-outlined" aria-hidden="true">{collapsed ? 'menu' : 'menu_open'}</span>
            </button>
            <div>
              <h1 className="topbar-title">PaperMind</h1>
              <p className="search-hint">Research trend discovery for academic innovation.</p>
            </div>
          </div>
          <div className="topbar-actions">
            {demo ? <Link className="site-button secondary-button" to="/login">Sign in</Link> : (
              <div className="account-menu-wrap">
                <button type="button" className="icon-circle" aria-label="Account menu" aria-haspopup="menu" aria-expanded={accountOpen} onClick={() => setAccountOpen((open) => !open)}>
                  <span className="material-symbols-outlined" aria-hidden="true">account_circle</span>
                </button>
                {accountOpen && (
                  <div className="account-menu" role="menu">
                    <span className="account-email">{user?.email}</span>
                    <button type="button" role="menuitem" onClick={async () => { await onSignOut?.(); navigate('/', { replace: true }) }}>Sign out</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {demo && <div className="demo-banner" role="note">Example data for {sampleQuery}. <Link to="/signup">Create an account to analyze your own topic.</Link></div>}

        {demo ? (
          <div className="demo-query-bar"><span>Example query</span><strong>{sampleQuery}</strong><Link to="/signup">Analyze your own topic</Link></div>
        ) : !result && !loading && activePage === 'Dashboard' ? (
          <section className="search-hub" aria-labelledby="search-hub-title">
            <h2 id="search-hub-title">What field are we exploring today?</h2>
            <SearchBar query={query} setQuery={setQuery} onSearch={handleSearch} loading={loading} inputRef={inputRef} />
            <p className="search-hint">{searchHelper}</p>
            {usage && <p className="search-hint">{usage.remaining} of {usage.limit} analyses left today</p>}
            {library.history.length > 0 && (
              <div className="hub-history">
                <h3>Pick up where you left off</h3>
                <RecentAnalyses history={library.history} onOpen={openHistory} />
              </div>
            )}
          </section>
        ) : ['Library', 'Settings', 'Support'].includes(activePage) ? null : (
          <SearchBar query={query} setQuery={setQuery} onSearch={handleSearch} loading={loading} inputRef={inputRef} compact />
        )}

        {error && <div className="error-card" role="alert">{error}</div>}
        {notice && <div className="error-card" role="alert">{notice}</div>}

        {loading && (
          <div className="glass-card empty-state analysis-loading" role="status" aria-live="polite">
            <AnalysisLoader />
            <div className="analysis-loading-copy">
              <strong>Mapping the research landscape</strong>
              <p>Collecting papers, calculating topic momentum, and preparing your forecast. This usually takes under a minute, or a few minutes when arXiv is busy.</p>
            </div>
          </div>
        )}

        {activePage === 'Dashboard' && result && (
          <>
            <StatsCards result={derivedResult} />

            <section className="charts-grid section-grid">
              <VelocityChart velocity={result?.velocity ?? []} topicMap={topicMap} />
              <MomentumChart momentum={dashboardMomentum} topicMap={topicMap} />
            </section>

            <section className="charts-grid section-grid">
              <ForecastChart forecast={result?.forecast ?? []} topicMap={topicMap} />
              <MomentumCombinations momentum={dashboardMomentum} topicMap={topicMap} />
            </section>

            <TopicTable
              topicMap={topicMap}
              velocity={result?.velocity ?? []}
              momentum={dashboardMomentum}
              forecast={result?.forecast ?? []}
              onViewAll={() => setActivePage('Trends')}
            />

            {papersTable}
          </>
        )}

        {activePage === 'Trends' && (
          <div className="page-section">
            <div className="section-heading">
              <h2>Trends</h2>
              <p>Publication velocity and forecast patterns for the current query.</p>
            </div>
            <section className="charts-grid section-grid">
              <VelocityChart velocity={result?.velocity ?? []} topicMap={topicMap} />
              <ForecastChart forecast={result?.forecast ?? []} topicMap={topicMap} />
            </section>
            <TopicTable
              topicMap={topicMap}
              velocity={result?.velocity ?? []}
              momentum={dashboardMomentum}
              forecast={result?.forecast ?? []}
              onViewAll={() => setActivePage('Trends')}
            />
          </div>
        )}

        {activePage === 'Momentum' && (
          <div className="page-section">
            <div className="section-heading">
              <h2>Momentum</h2>
              <p>See which topics are gaining momentum and which topic pairings have the strongest combined score.</p>
            </div>
            <section className="charts-grid section-grid">
              <MomentumChart momentum={dashboardMomentum} topicMap={topicMap} />
              <MomentumCombinations momentum={dashboardMomentum} topicMap={topicMap} />
            </section>
          </div>
        )}

        {activePage === 'Forecast' && (
          <div className="page-section">
            <div className="section-heading">
              <h2>Forecast</h2>
              <p>Projected topic strength over the coming six months.</p>
            </div>
            <section className="charts-grid section-grid">
              <ForecastChart forecast={result?.forecast ?? []} topicMap={topicMap} />
              <div className="glass-card rim-light combined-momentum-card">
                <div className="chart-header">
                  <h2 className="chart-title">Predicted topic scores</h2>
                  <span className="material-symbols-outlined" aria-hidden="true">insights</span>
                </div>
                <div className="chart-body">
                  <p className="metric-label">
                    A straight-line projection from recent topic scores. Treat it as a rough guide.
                  </p>
                  {result?.forecast?.length ? (
                    result.forecast.map((item) => (
                      <div key={item.topic_id} className="progress-item">
                        <div className="progress-title">
                          <span>{topicMap?.[item.topic_id]?.slice(0, 2).join(', ') || `Topic ${item.topic_id}`}</span>
                          <span className="font-data-mono">{Number(item.predicted_score ?? 0).toFixed(2)}</span>
                        </div>
                        <div className="progress-bar">
                          <div
                            className="progress-fill"
                            style={{ width: `${Math.round((Number(item.predicted_score ?? 0) / maxPredicted) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="metric-label">Run an analysis to see forecasts.</p>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {activePage === 'Papers' && (
          <div className="page-section">
            <div className="section-heading">
              <h2>Papers</h2>
              <p>Recent arXiv papers matching your query.</p>
            </div>
            {papersTable}
          </div>
        )}

        {activePage === 'Gaps' && (
          <div className="page-section">
            <div className="section-heading">
              <h2>Research gaps</h2>
              <p>Research ideas based on the main topics in your query.</p>
            </div>
            <ResearchGaps
              gaps={result?.research_gaps ?? []}
              onGenerate={result?.top_accelerating?.length ? generateGaps : undefined}
              loading={currentGapRequest.loading}
              busy={gapRequest.loading}
              error={currentGapRequest.error}
            />
          </div>
        )}

        {activePage === 'Library' && (
          <LibraryPage library={library} savedKeys={savedKeys} onToggleSave={toggleSave} onOpenHistory={openHistory} loading={loading} />
        )}

        {activePage === 'Settings' && <SettingsPage usage={usage} library={library} demo={demo} />}

        {activePage === 'Support' && <SupportPage />}
      </main>
    </div>
  )
}
