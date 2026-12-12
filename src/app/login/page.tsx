'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase, ConfigError } from '@/lib/supabase/client'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password })
      if (error) setError(error.message)
      else router.replace('/')
    } catch (err) {
      setError(err instanceof ConfigError ? err.message : (err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="app-header"><h1>Cylinder scan and check</h1><p>Sign in</p></header>
      <main className="app-main">
        <form className="card" onSubmit={submit}>
          <h2>Sign in</h2>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error && <div className="slab stop" role="alert" style={{ marginTop: 12 }}><span style={{ margin: 0 }}>{error}</span></div>}
          <button className="btn" type="submit" disabled={busy} style={{ width: '100%', marginTop: 16 }}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </main>
    </>
  )
}
