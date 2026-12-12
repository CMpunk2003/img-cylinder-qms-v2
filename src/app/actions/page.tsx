'use client'
import { useEffect, useState } from 'react'
import AuthGate from '@/components/AuthGate'
import AppShell from '@/components/AppShell'
import { supabase } from '@/lib/supabase/client'
import { normaliseScan, tagIdProblem } from '@/lib/validation'

export default function ActionsPage() {
  const [types, setTypes] = useState<any[]>([])
  const [cylinders, setCylinders] = useState<any[]>([])
  const [openNCs, setOpenNCs] = useState<any[]>([])
  const [tag, setTag] = useState('')
  const [typeId, setTypeId] = useState('')
  const [vol, setVol] = useState('50')
  const [serial, setSerial] = useState('')
  const [owner, setOwner] = useState('IMG')
  const [msg, setMsg] = useState<{ level: 'ok' | 'stop'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function loadAll() {
    const [{ data: t }, { data: c }, { data: n }] = await Promise.all([
      supabase().from('cylinder_types').select('id, name, gas').order('name'),
      supabase().from('cylinders').select('tag_id, status, water_volume_l, serial_no, owner, cylinder_types(name, gas)').order('tag_id'),
      supabase().from('nonconformances').select('id, nc_no, description, severity, status, cylinders(tag_id)').neq('status', 'closed'),
    ])
    if (t) { setTypes(t); if (t[0] && !typeId) setTypeId(t[0].id) }
    if (c) setCylinders(c)
    if (n) setOpenNCs(n)
  }

  useEffect(() => { loadAll() }, [])

  async function registerCylinder(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      const cleanTag = normaliseScan(tag)
      const problem = tagIdProblem(cleanTag)
      if (problem) throw new Error(problem)

      const { error } = await supabase().from('cylinders').insert({
        tag_id: cleanTag,
        type_id: typeId,
        water_volume_l: Number(vol),
        serial_no: serial || null,
        owner: owner || 'IMG',
      })
      if (error) throw new Error(error.message)
      setMsg({ level: 'ok', text: `Registered ${cleanTag} into QMS` })
      setTag(''); setSerial('')
      await loadAll()
    } catch (err: any) {
      setMsg({ level: 'stop', text: err.message })
    } finally {
      setBusy(false)
    }
  }

  function exportCSV() {
    const rows = [
      ['Tag ID', 'Gas', 'Type', 'Volume (L)', 'Status', 'Serial', 'Owner'],
      ...cylinders.map((c) => [c.tag_id, c.cylinder_types?.gas, c.cylinder_types?.name, c.water_volume_l, c.status, c.serial_no || '', c.owner || ''])
    ]
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `img-cylinder-register-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  return (
    <AuthGate>
      <AppShell>
        {msg && <div className={`slab ${msg.level}`}><b>{msg.level === 'ok' ? 'REGISTERED' : 'ERROR'}</b><span>{msg.text}</span></div>}

        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>QMS Summary ({cylinders.length} cylinders)</h2>
            <button className="btn alt" type="button" onClick={exportCSV}>Export CSV</button>
          </div>
          <p className="note" style={{ margin: 0 }}>
            Open NCs requiring action: <b>{openNCs.length}</b> · Active fleet: <b>{cylinders.filter((c) => c.status === 'in_service').length}</b> in service
          </p>
        </div>

        <form className="card" onSubmit={registerCylinder}>
          <h2>Register new cylinder</h2>
          <label>New tag ID (valid check digit)</label>
          <input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="IMG-415450-3" required />
          <label>Cylinder type & gas</label>
          <select value={typeId} onChange={(e) => setTypeId(e.target.value)} required>
            {types.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.gas})</option>)}
          </select>
          <div className="row">
            <div><label>Water volume (L)</label><input type="number" step="0.1" value={vol} onChange={(e) => setVol(e.target.value)} required /></div>
            <div><label>Serial number</label><input value={serial} onChange={(e) => setSerial(e.target.value)} placeholder="SN-88412" /></div>
          </div>
          <label>Owner</label>
          <input value={owner} onChange={(e) => setOwner(e.target.value)} />
          <button className="btn" style={{ width: '100%', marginTop: 14 }} disabled={busy}>{busy ? 'Registering...' : 'Register cylinder'}</button>
        </form>
      </AppShell>
    </AuthGate>
  )
}
