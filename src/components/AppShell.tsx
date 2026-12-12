'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useStaff } from './AuthGate'
import { supabase } from '@/lib/supabase/client'

const NAV = [
  { href: '/', label: 'Scan', title: 'Cylinder scan and check' },
  { href: '/fills', label: 'Fills', title: 'Cylinder fill log' },
  { href: '/events', label: 'Events', title: 'Cylinder events & tests' },
  { href: '/ncs', label: 'NCs', title: 'Non-conformances' },
  { href: '/actions', label: 'Actions', title: 'Action list & register' },
]

export default function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const staff = useStaff()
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
      <main className="app-main">{children}</main>
      <nav className="app-nav" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={path === n.href ? 'page' : undefined}>{n.label}</Link>
        ))}
      </nav>
    </>
  )
}
