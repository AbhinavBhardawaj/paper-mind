import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import PasswordField from './PasswordField'

export default function ChangePassword() {
  const { user, changePassword } = useAuth()
  // Accounts created with Google start without a password
  const adding = !user?.has_password
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setStatus(null)
    try {
      await changePassword(current, next)
      setCurrent('')
      setNext('')
      setStatus({ ok: true, text: `Password ${adding ? 'added' : 'changed'}. Other devices have been signed out.` })
    } catch (error) {
      setStatus({ ok: false, text: error.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="glass-card auth-form" onSubmit={submit}>
      <h2 className="chart-title">{adding ? 'Add a password' : 'Change password'}</h2>
      {adding && <p className="metric-label">You sign in with Google. Add a password to also sign in with your email.</p>}
      {!adding && <PasswordField label="Current password" autoComplete="current-password" value={current} onChange={setCurrent} />}
      <PasswordField label="New password" hint="At least 8 characters" minLength={8} autoComplete="new-password" value={next} onChange={setNext} />
      <div aria-live="polite">{status && <p className={`form-message ${status.ok ? 'form-success' : 'form-error'}`}>{status.text}</p>}</div>
      <div><button type="submit" className="table-action-button" disabled={busy}>{busy ? 'Saving…' : adding ? 'Add password' : 'Change password'}</button></div>
    </form>
  )
}
