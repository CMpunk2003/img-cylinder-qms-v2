/** ISO date helpers (YYYY-MM-DD) that avoid time zone drift. addMonths clamps to month end like Postgres. */
const pad = (n: number) => String(n).padStart(2, '0')

export function parseIso(d: string): { y: number; m: number; d: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d)
  if (!m) throw new Error(`Bad date: ${d}`)
  return { y: +m[1], m: +m[2], d: +m[3] }
}

export function addMonths(iso: string, months: number): string {
  const { y, m, d } = parseIso(iso)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12 + 12) % 12
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate()
  return `${ny}-${pad(nm + 1)}-${pad(Math.min(d, last))}`
}

export function addYears(iso: string, years: number): string {
  return addMonths(iso, years * 12)
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = parseIso(fromIso), b = parseIso(toIso)
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000)
}

/** Today's date in Seychelles (UTC+4), matching local_today() in the database. */
export function localToday(now: Date = new Date()): string {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Indian/Mahe', year: 'numeric', month: '2-digit', day: '2-digit' })
  return fmt.format(now)
}
