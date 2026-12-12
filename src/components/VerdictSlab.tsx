import type { Level } from '@/lib/validation'

/** The big go / no-go banner. "STOP - pressure test overdue" becomes headline STOP and reason "pressure test overdue". */
export default function VerdictSlab({ level, verdict }: { level: Level; verdict: string }) {
  const [head, ...rest] = verdict.split(' - ')
  const reason = rest.join(' - ')
  const headline = level === 'ok' ? 'OK TO FILL' : head
  return (
    <div className={`slab ${level}`} role="status" aria-live="polite">
      <b>{headline}</b>
      {reason && <span>{reason.charAt(0).toUpperCase() + reason.slice(1)}</span>}
    </div>
  )
}
