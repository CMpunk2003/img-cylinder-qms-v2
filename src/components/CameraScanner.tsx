'use client'
import { useEffect, useRef, useState } from 'react'

/**
 * Live camera scanning. Uses the browser's built-in BarcodeDetector when available (Chrome on Android),
 * otherwise the ZXing library (iPhone Safari and others). Needs HTTPS and camera permission.
 */
export default function CameraScanner({ onScan, onClose }: { onScan: (raw: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [msg, setMsg] = useState('Starting the camera…')

  useEffect(() => {
    let stopped = false
    let raf = 0
    let stream: MediaStream | null = null
    let controls: { stop(): void } | null = null
    const found = (text: string) => { if (stopped) return; stopped = true; onScan(text); onClose() }

    async function start() {
      const el = video.current
      if (!el || !navigator.mediaDevices?.getUserMedia) { setMsg('This browser cannot use the camera here. Type the ID or use a scanner.'); return }
      try {
        const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => { detect(v: HTMLVideoElement): Promise<{ rawValue: string }[]> } }).BarcodeDetector
        if (BD) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
          el.srcObject = stream
          await el.play()
          const detector = new BD({ formats: ['qr_code', 'data_matrix', 'code_128'] })
          const tick = async () => {
            if (stopped) return
            try { const r = await detector.detect(el); if (r[0]) return found(r[0].rawValue) } catch { /* keep trying */ }
            raf = requestAnimationFrame(tick)
          }
          setMsg('Point the camera at the tag.')
          tick()
        } else {
          const { BrowserQRCodeReader } = await import('@zxing/browser')
          const reader = new BrowserQRCodeReader()
          setMsg('Point the camera at the tag.')
          controls = await reader.decodeFromVideoDevice(undefined, el, (res) => { if (res) found(res.getText()) })
        }
      } catch {
        setMsg('The camera is blocked or unavailable. Allow camera access in the browser settings, or type the ID.')
      }
    }
    start()
    return () => {
      stopped = true
      cancelAnimationFrame(raf)
      controls?.stop()
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onScan, onClose])

  return (
    <div className="card">
      <video ref={video} className="cam" playsInline muted />
      <p className="note" role="status">{msg}</p>
      <button className="btn alt" onClick={onClose}>Close camera</button>
    </div>
  )
}
