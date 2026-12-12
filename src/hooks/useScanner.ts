'use client'
import { useEffect, useRef } from 'react'
import { normaliseScan } from '@/lib/validation'

/**
 * Keyboard-wedge barcode scanners type the code very fast and finish with Enter.
 * This listens on the whole page, so a scan works even when no input is focused.
 * Slow human typing is ignored. When a text field is focused, that field handles the scan itself.
 */
export function useScanner(onScan: (tag: string) => void, opts: { maxGapMs?: number; minLength?: number } = {}) {
  const { maxGapMs = 40, minLength = 8 } = opts
  const handler = useRef(onScan)
  handler.current = onScan

  useEffect(() => {
    let buf = ''
    let last = 0
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      const now = performance.now()
      if (now - last > maxGapMs) buf = ''
      last = now
      if (e.key === 'Enter' || e.key === 'Tab') {
        const code = normaliseScan(buf)
        buf = ''
        if (code.length >= minLength) { e.preventDefault(); handler.current(code) }
        return
      }
      if (e.key.length === 1) buf += e.key
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [maxGapMs, minLength])
}
