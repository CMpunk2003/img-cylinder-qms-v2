'use client'
import { useCallback, useState } from 'react'
import Link from 'next/link'
import AuthGate from '@/components/AuthGate'
import AppShell from '@/components/AppShell'
import ScanInput from '@/components/ScanInput'
import CameraScanner from '@/components/CameraScanner'
import VerdictSlab from '@/components/VerdictSlab'
import CylinderCard from '@/components/CylinderCard'
import { useScanner } from '@/hooks/useScanner'
import { checkCylinder, type CheckResult } from '@/lib/api'

const SAMPLES = ['IMG-415450-3', 'IMG-126574-7', 'IMG-598801-3', 'IMG-903475-4', 'IMG-853044-6']

function ScanScreen() {
  const [result, setResult] = useState<CheckResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [camera, setCamera] = useState(false)
  const [focusSignal, setFocusSignal] = useState(0)

  const run = useCallback(async (raw: string) => {
    setBusy(true)
    setError(null)
    try {
      setResult(await checkCylinder(raw))
    } catch (e) {
      setResult(null)
      setError(navigator.onLine ? (e as Error).message : 'You are offline. Reconnect to check a cylinder.')
    } finally {
      setBusy(false)
      setFocusSignal((n) => n + 1)
    }
  }, [])

  useScanner(run)
  const closeCamera = useCallback(() => setCamera(false), [])

  return (
    <>
      <div className="card">
        <h2>Scan a cylinder tag</h2>
        <ScanInput onScan={run} busy={busy} focusSignal={focusSignal} />
        {!camera && <button className="btn alt" style={{ width: '100%', marginTop: 12 }} onClick={() => setCamera(true)}>Scan with camera</button>}
        <div className="row" style={{ marginTop: 10 }}>
          <Link href="/actions" className="btn alt" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>Register new cylinder</Link>
          <Link href="/events" className="btn alt" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>Receive / deliver</Link>
        </div>
        <p className="note" style={{ marginTop: 12, marginBottom: 4 }}>No tags yet? Try a sample:</p>
        <div className="chips">
          {SAMPLES.map((s) => (
            <button key={s} type="button" className="chip" onClick={() => run(s)} disabled={busy}>{s}</button>
          ))}
        </div>
      </div>

      {camera && <CameraScanner onScan={run} onClose={closeCamera} />}
      {error && <div className="slab stop" role="alert"><b>Problem</b><span>{error}</span></div>}

      {result && (
        <>
          <VerdictSlab level={result.level} verdict={result.verdict} />
          {result.cylinder && (
            <>
              <CylinderCard c={result.cylinder} />
              {result.level === 'ok' && (
                <Link href="/fills" className="btn" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', marginBottom: 14 }}>
                  Proceed to fill log
                </Link>
              )}
            </>
          )}
          {!result.found && result.valid_format && (
            <div className="card">
              <p className="note" style={{ marginTop: 0 }}>This tag is valid ({result.tag_id}) but not registered yet.</p>
              <Link href="/actions" className="btn" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
                Register {result.tag_id}
              </Link>
            </div>
          )}
        </>
      )}
    </>
  )
}

export default function Page() {
  return (
    <AuthGate>
      <AppShell>
        <ScanScreen />
      </AppShell>
    </AuthGate>
  )
}
