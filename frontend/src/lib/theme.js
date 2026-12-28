const THEME_KEY = 'papermind.theme'
const systemDark = window.matchMedia('(prefers-color-scheme: dark)')

export function readTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    return ['light', 'dark', 'system'].includes(saved) ? saved : 'light'
  } catch {
    return 'light'
  }
}

export function applyTheme(theme = readTheme()) {
  const dark = theme === 'dark' || (theme === 'system' && systemDark.matches)
  // Light is the default palette, so it needs no attribute
  if (dark) document.documentElement.dataset.theme = 'dark'
  else delete document.documentElement.dataset.theme
}

export function saveTheme(theme) {
  try { localStorage.setItem(THEME_KEY, theme) } catch { /* storage may be unavailable */ }
  applyTheme(theme)
}

systemDark.addEventListener('change', () => applyTheme())
