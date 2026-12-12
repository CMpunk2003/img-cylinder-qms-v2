'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useStaff } from './AuthGate'
import { supabase } from '@/lib/supabase/client'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const router = useRouter()
  const staff = useStaff()
  const [actionCount, setActionCount] = useState(0)

  useEffect(() => {
    async function loadCount() {
      const [{ count: ncCount }, { count: cylCount }] = await Promise.all([
        supabase().from('nonconformances').select('*', { count: 'exact', head: true }).neq('status', 'closed'),
        supabase().from('cylinders').select('*', { count: 'exact', head: true }).in('status', ['quarantine', 'out_for_test']),
      ])
      setActionCount((ncCount ?? 0) + (cylCount ?? 0))
    }
    loadCount()
  }, [path])

  const NAV = [
    { href: '/', label: 'Scan', title: 'Cylinder scan and check' },
    { href: '/fills', label: 'Fills', title: 'Cylinder fill log' },
    { href: '/events', label: 'Events', title: 'Cylinder events & tests' },
    { href: '/ncs', label: 'NCs', title: 'Non-conformances' },
    { href: '/actions', label: actionCount > 0 ? `Actions (${actionCount})` : 'Actions', title: 'Actions & register', warn: actionCount > 0 },
  ]
  const current = NAV.find((n) => n.href === path) || NAV[0]

  return (
    <>
      <header className="app-header">
        <h1>{current.title}</h1>
        <p>
          {staff.staff_code} · {staff.role}{' '}
          <button
            onClick={async () => { await supabase().auth.signOut(); window.location.href = '/login' }}
            style={{ background: 'none', border: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}
          >Sign out</button>
        </p>
      </header>
      <main className="app-main">
        {actionCount > 0 && path !== '/actions' && (
          <div className="card act" onClick={() => router.push('/actions')} role="button" tabIndex={0}>
            <h2>{actionCount} need action</h2>
            <p style={{ margin: 0, color: 'var(--stop)', fontSize: 15 }}>Tap to see the list</p>
          </div>
        )}
        {children}
      </main>
      <nav className="app-nav" aria-label="Main">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={n.warn ? 'warn' : undefined}
            aria-current={path === n.href ? 'page' : undefined}
          >{n.label}</Link>
        ))}
      </nav>
    </>
  )
}
