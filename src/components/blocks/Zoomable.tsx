import { Maximize2, Minus, Plus, X } from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'
import { iconButtonClass } from '../ui'

const MIN = 0.5
const MAX = 5
const clamp = (n: number) => Math.min(MAX, Math.max(MIN, n))

/** Shows sanitized SVG and opens it full screen with pinch and button zoom. */
export function Zoomable({ html, alt }: { html: string; alt: string }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [zoom, setZoom] = useState(1)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const distance = () => {
    const [a, b] = [...pointers.current.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  const track = (event: PointerEvent) => {
    if (!pointers.current.has(event.pointerId) && event.type !== 'pointerdown') return
    const before = distance()
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const after = distance()
    if (before && after) setZoom((z) => clamp((z * after) / before))
  }
  const release = (event: PointerEvent) => void pointers.current.delete(event.pointerId)

  return (
    <div className="relative">
      <div
        role="img"
        aria-label={alt}
        className="flex justify-center overflow-x-auto [&>svg]:h-auto [&>svg]:max-w-full"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      <div className="mt-2 flex justify-end">
        <button
          type="button"
          aria-label="Phóng to hình"
          className={iconButtonClass}
          onClick={() => {
            setZoom(1)
            dialog.current?.showModal()
          }}
        >
          <Maximize2 size={18} aria-hidden />
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-label={alt}
        className="m-0 h-dvh max-h-none w-screen max-w-none bg-card text-ink open:flex open:flex-col"
      >
        <div className="flex justify-end gap-1 border-b border-line p-2">
          <button
            type="button"
            aria-label="Thu nhỏ"
            className={iconButtonClass}
            onClick={() => setZoom((z) => clamp(z / 1.4))}
          >
            <Minus size={20} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Phóng to"
            className={iconButtonClass}
            onClick={() => setZoom((z) => clamp(z * 1.4))}
          >
            <Plus size={20} aria-hidden />
          </button>
          <button
            type="button"
            aria-label="Đóng"
            className={iconButtonClass}
            onClick={() => dialog.current?.close()}
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        <div
          className="flex-1 touch-pan-x touch-pan-y overflow-auto p-4"
          onPointerDown={track}
          onPointerMove={track}
          onPointerUp={release}
          onPointerCancel={release}
        >
          <div
            aria-hidden
            className="mx-auto [&>svg]:h-auto [&>svg]:w-full [&>svg]:max-w-none!"
            style={{ width: `${zoom * 100}%` }}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </dialog>
    </div>
  )
}
