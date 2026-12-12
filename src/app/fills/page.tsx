'use client'
import { useEffect, useState } from 'react'
import AuthGate from '@/components/AuthGate'
import AppShell from '@/components/AppShell'
import { supabase } from '@/lib/supabase/client'
import { normaliseScan } from '@/lib/validation'

type Tri = 'yes' | 'no' | 'na'

function TriToggle({ label, value, onChange }: { label: string; value: Tri; onChange: (v: Tri) => void }) {
  return (
    <div className="tri">
      <span style={{ fontSize: 14, color: 'var(--mute)', fontWeight: 500 }}>{label}</span>
      <div className="seg" role="group" aria-label={label}>
        {(['yes', 'no', 'na'] as Tri[]).map((opt) => (
          <button
            key={opt}
            type="button"
            className={opt === 'no' ? 'no' : undefined}
            aria-pressed={value === opt}
            onClick={() => onChange(opt)}
          >
            {opt === 'yes' ? 'Yes' : opt === 'no' ? 'No' : 'N/A'}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function FillsPage() {
  const [fills, setFills] = useState<any[]>([])
  const [tag, setTag] = useState('')
  const [pressure, setPressure] = useState('200')
  const [temp, setTemp] = useState('29')
  const [batch, setBatch] = useState('')
  const [purity, setPurity] = useState('99.5')
  const [valve, setValve] = useState<Tri>('yes')
  const [body, setBody] = useState<Tri>('yes')
  const [labels, setLabels] = useState<Tri>('yes')
  const [residual, setResidual] = useState<Tri>('yes')
  const [msg, setMsg] = useState<{ level: 'ok' | 'stop'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function loadFills() {
    const { data } = await supabase()
      .from('fills')
      .select('id, filled_on, actual_pressure_bar, target_pressure_bar, content_m3, batch_lot, release_status, cylinders(tag_id, cylinder_types(gas))')
      .order('created_at', { ascending: false })
      .limit(15)
    if (data) setFills(data)
  }

  useEffect(() => { loadFills() }, [])

  async function submitFill(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const cleanTag = normaliseScan(tag)
      const { data: cyl, error: cErr } = await supabase().from('cylinders').select('id').eq('tag_id', cleanTag).maybeSingle()
      if (cErr || !cyl) throw new Error(`Cylinder ${cleanTag} not found in register`)

      const { data: { user } } = await supabase().auth.getUser()
      const { data: stf } = await supabase().from('staff').select('id').eq('user_id', user?.id).maybeSingle()

      const { error } = await supabase().from('fills').insert({
        cylinder_id: cyl.id,
        filler_id: stf?.id ?? null,
        checker_id: stf?.id ?? null,
        ambient_temp_c: Number(temp),
        actual_pressure_bar: Number(pressure),
        purity_pct: Number(purity),
        batch_lot: batch || null,
        insp_valve: valve,
        insp_body: body,
        insp_labels: labels,
        insp_residual: residual,
      })
      if (error) throw new Error(error.message)
      setMsg({ level: 'ok', text: `Fill recorded for ${cleanTag}` })
      setTag('')
      await loadFills()
    } catch (err: any) {
      setMsg({ level: 'stop', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthGate>
      <AppShell>
        {msg && <div className={`slab ${msg.level}`}><b>{msg.level === 'ok' ? 'RECORDED' : 'ERROR'}</b><span>{msg.text}</span></div>}
        <form className="card" onSubmit={submitFill}>
          <h2>Record cylinder fill</h2>
          <label>Cylinder tag ID</label>
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="IMG-598801-3" required />

          <label style={{ marginBottom: 6 }}>Pre-fill visual checks</label>
          <TriToggle label="Valve OK" value={valve} onChange={setValve} />
          <TriToggle label="Body OK" value={body} onChange={setBody} />
          <TriToggle label="Labels OK" value={labels} onChange={setLabels} />
          <TriToggle label="Residual" value={residual} onChange={setResidual} />

          <div className="row">
            <div><label>Actual pressure (bar)</label><input type="number" step="0.1" value={pressure} onChange={(e) => setPressure(e.target.value)} required /></div>
            <div><label>Ambient temp (°C)</label><input type="number" step="0.5" value={temp} onChange={(e) => setTemp(e.target.value)} required /></div>
          </div>
          <div className="row">
            <div><label>Purity (%)</label><input type="number" step="0.01" value={purity} onChange={(e) => setPurity(e.target.value)} /></div>
            <div><label>Batch / Lot</label><input value={batch} onChange={(e) => setBatch(e.target.value)} placeholder="LOT-2026-A" /></div>
          </div>
          <button className="btn" style={{ width: '100%', marginTop: 14 }} disabled={busy}>{busy ? 'Saving...' : 'Save fill record'}</button>
        </form>

        <div className="card">
          <h2>Recent fills ({fills.length})</h2>
          {fills.length === 0 ? <p className="note">No fills logged yet.</p> : fills.map((f) => (
            <div key={f.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b>{f.cylinders?.tag_id} · {f.cylinders?.cylinder_types?.gas}</b>
                <span className={`pill ${f.release_status === 'Released' ? 'ok' : f.release_status === 'Hold' ? 'stop' : 'check'}`}>
                  {f.release_status || 'Logged'}
                </span>
              </div>
              <p className="note" style={{ margin: '4px 0 0' }}>
                {f.filled_on} · {f.actual_pressure_bar} bar {f.content_m3 ? `(${Number(f.content_m3).toFixed(2)} m³)` : ''} {f.batch_lot ? `· ${f.batch_lot}` : ''}
              </p>
            </div>
          ))}
        </div>
      </AppShell>
    </AuthGate>
  )
}
