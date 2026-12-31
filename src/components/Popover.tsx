import { CircleAlert } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'

const MARGIN = 16

/**
 * A button with a floating panel, which closes on Escape, a press outside or a scroll. The
 * browser's `popover` attribute is not used: iOS before 17 ignores it and shows every panel.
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
  /** `peek`: opened by the mouse passing over. A click then keeps it open instead of closing it. */
  const [state, setState] = useState<'closed' | 'peek' | 'open'>('closed')
  const isShown = state !== 'closed'

  const holds = (target: EventTarget | null) =>
    target instanceof Node &&
    Boolean(panel.current?.contains(target) || trigger.current?.contains(target))
  const endPeek = (next: EventTarget | null) => {
    if (state === 'peek' && !holds(next)) setState('closed')
  }

  useLayoutEffect(() => {
    if (!isShown) return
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
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [isShown, width])

  useEffect(() => {
    // The panel sits at the end of the page, so the keyboard is taken to it.
    if (state === 'open') panel.current?.focus({ preventScroll: true })
  }, [state])

  useEffect(() => {
    if (!isShown) return
    const isInside = (target: EventTarget | null) =>
      target instanceof Node && Boolean(panel.current?.contains(target))
    const onPress = (e: Event) => {
      const onTrigger = e.target instanceof Node && trigger.current?.contains(e.target)
      if (!onTrigger && !isInside(e.target)) setState('closed')
    }
    // The panel does not move with the page, so it closes when the page scrolls.
    const onScroll = (e: Event) => {
      if (!isInside(e.target)) setState('closed')
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Only the panel closes, not the pane or dialog it was opened from.
      e.stopPropagation()
      e.preventDefault()
      if (isInside(document.activeElement)) trigger.current?.focus()
      setState('closed')
    }
    document.addEventListener('pointerdown', onPress, true)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onPress, true)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [isShown])

  /** Tabbing past either end goes on from the button. */
  const onTab = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const links = [...(panel.current?.querySelectorAll<HTMLElement>('a[href], button') ?? [])]
    const focused = document.activeElement
    const leaves = e.shiftKey
      ? focused === panel.current || focused === links[0]
      : !links.length || focused === links.at(-1)
    if (!leaves) return
    if (e.shiftKey) e.preventDefault()
    trigger.current?.focus()
    setState('closed')
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-expanded={isShown}
        aria-controls={isShown ? id : undefined}
        className={className}
        onPointerEnter={(e) => {
          if (openOnHover && e.pointerType === 'mouse' && !isShown) setState('peek')
        }}
        onPointerLeave={(e) => endPeek(e.relatedTarget)}
        onClick={() => setState(state === 'open' ? 'closed' : 'open')}
      >
        {button}
      </button>
      {isShown &&
        createPortal(
          <div
            ref={panel}
            id={id}
            tabIndex={-1}
            onKeyDown={onTab}
            onPointerLeave={(e) => endPeek(e.relatedTarget)}
            onClick={(e) => {
              if (e.target instanceof Element && e.target.closest('a')) setState('closed')
            }}
            className="fixed z-50 overflow-y-auto rounded-xl border border-line bg-card text-ink shadow-lg outline-none"
          >
            {children}
          </div>,
          document.body,
        )}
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
