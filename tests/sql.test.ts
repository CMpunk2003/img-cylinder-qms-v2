import { describe, it, expect, beforeAll } from 'vitest'
import v from './vectors.json'
import { freshDb, one, type Db } from './helpers/db'

let db: Db
const typeId: Record<string, string> = {}
const staff: Record<string, string> = {}
const equip: Record<string, string> = {}
let tags: string[] = []
let next = 0
const tag = () => tags[next++]
const day = async (offset: number) => (await one(db, 'select (local_today() + $1::int)::text d', [offset])).d as string

async function register(typeName: string, opts: { vol?: number; mfg?: string | null; last?: string | null; tare?: number | null; maxNet?: number | null } = {}) {
  const t = tag()
  const r = await one(db, 'select register_cylinder($1,$2,$3,$4,$5,$6,$7,$8,$9) id', [
    t, typeId[typeName], opts.vol ?? 10, 'SN-1', opts.mfg === undefined ? '2024-01-01' : opts.mfg, opts.last ?? null, 'IMG', opts.tare ?? null, opts.maxNet ?? null])
  return { id: r.id as string, tag: t }
}
const ok = { insp_valve: 'yes', insp_body: 'yes', insp_labels: 'yes', insp_residual: 'yes' }
async function fill(cyl: string, f: Record<string, any>) {
  const cols = Object.keys(f)
  const r = await one(db, `insert into fills (cylinder_id, ${cols.join(',')}) values ($1, ${cols.map((_, i) => `$${i + 2}`).join(',')}) returning *`, [cyl, ...cols.map((c) => f[c])])
  return r as Record<string, any>
}

beforeAll(async () => {
  db = await freshDb()
  for (const r of (await db.query<any>('select id, name from cylinder_types')).rows) typeId[r.name] = r.id
  tags = (await db.query<any>('select tag_id from tag_pool order by tag_id limit 200')).rows.map((r) => r.tag_id)
  const mk = async (code: string, gases: string[], trainedAgo: number | null, months = 12, active = true) => {
    const last = trainedAgo == null ? null : await day(-trainedAgo)
    staff[code] = (await one(db, 'insert into staff (staff_code, full_name, authorised_gases, last_training_on, retrain_months, active) values ($1,$2,$3,$4,$5,$6) returning id',
      [code, 'Test ' + code, gases, last, last ? months : null, active])).id
  }
  await mk('AB', ['Nitrogen', 'Oxygen'], 100); await mk('CD', ['Nitrogen', 'Oxygen', 'Acetylene'], 100)
  await mk('EF', ['Acetylene'], 100); await mk('GH', ['Nitrogen', 'Oxygen', 'Acetylene'], 500)
  await mk('NT', ['Oxygen'], null); await mk('IN', ['Oxygen'], 100, 12, false)
  equip.GAUGE = (await one(db, 'insert into equipment (code, last_calibrated_on, interval_months) values ($1,$2,12) returning id', ['GAUGE', await day(-30)])).id
  equip.SCALE = (await one(db, 'insert into equipment (code, last_calibrated_on, interval_months) values ($1,$2,12) returning id', ['SCALE', await day(-400)])).id
})

describe('parity with the TypeScript rules (shared vectors)', () => {
  it('tag IDs', async () => {
    for (const t of v.tagValid) expect((await one(db, 'select is_valid_tag_id($1) r', [t])).r, t).toBe(true)
    for (const t of v.tagInvalid) expect((await one(db, 'select is_valid_tag_id($1) r', [t])).r, t).toBe(false)
  })
  it('add months', async () => {
    for (const [d, n, want] of v.addMonths) expect((await one(db, "select ($1::date + make_interval(months => $2::int))::date::text r", [d, n])).r).toBe(want)
  })
  it('due status', async () => {
    for (const [l, m, t, w, want] of v.dueStatus) expect((await one(db, 'select due_status($1::date,$2::int,$3::date,$4::int) r', [l, m, t, w])).r).toBe(want)
  })
  it('pre-fill verdict', async () => {
    for (const [s, n, on, w, want] of v.prefill) expect((await one(db, 'select prefill_verdict($1::cylinder_status,$2::date,$3::date,$4::int) r', [s, n, on, w])).r, `${s} ${n}`).toBe(want)
  })
})

describe('tag pool', () => {
  it('every seeded tag is valid and no single-digit typo of any tag is accepted', async () => {
    expect((await one(db, 'select count(*)::int n from tag_pool where not is_valid_tag_id(tag_id)')).n).toBe(0)
    const bad = await one(db, `select count(*)::int n from tag_pool p, generate_series(1,6) pos, generate_series(0,9) dg
      where substr(p.tag_id, 4+pos, 1)::int <> dg and is_valid_tag_id(overlay(p.tag_id placing dg::text from 4+pos for 1))`)
    expect(bad.n).toBe(0)
  })
})

describe('registration', () => {
  it('registers a cylinder and records the last test as an event', async () => {
    const c = await register('Medical gas cylinder', { last: await day(-400) })
    const r = await one(db, 'select * from cylinder_status_v where id=$1', [c.id])
    expect(r.test_status).toBe('OK')
    expect(r.location).toBe('In plant')
    expect((await one(db, 'select count(*)::int n from cylinder_events where cylinder_id=$1', [c.id])).n).toBe(1)
  })
  it('rejects bad input with a clear message', async () => {
    const call = (...a: any[]) => db.query('select register_cylinder($1,$2,$3,$4,$5,$6,$7,$8,$9)', a)
    const t = tag(), ty = typeId['Medical gas cylinder']
    await expect(call('IMG-415450-4', ty, 10, null, '2024-01-01', null, null, null, null)).rejects.toThrow(/valid tag ID/)
    await expect(call(t, '00000000-0000-0000-0000-000000000000', 10, null, '2024-01-01', null, null, null, null)).rejects.toThrow(/cylinder type/)
    await expect(call(t, ty, 0, null, '2024-01-01', null, null, null, null)).rejects.toThrow(/water volume/)
    await expect(call(t, ty, 10, null, null, null, null, null, null)).rejects.toThrow(/manufacture date or the last test/)
    await call(t, ty, 10, null, '2024-01-01', null, null, null, null)
    await expect(call(t, ty, 10, null, '2024-01-01', null, null, null, null)).rejects.toThrow(/already registered/)
  })
  it('the table itself refuses an invalid tag even if the RPC is bypassed', async () => {
    await expect(db.query("insert into cylinders (tag_id, type_id, water_volume_l) values ('IMG-415450-4',$1,10)", [typeId['Medical gas cylinder']])).rejects.toThrow()
  })
})

describe('scan check', () => {
  it('invalid, unregistered, ok, overdue and quarantined', async () => {
    expect((await one(db, "select check_cylinder('IMG-415450-4') r")).r).toMatchObject({ level: 'stop', found: false, valid_format: false })
    const unreg = tags[199]
    expect((await one(db, 'select check_cylinder($1) r', [unreg])).r).toMatchObject({ level: 'stop', found: false, valid_format: true, verdict: 'STOP - ID not in register' })
    const good = await register('Medical gas cylinder', { last: await day(-400) })
    expect((await one(db, 'select check_cylinder($1) r', [good.tag.toLowerCase()])).r).toMatchObject({ level: 'ok', verdict: 'OK', found: true })
    const old = await register('Medical gas cylinder', { last: await day(-(5 * 365 + 60)) })
    expect((await one(db, 'select check_cylinder($1) r', [old.tag])).r).toMatchObject({ level: 'stop', verdict: 'STOP - pressure test overdue' })
    const nodate = await one(db, 'insert into cylinders (tag_id,type_id,water_volume_l) values ($1,$2,10) returning tag_id', [tag(), typeId['Medical gas cylinder']])
    expect((await one(db, 'select check_cylinder($1) r', [nodate.tag_id])).r).toMatchObject({ level: 'check' })
  })
})

describe('events drive status', () => {
  it('failed test quarantines and raises an NC; return to service clears; condemned blocks everything', async () => {
    const c = await register('Medical gas cylinder', { last: await day(-400) })
    await db.query("insert into cylinder_events (cylinder_id,event_type,result,details) values ($1,'pressure_test','fail','leak')", [c.id])
    expect((await one(db, 'select status from cylinders where id=$1', [c.id])).status).toBe('quarantine')
    expect((await one(db, "select description from nonconformances where cylinder_id=$1", [c.id])).description).toBe('Pressure test failed: leak')
    expect((await one(db, 'select check_cylinder($1) r', [c.tag])).r.verdict).toBe('STOP - status: quarantine')
    await db.query("insert into cylinder_events (cylinder_id,event_type,result) values ($1,'return_to_service','na')", [c.id])
    expect((await one(db, 'select status from cylinders where id=$1', [c.id])).status).toBe('in_service')
    await db.query("insert into cylinder_events (cylinder_id,event_type,result) values ($1,'scrap','na')", [c.id])
    await expect(db.query("insert into cylinder_events (cylinder_id,event_type,result) values ($1,'return_to_service','na')", [c.id])).rejects.toThrow(/condemned/)
  })
  it('a later failed test does not move the last passed test; a pass does', async () => {
    const c = await register('Medical gas cylinder', { last: '2019-06-01' })
    await db.query("insert into cylinder_events (cylinder_id,event_date,event_type,result) values ($1,$2,'pressure_test','fail')", [c.id, await day(-30)])
    expect((await one(db, 'select last_test_on::text d from cylinder_status_v where id=$1', [c.id])).d).toBe('2019-06-01')
    await db.query("insert into cylinder_events (cylinder_id,event_type,result) values ($1,'pressure_test','pass')", [c.id])
    expect((await one(db, 'select last_test_on = local_today() ok from cylinder_status_v where id=$1', [c.id])).ok).toBe(true)
  })
  it('re-tag keeps history and records the old ID', async () => {
    const c = await register('Medical gas cylinder', { last: await day(-400) }), newTag = tags[198]
    await db.query("insert into cylinder_events (cylinder_id,event_type,result,new_tag_id) values ($1,'re_tag','na',$2)", [c.id, newTag])
    const r = await one(db, 'select tag_id, legacy_id from cylinders where id=$1', [c.id])
    expect(r).toEqual({ tag_id: newTag, legacy_id: c.tag })
    await expect(db.query("insert into cylinder_events (cylinder_id,event_type,result) values ($1,'re_tag','na')", [c.id])).rejects.toThrow()
  })
})

describe('fill checks (computed in the database)', () => {
  let med: { id: string; tag: string }
  beforeAll(async () => { med = await register('Medical gas cylinder', { vol: 10, last: await day(-400) }) })
  const base = () => ({ ambient_temp_c: 25, filler_id: staff.AB, checker_id: staff.CD, actual_pressure_bar: 141.8, equipment_id: equip.GAUGE, ...ok })

  it('RELEASE OK with computed target and content', async () => {
    const r = await fill(med.id, base())
    expect(r).toMatchObject({ release_status: 'RELEASE OK', pressure_check: 'Pass', inspection_result: 'Pass', personnel_check: 'OK', equipment_check: 'OK', prefill_check: 'OK' })
    expect(Number(r.target_pressure_bar)).toBeCloseTo(141.75, 2)
    expect(Number(r.content_m3)).toBeCloseTo(1.37, 3)
  })
  const holds: [string, Record<string, any>, string, string][] = [
    ['same person', { checker_id: 'AB' }, 'personnel_check', 'Checker same as filler'],
    ['checker training overdue', { checker_id: 'GH' }, 'personnel_check', 'Checker training overdue'],
    ['checker without training record', { checker_id: 'NT' }, 'personnel_check', 'Checker has no training record'],
    ['filler not authorised for the gas', { filler_id: 'EF' }, 'personnel_check', 'Not authorised for Oxygen'],
    ['filler training overdue', { filler_id: 'GH' }, 'personnel_check', 'Training overdue'],
    ['inactive filler', { filler_id: 'IN' }, 'personnel_check', 'Not in personnel list'],
    ['inspection item failed', { insp_body: 'no' }, 'inspection_result', 'REJECT'],
    ['pressure off target', { actual_pressure_bar: 130 }, 'pressure_check', 'FAIL - off target'],
    ['pressure above max', { actual_pressure_bar: 300 }, 'pressure_check', 'FAIL - above max'],
    ['equipment out of calibration', { equipment_id: 'SCALE' }, 'equipment_check', 'Overdue'],
  ]
  it.each(holds)('HOLD: %s', async (_n, patch, col, want) => {
    const p: Record<string, any> = { ...base(), ...patch }
    for (const k of ['filler_id', 'checker_id']) if (staff[p[k]]) p[k] = staff[p[k]]
    if (equip[p.equipment_id]) p.equipment_id = equip[p.equipment_id]
    const before = (await one(db, 'select count(*)::int n from nonconformances')).n
    const r = await fill(med.id, p)
    expect(r[col]).toBe(want)
    expect(r.release_status).toBe('HOLD')
    expect((await one(db, 'select count(*)::int n from nonconformances')).n).toBe(before + 1)
  })
  it('Pending when something is missing', async () => {
    for (const patch of [{ filler_id: null }, { checker_id: null }, { actual_pressure_bar: null }, { insp_valve: null }]) {
      expect((await fill(med.id, { ...base(), ...patch })).release_status, JSON.stringify(patch)).toBe('Pending')
    }
  })
  it('a STOP cylinder is recorded as HOLD and raises an NC', async () => {
    const old = await register('Medical gas cylinder', { last: await day(-(5 * 365 + 60)) })
    const r = await fill(old.id, base())
    expect(r.prefill_check).toBe('STOP - pressure test overdue'); expect(r.release_status).toBe('HOLD')
    expect((await one(db, 'select description from nonconformances where fill_id=$1', [r.id])).description).toBe('STOP - pressure test overdue')
  })
  it('acetylene is filled by weight against the stamped limit', async () => {
    const a = await register('Acetylene cylinder', { vol: 40, last: await day(-24 * 30), tare: 20, maxNet: 7 })
    const good = await fill(a.id, { filler_id: staff.CD, checker_id: staff.AB, gross_weight_kg: 26.5, ...ok })
    expect(good).toMatchObject({ weight_check: 'Pass', release_status: 'RELEASE OK' }); expect(Number(good.net_gas_kg)).toBe(6.5)
    expect(good.target_pressure_bar).toBeNull()
    const over = await fill(a.id, { filler_id: staff.CD, checker_id: staff.AB, gross_weight_kg: 28, ...ok })
    expect(over).toMatchObject({ weight_check: 'FAIL - over limit', release_status: 'HOLD' })
  })
  it('purity is checked only when a spec exists', async () => {
    expect((await fill(med.id, { ...base(), purity_pct: 80 })).purity_check).toBeNull()
    await db.query("update cylinder_types set min_purity_pct = 99.5 where name = 'Medical gas cylinder'")
    expect((await fill(med.id, { ...base(), purity_pct: 99.7 })).purity_check).toBe('Pass')
    const bad = await fill(med.id, { ...base(), purity_pct: 99.0 })
    expect(bad).toMatchObject({ purity_check: 'FAIL', release_status: 'HOLD' })
  })
  it('the client cannot choose its own verdict', async () => {
    const r = await fill(med.id, { ...base(), insp_body: 'no', release_status: 'RELEASE OK', personnel_check: 'OK' })
    expect(r.release_status).toBe('HOLD')
  })
})

describe('records are append-only and audited', () => {
  it('fills, events and movements cannot be edited or deleted', async () => {
    const c = await register('Medical gas cylinder', { last: await day(-400) })
    const f = await fill(c.id, { ambient_temp_c: 25 })
    await expect(db.query("update fills set batch_lot='x' where id=$1", [f.id])).rejects.toThrow(/cannot be changed/)
    await expect(db.query('delete from fills where id=$1', [f.id])).rejects.toThrow(/cannot be changed/)
    await expect(db.query('delete from cylinder_events where cylinder_id=$1', [c.id])).rejects.toThrow(/cannot be changed/)
    await db.query("insert into movements (cylinder_id,kind,party,handled_by) values ($1,'delivered','X',$2)", [c.id, staff.AB])
    await expect(db.query("update movements set party='Y' where cylinder_id=$1", [c.id])).rejects.toThrow(/cannot be changed/)
    await expect(db.query('delete from audit_log')).rejects.toThrow(/cannot be changed/)
  })
  it('changes are written to the audit log', async () => {
    const c = await register('Medical gas cylinder', { last: await day(-400) })
    await db.query("update cylinders set owner = 'Someone else' where id=$1", [c.id])
    const a = await db.query<any>("select action from audit_log where table_name='cylinders' and row_id=$1 order by id", [c.id])
    expect(a.rows.map((r) => r.action)).toEqual(['INSERT', 'UPDATE'])
  })
})

describe('movements and the needs-action list', () => {
  it('shows location and flags a delivery with no released fill', async () => {
    const c = await register('Medical gas cylinder', { last: await day(-400) })
    await db.query("insert into movements (cylinder_id,kind,party,handled_by) values ($1,'delivered','Victoria Hospital',$2)", [c.id, staff.AB])
    expect((await one(db, 'select location from cylinder_status_v where id=$1', [c.id])).location).toMatch(/^At Victoria Hospital since \d{4}-\d{2}-\d{2}$/)
    const a = await one(db, "select detail from actions_v where tag_id=$1 and severity='Check'", [c.tag])
    expect(a.detail).toBe('Delivered to Victoria Hospital with no released fill on record')
    await fill(c.id, { ambient_temp_c: 25, filler_id: staff.AB, checker_id: staff.CD, actual_pressure_bar: 141.8, ...ok })
    expect((await db.query("select 1 from actions_v where tag_id=$1 and severity='Check'", [c.tag])).rows.length).toBe(0)
  })
  it('lists overdue tests, due-soon, quarantine, open NCs, equipment and training', async () => {
    const sev = (await db.query<any>('select distinct severity from actions_v')).rows.map((r) => r.severity)
    for (const s of ['Overdue', 'Open NC', 'Calibration', 'Training']) expect(sev).toContain(s)
  })
})

describe('row level security', () => {
  const uid: Record<string, string> = {}
  const as = async (role: string, user?: string) => {
    await db.exec('reset role')
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ''])
    await db.exec(`set role ${role}`)
  }
  beforeAll(async () => {
    for (const [name, r] of [['viewer', 'viewer'], ['staff', 'staff'], ['sup', 'supervisor'], ['admin', 'admin'], ['nobody', null]] as const) {
      uid[name] = (await one(db, 'insert into auth.users (email) values ($1) returning id', [name + '@x.test'])).id
      if (r) await db.query('insert into staff (user_id, staff_code, full_name, role) values ($1,$2,$3,$4)', [uid[name], name.toUpperCase().slice(0, 4) + 'X', name, r])
    }
  })
  it('anonymous users get nothing', async () => {
    await as('anon'); await expect(db.query('select * from cylinders')).rejects.toThrow(/permission denied/)
  })
  it('a signed-in user with no staff record sees nothing', async () => {
    await as('authenticated', uid.nobody); expect((await db.query('select * from cylinders')).rows.length).toBe(0)
  })
  it('viewers read but cannot write', async () => {
    await as('authenticated', uid.viewer)
    expect((await db.query('select * from cylinders')).rows.length).toBeGreaterThan(0)
    await expect(db.query("insert into movements (cylinder_id,kind,party,handled_by) select id,'received','X',(select id from staff limit 1) from cylinders limit 1")).rejects.toThrow(/row-level security/)
  })
  it('staff can register and scan but cannot change reference data or read the audit log', async () => {
    await as('authenticated', uid.staff)
    const t = tags[190]
    const id = (await one(db, 'select register_cylinder($1,$2,10,null,$3,null,null) id', [t, typeId['Medical gas cylinder'], '2024-01-01'])).id
    expect(id).toBeTruthy()
    expect((await one(db, 'select check_cylinder($1) r', [t])).r.found).toBe(true)
    await expect(db.query("update cylinder_types set test_period_years = 1")).resolves.toMatchObject({ affectedRows: 0 })
    await expect(db.query("insert into cylinder_types (name,gas,min_working_pressure_bar,max_working_pressure_bar,test_period_years,fill_basis) values ('x','y',1,2,1,'pressure')")).rejects.toThrow(/row-level security/)
    expect((await db.query('select * from audit_log')).rows.length).toBe(0)
  })
  it('only supervisors and admins close nonconformances; admins read the audit log', async () => {
    await as('authenticated', uid.staff)
    expect((await db.query("update nonconformances set status='closed'")).affectedRows).toBe(0)
    await as('authenticated', uid.sup)
    const r = await db.query<any>("update nonconformances set status='closed' where status='open' returning closed_on")
    expect(r.rows.length).toBeGreaterThan(0); expect(r.rows[0].closed_on).toBeTruthy()
    await as('authenticated', uid.admin)
    expect((await db.query('select * from audit_log')).rows.length).toBeGreaterThan(0)
    await db.exec('reset role')
  })
})
