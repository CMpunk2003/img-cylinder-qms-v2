'use client'
import { useCallback, useState } from 'react'
import AuthGate from '@/components/AuthGate'
import AppShell from '@/components/AppShell'
import ScanInput from '@/components/ScanInput'
import CameraScanner from '@/components/CameraScanner'
import VerdictSlab from '@/components/VerdictSlab'
import CylinderCard from '@/components/CylinderCard'
import { useScanner } from '@/hooks/useScanner'
import { checkCylinder, type CheckResult } from '@/lib/api'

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
      </div>
      {camera && <CameraScanner onScan={run} onClose={closeCamera} />}
      {error && <div className="slab stop" role="alert"><b>Problem</b><span>{error}</span></div>}
      {result && (
        <>
          <VerdictSlab level={result.level} verdict={result.verdict} />
          {result.cylinder && <CylinderCard c={result.cylinder} />}
          {!result.found && result.valid_format && <p className="note">This tag is valid but not registered. Registering cylinders arrives in the next piece.</p>}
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
