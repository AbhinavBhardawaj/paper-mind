/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useMemo, useState } from 'react'
import { authRequest } from '../services/api'
import { clearAuthSession, readAuthSession, saveAuthSession } from './session'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readAuthSession)
  const value = useMemo(() => {
    const start = async (path, body) => {
      const next = await authRequest(path, body)
      saveAuthSession(next)
      setSession(next)
    }
    return {
      user: session?.user ?? null,
      signIn: (email, password) => start('login', { email, password }),
      signUp: (name, email, password) => start('signup', { name, email, password }),
      signInWithGoogle: (credential) => start('google', { credential }),
      changePassword: (current, next) => start('password', { current_password: current, new_password: next }),
      signOut: async () => {
        // Sign out here even if the server cannot be reached
        await authRequest('logout').catch(() => {})
        window.google?.accounts?.id?.disableAutoSelect()
        clearAuthSession()
        setSession(null)
      },
    }
  }, [session])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider.')
  return context
}
