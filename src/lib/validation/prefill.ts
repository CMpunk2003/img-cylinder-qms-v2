import { addMonths, daysBetween } from './dates'

export type CylinderStatus = 'in_service' | 'quarantine' | 'out_for_test' | 'condemned'
export type DueStatus = 'No date' | 'Overdue' | 'Due soon' | 'OK'
export type Level = 'stop' | 'check' | 'ok'

/** Training / calibration style due date: last + interval months. Mirrors due_status() in SQL. */
export function dueStatus(last: string | null, months: number | null, today: string, warnDays: number): DueStatus {
  if (!last || months == null) return 'No date'
  const due = addMonths(last, months)
  if (due < today) return 'Overdue'
  if (daysBetween(today, due) <= warnDays) return 'Due soon'
  return 'OK'
}

/** Pressure test status from the next due date. Mirrors test_status() in SQL. */
export function testStatus(nextDue: string | null, today: string, warnDays: number): 'No test date' | 'Overdue' | 'Due soon' | 'OK' {
  if (!nextDue) return 'No test date'
  if (nextDue < today) return 'Overdue'
  if (daysBetween(today, nextDue) <= warnDays) return 'Due soon'
  return 'OK'
}

export interface PrefillInput {
  status: CylinderStatus
  nextDue: string | null
  on: string
  warnDays: number
}

/** The go / no-go verdict shown when a tag is scanned. Mirrors prefill_verdict() in SQL. */
export function prefillVerdict({ status, nextDue, on, warnDays }: PrefillInput): string {
  if (status === 'quarantine' || status === 'out_for_test' || status === 'condemned') {
    return `STOP - status: ${status.replace(/_/g, ' ')}`
  }
  if (nextDue && nextDue < on) return 'STOP - pressure test overdue'
  if (!nextDue) return 'CHECK - no test or manufacture date'
  if (daysBetween(on, nextDue) <= warnDays) return `OK - test due within ${warnDays} days`
  return 'OK'
}

export function verdictLevel(verdict: string): Level {
  if (verdict.startsWith('STOP')) return 'stop'
  if (verdict.startsWith('CHECK')) return 'check'
  return 'ok'
}

/** Target fill pressure corrected from the reference temperature to the ambient temperature (bar). */
export function targetFillPressure(minWorkingBar: number, ambientC: number, refTempC = 15): number {
  return (minWorkingBar * (ambientC + 273.15)) / (refTempC + 273.15)
}
