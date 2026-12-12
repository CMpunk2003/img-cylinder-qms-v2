'use client'
import { useEffect, useRef, useState } from 'react'

/**
 * Always-ready text field. A USB or Bluetooth scanner types the tag and presses Enter; people can type too.
 * Focus returns here after each scan so the next scan needs no tap.
 */
export default function ScanInput({ onScan, busy, focusSignal }: { onScan: (raw: string) => void; busy: boolean; focusSignal: number }) {
  const ref = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState('')
  useEffect(() => { ref.current?.focus() }, [focusSignal])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!value.trim() || busy) return
    onScan(value)
    setValue('')
    ref.current?.focus()
  }

  return (
    <form onSubmit={submit}>
      <label htmlFor="scan">Scan a tag, or type the ID</label>
      <div className="row">
        <input id="scan" ref={ref} value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" autoCapitalize="characters"
               autoCorrect="off" spellCheck={false} enterKeyHint="go" placeholder="IMG-000000-0" style={{ flex: '3 1 180px' }} />
        <button className="btn" type="submit" disabled={busy || !value.trim()} style={{ flex: '1 1 90px' }}>Check</button>
      </div>
    </form>
  )
}
