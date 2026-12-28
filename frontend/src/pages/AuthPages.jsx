import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import GoogleSignInButton from '../auth/GoogleSignInButton'
import { googleClientId } from '../auth/google'
import PasswordField from '../components/PasswordField'

function nextPath(value) {
  return value?.startsWith('/') && !/^\/[/\\]/.test(value) ? value : '/app'
}

function AuthLayout({ title, description, children, footer }) {
  return (
    <main className="auth-page">
      <Link className="site-wordmark auth-wordmark" to="/" aria-label="PaperMind home">PaperMind</Link>
      <section className="auth-panel" aria-labelledby="auth-title">
        <h1 id="auth-title">{title}</h1>
        <p className="auth-description">{description}</p>
        {children}
        <div className="auth-footer">{footer}</div>
      </section>
    </main>
  )
}

function AuthFormPage({ signup = false }) {
  const { user, signIn, signUp } = useAuth()
  const [searchParams] = useSearchParams()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const query = searchParams.has('next') ? `?next=${encodeURIComponent(nextPath(searchParams.get('next')))}` : ''

  if (user) return <Navigate to={nextPath(searchParams.get('next'))} replace />

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await (signup ? signUp(name, email, password) : signIn(email, password))
    } catch (submitError) {
      setError(submitError.message)
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title={signup ? 'Create your account' : 'Sign in'}
      description={signup ? 'Start exploring where your research field is heading.' : 'Continue to your PaperMind research workspace.'}
      footer={signup
        ? <>Already have an account? <Link to={`/login${query}`}>Sign in</Link></>
        : <>New to PaperMind? <Link to={`/signup${query}`}>Create an account</Link></>}
    >
      {searchParams.get('reason') === 'expired' && !error && <p className="form-message form-error" role="status">Your session expired. Sign in again.</p>}
      {googleClientId && (
        <>
          <GoogleSignInButton text={signup ? 'signup_with' : 'signin_with'} onError={setError} />
          <div className="auth-divider"><span>or use your email</span></div>
        </>
      )}
      <form className="auth-form" onSubmit={submit}>
        {signup && (
          <div className="form-field">
            <label htmlFor="auth-name">Name</label>
            <input id="auth-name" required maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
        )}
        <div className="form-field">
          <label htmlFor="auth-email">Email</label>
          <input id="auth-email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete={signup ? 'new-password' : 'current-password'} {...(signup && { hint: 'At least 8 characters', minLength: 8 })} />
        {!signup && <div className="auth-aux-row"><Link to="/forgot-password">Forgot password?</Link></div>}
        <div aria-live="assertive">{error && <p className="form-message form-error">{error}</p>}</div>
        <button type="submit" className="site-button primary-button" disabled={busy}>
          {signup ? (busy ? 'Creating account…' : 'Create account') : (busy ? 'Signing in…' : 'Sign in')}
        </button>
      </form>
    </AuthLayout>
  )
}

// Distinct keys, so moving between the two pages starts with an empty form
export function LoginPage() {
  return <AuthFormPage key="login" />
}

export function SignupPage() {
  return <AuthFormPage key="signup" signup />
}

export function ForgotPasswordPage() {
  return (
    <AuthLayout title="Forgot your password?" description="Reset emails are not available yet. Ask the person who runs this PaperMind server to reset your password for you." footer={<Link to="/login">Back to sign in</Link>} />
  )
}
