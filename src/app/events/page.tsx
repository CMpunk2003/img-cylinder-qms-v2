'use client'
import { useEffect, useState } from 'react'
import AuthGate from '@/components/AuthGate'
import AppShell from '@/components/AppShell'
import { supabase } from '@/lib/supabase/client'
import { normaliseScan } from '@/lib/validation'

export default function EventsPage() {
  const [events, setEvents] = useState<any[]>([])
  const [tag, setTag] = useState('')
  const [eventType, setEventType] = useState('visual_inspection')
  const [result, setResult] = useState('pass')
  const [details, setDetails] = useState('')
  const [msg, setMsg] = useState<{ level: 'ok' | 'stop'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function loadEvents() {
    const { data } = await supabase()
      .from('cylinder_events')
      .select('id, event_date, event_type, result, details, cylinders(tag_id)')
      .order('created_at', { ascending: false })
      .limit(20)
    if (data) setEvents(data)
  }

  useEffect(() => { loadEvents() }, [])

  async function addEvent(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const cleanTag = normaliseScan(tag)
      const { data: cyl } = await supabase().from('cylinders').select('id').eq('tag_id', cleanTag).maybeSingle()
      if (!cyl) throw new Error(`Cylinder ${cleanTag} not found`)

      const { data: { user } } = await supabase().auth.getUser()
      const { data: stf } = await supabase().from('staff').select('id').eq('user_id', user?.id).maybeSingle()

      const { error } = await supabase().from('cylinder_events').insert({
        cylinder_id: cyl.id,
        event_type: eventType,
        result,
        details: details || null,
        performed_by: stf?.id ?? null,
      })
      if (error) throw new Error(error.message)
      setMsg({ level: 'ok', text: `Event logged for ${cleanTag}` })
      setTag(''); setDetails('')
      await loadEvents()
    } catch (err: any) {
      setMsg({ level: 'stop', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthGate>
      <AppShell>
        {msg && <div className={`slab ${msg.level}`}><b>{msg.level === 'ok' ? 'SAVED' : 'ERROR'}</b><span>{msg.text}</span></div>}
        <form className="card" onSubmit={addEvent}>
          <h2>Log cylinder event / test</h2>
          <label>Cylinder tag ID</label>
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="IMG-000001-9" required />
          <div className="row">
            <div>
              <label>Event type</label>
              <select value={eventType} onChange={(e) => setEventType(e.target.value)}>
                <option value="visual_inspection">Visual inspection</option>
                <option value="pressure_test">Hydro / Pressure test</option>
                <option value="valve_change">Valve change</option>
                <option value="repair">Repair</option>
                <option value="quarantine">Quarantine</option>
                <option value="return_to_service">Return to service</option>
                <option value="condemned">Condemned</option>
              </select>
            </div>
            <div>
              <label>Result</label>
              <select value={result} onChange={(e) => setResult(e.target.value)}>
                <option value="pass">Pass</option>
                <option value="fail">Fail</option>
                <option value="na">N/A</option>
              </select>
            </div>
          </div>
          <label>Notes / Certificate ref</label>
          <input value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Passed visual & valve check" />
          <button className="btn" style={{ width: '100%', marginTop: 14 }} disabled={busy}>{busy ? 'Saving...' : 'Record event'}</button>
        </form>

        <div className="card">
          <h2>Recent events ({events.length})</h2>
          {events.map((ev) => (
            <div key={ev.id} style={{ borderTop: '1px solid var(--line)', padding: '10px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b>{ev.cylinders?.tag_id} · {ev.event_type.replace(/_/g, ' ')}</b>
                <span className={`pill ${ev.result === 'pass' ? 'ok' : ev.result === 'fail' ? 'stop' : 'check'}`}>{ev.result.toUpperCase()}</span>
              </div>
              <p className="note" style={{ margin: '4px 0 0' }}>{ev.event_date} {ev.details ? `· ${ev.details}` : ''}</p>
            </div>
          ))}
        </div>
      </AppShell>
    </AuthGate>
  )
}
