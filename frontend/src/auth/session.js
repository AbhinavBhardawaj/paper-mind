export const AUTH_SESSION_KEY = 'papermind.session'

export function readAuthSession() {
  try {
    const session = JSON.parse(localStorage.getItem(AUTH_SESSION_KEY))
    if (session?.access_token && session.user && session.expires_at * 1000 > Date.now()) return session
    localStorage.removeItem(AUTH_SESSION_KEY)
  } catch { /* storage unavailable or unreadable: treat as signed out */ }
  return null
}

export function saveAuthSession(session) {
  try {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session))
  } catch {
    throw new Error('Your browser could not save the sign-in session. Check browser storage settings and try again.')
  }
}

export function clearAuthSession() {
  try { localStorage.removeItem(AUTH_SESSION_KEY) } catch { /* storage may be unavailable */ }
}
