import { CircleAlert } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

const MARGIN = 16

/**
 * A button with a floating panel. The browser's own popover closes it on Escape or a click
 * outside, and draws it above panes that would clip it.
 */
export function Popover({
  label,
  button,
  className,
  width,
  openOnHover = false,
  children,
}: {
  label: string
  button: ReactNode
  className: string
  /** In pixels; narrower on small screens. */
  width: number
  openOnHover?: boolean
  children: ReactNode
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  /** Opened by the mouse passing over: a click then keeps it open instead of closing it. */
  const isPeek = useRef(false)

  const hide = () => panel.current?.hidePopover?.()
  const endPeek = (next: EventTarget | null) => {
    if (!isPeek.current) return
    if (next instanceof Node && (panel.current?.contains(next) || trigger.current?.contains(next))) {
      return
    }
    hide()
  }

  useEffect(() => {
    // The panel does not move with the page, so it closes when the page scrolls.
    const onScroll = (e: Event) => {
      if (!(e.target instanceof Node && panel.current?.contains(e.target))) {
        panel.current?.hidePopover?.()
      }
    }
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  }, [])

  const place = () => {
    const box = trigger.current?.getBoundingClientRect()
    if (!box || !panel.current) return
    const { style } = panel.current
    const fitted = Math.min(width, window.innerWidth - 2 * MARGIN)
    const left = Math.min(Math.max(box.left, MARGIN), window.innerWidth - fitted - MARGIN)
    const below = window.innerHeight - box.bottom
    const goesUp = below < 240 && box.top > below
    style.width = `${fitted}px`
    style.left = `${left}px`
    style.top = goesUp ? 'auto' : `${box.bottom}px`
    style.bottom = goesUp ? `${window.innerHeight - box.top}px` : 'auto'
    style.maxHeight = `${(goesUp ? box.top : below) - MARGIN}px`
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        popoverTarget={id}
        className={className}
        onPointerEnter={(e) => {
          if (!openOnHover || e.pointerType !== 'mouse') return
          if (panel.current?.matches(':popover-open')) return
          isPeek.current = true
          panel.current?.showPopover?.()
        }}
        onPointerLeave={(e) => endPeek(e.relatedTarget)}
        onClick={(e) => {
          if (isPeek.current) e.preventDefault()
          isPeek.current = false
        }}
      >
        {button}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        onBeforeToggle={(e) => {
          if (e.newState === 'open') place()
          else isPeek.current = false
        }}
        onPointerLeave={(e) => endPeek(e.relatedTarget)}
        onClick={(e) => {
          if (e.target instanceof Element && e.target.closest('a')) hide()
        }}
        className="fixed inset-auto overflow-y-auto rounded-xl border border-line bg-card text-ink shadow-lg"
      >
        {children}
      </div>
    </>
  )
}

/** The small (!) beside a setting that says what it does. Keep it outside `<label>`. */
export function InfoTip({ about, children }: { about: string; children: ReactNode }) {
  return (
    <Popover
      label={`Giải thích: ${about}`}
      width={320}
      openOnHover
      className="-my-3 inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:text-accent-ink"
      button={<CircleAlert size={16} aria-hidden />}
    >
      <div className="space-y-2 p-4 text-sm font-normal">{children}</div>
    </Popover>
  )
}
