import { useState } from 'react'
import ChangePassword from './ChangePassword'
import { readTheme, saveTheme } from '../lib/theme'

const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Match device']]

export default function SettingsPage({ usage, library, demo }) {
  const [theme, setTheme] = useState(readTheme)
  const [confirming, setConfirming] = useState(false)
  const hasData = library.saved.length > 0 || library.history.length > 0

  return (
    <div className="page-section">
      <div className="section-heading"><h2>Settings</h2></div>
      <div className="settings-list">
        <fieldset className="glass-card theme-options">
          <legend className="visually-hidden">Theme</legend>
          <h2 className="chart-title" aria-hidden="true">Theme</h2>
          {THEMES.map(([value, label]) => (
            <label key={value}>
              <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => { setTheme(value); saveTheme(value) }} />
              {label}
            </label>
          ))}
        </fieldset>
        {!demo && (
          <>
            <div className="glass-card">
              <h2 className="chart-title">Daily analyses</h2>
              <p>{usage
                ? `${usage.used} of ${usage.limit} used. Resets at ${new Date(usage.resets_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                : 'Usage is unavailable because the server could not be reached.'}</p>
              <p className="metric-label">Repeating a recent search or reopening one from your library is free.</p>
            </div>
            <ChangePassword />
            <div className="glass-card">
              <h2 className="chart-title">Data in this browser</h2>
              <p>{library.saved.length} saved papers and {library.history.length} recent analyses.</p>
              {confirming ? (
                <div className="table-actions">
                  <button type="button" className="table-action-button" onClick={() => { library.clearAll(); setConfirming(false) }}>Delete all of it</button>
                  <button type="button" className="table-action-button" onClick={() => setConfirming(false)}>Keep it</button>
                </div>
              ) : (
                <button type="button" className="table-action-button" disabled={!hasData} onClick={() => setConfirming(true)}>Clear library</button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
