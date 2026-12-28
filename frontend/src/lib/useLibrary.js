import { useState } from 'react'
import { paperKey } from './papers'

// Full results are around 250 KB each and browsers allow about 5 MB
const MAX_HISTORY = 5

function read(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key))
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/** Reading list and recent analyses, kept in this browser separately for each account. */
export function useLibrary(userId) {
  const savedKey = `papermind.saved.${userId}`
  const historyKey = `papermind.history.${userId}`
  const [saved, setSaved] = useState(() => read(savedKey))
  const [history, setHistory] = useState(() => read(historyKey))

  // Re-read storage before each change so another open tab's edits are not lost
  const toggleSaved = (paper, topic, query) => {
    const current = read(savedKey)
    const key = paperKey(paper)
    const next = current.some((p) => paperKey(p) === key)
      ? current.filter((p) => paperKey(p) !== key)
      : [{
          id: paper.id, title: paper.title, authors: paper.authors, abstract: paper.abstract,
          published_date: paper.published_date, citation_count: paper.citation_count,
          topic, query, saved_at: new Date().toISOString(),
        }, ...current]
    if (!write(savedKey, next)) return false
    setSaved(next)
    return true
  }

  const addHistory = (query, result) => {
    const entry = { query, saved_at: new Date().toISOString(), result }
    let next = [entry, ...read(historyKey).filter((h) => h.query.toLowerCase() !== query.toLowerCase())].slice(0, MAX_HISTORY)
    while (next.length && !write(historyKey, next)) next = next.slice(0, -1)
    if (next.length) setHistory(next)
  }

  /** Replaces a stored result; does nothing if that analysis is no longer in the list. */
  const updateHistory = (query, result) => {
    const next = read(historyKey).map((h) => (h.query === query ? { ...h, result } : h))
    if (write(historyKey, next)) setHistory(next)
  }

  const removeHistory = (query) => {
    const next = read(historyKey).filter((h) => h.query !== query)
    if (write(historyKey, next)) setHistory(next)
  }

  const clearAll = () => {
    try {
      localStorage.removeItem(savedKey)
      localStorage.removeItem(historyKey)
    } catch { /* storage may be unavailable */ }
    setSaved([])
    setHistory([])
  }

  return { saved, history, toggleSaved, addHistory, updateHistory, removeHistory, clearAll }
}
