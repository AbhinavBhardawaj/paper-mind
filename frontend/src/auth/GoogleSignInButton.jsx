import { useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { googleClientId } from './google'

const SCRIPT_ID = 'google-identity-services'

export default function GoogleSignInButton({ text, onError }) {
  const { signInWithGoogle } = useAuth()
  const buttonRef = useRef(null)
  const handlers = useRef({})
  const [ready, setReady] = useState(Boolean(window.google?.accounts?.id))

  useEffect(() => { handlers.current = { signInWithGoogle, onError } })

  useEffect(() => {
    if (ready) return undefined
    let script = document.getElementById(SCRIPT_ID)
    if (!script) {
      script = document.createElement('script')
      script.id = SCRIPT_ID
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      document.head.appendChild(script)
    }
    const loaded = () => setReady(true)
    const failed = () => {
      script.remove() // so that the next visit tries again
      handlers.current.onError('Google sign-in could not load. You can still use your email and password.')
    }
    script.addEventListener('load', loaded)
    script.addEventListener('error', failed)
    return () => {
      script.removeEventListener('load', loaded)
      script.removeEventListener('error', failed)
    }
  }, [ready])

  useEffect(() => {
    const target = buttonRef.current
    if (!ready || !target) return
    target.replaceChildren()
    window.google.accounts.id.initialize({
      client_id: googleClientId,
      callback: async ({ credential }) => {
        handlers.current.onError('')
        try {
          await handlers.current.signInWithGoogle(credential)
        } catch (error) {
          handlers.current.onError(error.message)
        }
      },
    })
    window.google.accounts.id.renderButton(target, {
      type: 'standard', theme: 'outline', size: 'large', text, shape: 'rectangular', logo_alignment: 'center',
      width: Math.min(Math.max(target.clientWidth, 200), 400),
    })
  }, [ready, text])

  return <div ref={buttonRef} className="google-signin-button">{!ready && <span className="field-hint">Loading Google sign-in…</span>}</div>
}
