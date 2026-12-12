'use client'
import { createContext, useContext, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { currentStaff } from '@/lib/api'
import { ConfigError, supabase } from '@/lib/supabase/client'

interface Staff { staff_code: string; full_name: string; role: string }
const Ctx = createContext<Staff | null>(null)
export const useStaff = () => {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStaff must be used inside AuthGate')
  return s
}

/** Signed-out people go to /login. A signed-in person with no staff record gets a clear message (the database would show them nothing). */
export default function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'ready'; staff: Staff } | { kind: 'nostaff' } | { kind: 'error'; message: string }>({ kind: 'loading' })

  useEffect(() => {
    let alive = true
    currentStaff()
      .then((r) => {
        if (!alive) return
        if (!r) router.replace('/login')
        else if (!r.staff) setState({ kind: 'nostaff' })
        else setState({ kind: 'ready', staff: r.staff })
      })
      .catch((e) => alive && setState({ kind: 'error', message: e instanceof ConfigError ? e.message : `Could not load your account: ${e.message}` }))
    return () => { alive = false }
  }, [router])

  if (state.kind === 'loading') return <main className="app-main"><p className="note">Loading…</p></main>
  if (state.kind === 'error') return <main className="app-main"><div className="slab stop"><b>Setup needed</b><span>{state.message}</span></div></main>
  if (state.kind === 'nostaff')
    return (
      <main className="app-main">
        <div className="slab check"><b>No staff record</b><span>You are signed in, but your account is not linked to a staff record. Ask an administrator to add you.</span></div>
        <button className="btn alt" onClick={async () => { await supabase().auth.signOut(); router.replace('/login') }}>Sign out</button>
      </main>
    )
  return <Ctx.Provider value={state.staff}>{children}</Ctx.Provider>
}
