import type { CylinderInfo } from '@/lib/api'

const STATUS: Record<CylinderInfo['status'], string> = {
  in_service: 'In service', quarantine: 'Quarantine', out_for_test: 'Out for test', condemned: 'Condemned',
}
const level = (s: CylinderInfo['test_status']) => (s === 'Overdue' ? 'stop' : s === 'OK' ? 'ok' : 'check')

export default function CylinderCard({ c }: { c: CylinderInfo }) {
  return (
    <div className="card">
      <div className="tag">{c.tag_id}</div>
      <dl style={{ marginTop: 8 }}>
        <dt>Type</dt><dd>{c.type_name}</dd>
        <dt>Gas</dt><dd>{c.gas}</dd>
        <dt>Status</dt><dd>{STATUS[c.status]}</dd>
        <dt>Water volume</dt><dd>{c.water_volume_l ? `${c.water_volume_l} L` : 'Missing'}</dd>
        <dt>Last pressure test</dt><dd>{c.last_test_on ?? 'None recorded'}</dd>
        <dt>Next test due</dt><dd>{c.next_test_due ?? 'Unknown'} <span className={`pill ${level(c.test_status)}`}>{c.test_status}</span></dd>
        <dt>Location</dt><dd>{c.location}</dd>
        {c.owner && (<><dt>Owner</dt><dd>{c.owner}</dd></>)}
      </dl>
    </div>
  )
}
