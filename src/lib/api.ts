import { supabase } from './supabase/client'
import { normaliseScan, tagIdProblem, type Level } from './validation'

export interface CylinderInfo {
  id: string
  tag_id: string
  type_name: string
  gas: string
  fill_basis: 'pressure' | 'weight'
  status: 'in_service' | 'quarantine' | 'out_for_test' | 'condemned'
  water_volume_l: number | null
  last_test_on: string | null
  next_test_due: string | null
  test_status: 'No test date' | 'Overdue' | 'Due soon' | 'OK'
  location: string
  owner: string | null
  serial_no: string | null
}

export interface CheckResult {
  tag_id: string
  found: boolean
  valid_format: boolean
  level: Level
  verdict: string
  cylinder?: CylinderInfo
}

/**
 * Scan check. The tag is cleaned and format-checked on the device first (instant feedback, works offline),
 * then the database makes the authoritative decision.
 */
export async function checkCylinder(raw: string): Promise<CheckResult> {
  const tag = normaliseScan(raw)
  const problem = tagIdProblem(tag)
  if (problem) return { tag_id: tag, found: false, valid_format: false, level: 'stop', verdict: `STOP - ${problem}` }
  const { data, error } = await supabase().rpc('check_cylinder', { p_tag: tag })
  if (error) throw new Error(error.message)
  return data as CheckResult
}

export async function currentStaff() {
  const { data: { session } } = await supabase().auth.getSession()
  if (!session) return null
  const { data, error } = await supabase().from('staff').select('staff_code, full_name, role').eq('user_id', session.user.id).maybeSingle()
  if (error) throw new Error(error.message)
  return { session, staff: data as { staff_code: string; full_name: string; role: string } | null }
}
