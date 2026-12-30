import { ChevronLeft, ChevronRight, Flag, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { scoreDeck, type AttemptResult, type SelfRating } from '../../lib/grading/score'
import { playSound } from '../../lib/sound'
import type { FlashcardDeckBlock } from '../../schemas'
import { CoverArt } from '../Art'
import { Markdown } from '../Markdown'
import { SpeakButton } from '../SpeakButton'
import { Badge, Button } from '../ui'
import { ExerciseFrame } from './ExerciseFrame'
import type { BlockProps } from './types'

const ratings = [
  { value: 'again', label: 'Quên', tone: 'warn' },
  { value: 'hard', label: 'Khó', tone: 'warn' },
  { value: 'good', label: 'Nhớ', tone: 'good' },
  { value: 'easy', label: 'Dễ', tone: 'good' },
] as const

/** Pixels before a press counts as a drag, and before a drag turns the page. */
const DRAG_START = 8
const DRAG_TURN = 70
const FLY_MS = 180

type Marks = Record<string, SelfRating>
const sameMarks = (a: Marks, b: Marks) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([id, mark]) => b[id] === mark)

/**
 * Cards are browsed freely; marks are only labels on them. Reaching the end records an attempt from
 * the marked cards, and again only when the marks have changed since.
 */
export function FlashcardDeck({
  block,
  classroomContext,
  onAttempt,
  previousScore,
}: BlockProps<FlashcardDeckBlock>) {
  const { cards } = block
  const allIds = cards.map((c) => c.id)
  const [order, setOrder] = useState(allIds)
  const [index, setIndex] = useState(0)
  /** Where the visible card came from, for its entrance. */
  const [direction, setDirection] = useState<'next' | 'prev'>()
  const [keepFocus, setKeepFocus] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const [marks, setMarks] = useState<Marks>({})
  const [recorded, setRecorded] = useState<Marks>({})
  const [result, setResult] = useState<AttemptResult>()
  const card = cards.find((c) => c.id === order[index])
  const toReview = allIds.filter((id) => marks[id] === 'again' || marks[id] === 'hard')

  const go = (to: 'next' | 'prev') => {
    const target = to === 'next' ? index + 1 : index - 1
    if (target < 0 || target > order.length) return
    playSound('turn')
    setKeepFocus(Boolean(document.activeElement?.closest('[data-flashcard]')))
    setDirection(to)
    setIndex(target)
    setFlipped(false)
    setResult(undefined)
    if (target < order.length || !Object.keys(marks).length) return
    const finished = scoreDeck(marks)
    setResult(finished)
    if (sameMarks(marks, recorded)) return
    setRecorded(marks)
    onAttempt?.(finished)
  }
  const start = (ids: string[]) => {
    setOrder(ids)
    setIndex(0)
    setDirection(undefined)
    setFlipped(false)
    setResult(undefined)
  }
  const mark = (rating: SelfRating) => {
    if (!card) return
    playSound('mark')
    const { [card.id]: old, ...others } = marks
    setMarks(old === rating ? others : { ...others, [card.id]: rating })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const rating = ratings[Number(event.key) - 1]
    if (event.key === 'ArrowRight') go('next')
    else if (event.key === 'ArrowLeft') go('prev')
    else if (rating) mark(rating.value)
    else return
    event.preventDefault()
  }
  const marked = card && ratings.find((r) => r.value === marks[card.id])

  return (
    <ExerciseFrame
      type="flashcard_deck"
      title={block.title}
      previousScore={previousScore}
      result={result}
      onRetry={() => {
        setMarks({})
        setRecorded({})
        start(allIds)
      }}
    >
      {card ? (
        <div onKeyDown={onKeyDown} className="space-y-4">
          <div className="flex min-h-6 items-center justify-between gap-2 text-sm text-muted">
            <span className="tabular-nums">
              Thẻ {index + 1}/{order.length}
            </span>
            {marked && <Badge tone={marked.tone}>{marked.label}</Badge>}
          </div>
          <div className="relative">
            {/* The edge of the next card. */}
            {index < order.length - 1 && (
              <div
                aria-hidden
                className="absolute inset-x-4 -bottom-2 h-10 rounded-b-[18px] border border-line bg-soft"
              />
            )}
            <Swipeable
              key={`${order.length}-${index}`}
              direction={direction}
              canGoBack={index > 0}
              onSwipe={go}
            >
              <button
                type="button"
                data-flashcard
                autoFocus={keepFocus}
                onClick={() => {
                  playSound('flip')
                  setFlipped(!flipped)
                }}
                aria-label={flipped ? `Mặt sau: ${card.back}` : `Mặt trước: ${card.front}. Bấm để lật`}
                className={`flip-card grid min-h-64 w-full rounded-2xl select-none ${flipped ? 'is-flipped' : ''}`}
              >
                <span className="col-start-1 row-start-1 flex flex-col overflow-hidden panel text-center">
                  <CoverArt index={index} className="h-12" />
                  <span className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-8">
                    <span className="text-2xl font-semibold">
                      <Markdown inline>{card.front}</Markdown>
                    </span>
                    {card.front_sub && <span className="text-muted">{card.front_sub}</span>}
                  </span>
                </span>
                <span className="col-start-1 row-start-1 flex [transform:rotateY(180deg)] flex-col items-center justify-center gap-3 rounded-2xl border border-accent bg-accent-soft px-6 py-12 text-center shadow-sm">
                  <span className="text-xl font-medium">
                    <Markdown inline>{card.back}</Markdown>
                  </span>
                  {card.example && (
                    <span className="text-sm italic">
                      <Markdown inline>{card.example}</Markdown>
                    </span>
                  )}
                </span>
              </button>
              <div className="absolute top-1 right-1 rounded-lg bg-card">
                <SpeakButton
                  key={card.id}
                  text={flipped && card.example ? card.example : card.front}
                  lang={card.tts_lang ?? classroomContext.targetLang}
                />
              </div>
            </Swipeable>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Button
              variant="secondary"
              aria-label="Thẻ trước"
              disabled={index === 0}
              className="px-3!"
              onClick={() => go('prev')}
            >
              <ChevronLeft size={20} aria-hidden />
            </Button>
            <div
              role="group"
              aria-label="Đánh dấu thẻ này"
              className="grid min-w-0 flex-1 grid-cols-4 gap-1.5"
            >
              {ratings.map(({ value, label }, i) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={marks[card.id] === value}
                  onClick={() => mark(value)}
                  className="inline-flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg text-sm text-muted hover:bg-soft aria-pressed:bg-accent-soft aria-pressed:font-medium aria-pressed:text-accent-ink"
                >
                  {label}
                  <kbd aria-hidden className="hidden font-sans text-xs md:inline">
                    {i + 1}
                  </kbd>
                </button>
              ))}
            </div>
            <Button
              variant="secondary"
              aria-label={index === order.length - 1 ? 'Kết thúc bộ thẻ' : 'Thẻ sau'}
              className="px-3!"
              onClick={() => go('next')}
            >
              {index === order.length - 1 ? (
                <Flag size={20} aria-hidden />
              ) : (
                <ChevronRight size={20} aria-hidden />
              )}
            </Button>
          </div>
          <p className="text-center text-sm text-muted">
            Bấm thẻ để lật, kéo sang hai bên để chuyển thẻ
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="font-medium">Bạn đã xem hết {order.length} thẻ.</p>
          <dl className="grid grid-cols-4 gap-2 text-center">
            {ratings.map(({ value, label }) => (
              <div key={value} className="flex flex-col-reverse rounded-lg bg-soft p-2">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">
                  {allIds.filter((id) => marks[id] === value).length}
                </dd>
              </div>
            ))}
          </dl>
          {!result && (
            <p className="text-sm text-muted">
              Bạn chưa đánh dấu thẻ nào nên lượt này không ghi điểm.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {toReview.length > 0 && (
              <Button onClick={() => start(toReview)}>
                <RotateCcw size={16} aria-hidden />
                Ôn lại {toReview.length} thẻ Quên và Khó
              </Button>
            )}
            <Button variant="secondary" onClick={() => go('prev')}>
              <ChevronLeft size={16} aria-hidden />
              Về thẻ cuối
            </Button>
            {!result && (
              <Button variant="secondary" onClick={() => start(allIds)}>
                Xem lại từ đầu
              </Button>
            )}
          </div>
        </div>
      )}
    </ExerciseFrame>
  )
}

/** Follows the finger or mouse sideways and flies off when let go far enough. */
function Swipeable({
  direction,
  canGoBack,
  onSwipe,
  children,
}: {
  direction?: 'next' | 'prev'
  canGoBack: boolean
  onSwipe: (to: 'next' | 'prev') => void
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; x: number; dx: number; moved: boolean }>(undefined)
  /** The click that ends a drag must not flip the card. */
  const swallowClick = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const move = (dx: number, animated: boolean) => {
    if (!box.current) return
    box.current.style.transition = animated ? `transform ${FLY_MS}ms ease-out` : 'none'
    box.current.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 40}deg)` : ''
  }
  const onPointerDown = (e: PointerEvent) => {
    swallowClick.current = false
    if (e.button !== 0 || timer.current) return
    drag.current = { pointer: e.pointerId, x: e.clientX, dx: 0, moved: false }
  }
  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current
    if (d?.pointer !== e.pointerId) return
    const dx = e.clientX - d.x
    if (!d.moved) {
      if (Math.abs(dx) < DRAG_START) return
      d.moved = true
      box.current?.setPointerCapture?.(e.pointerId)
    }
    // The first card has nothing before it, so it barely gives way.
    d.dx = dx > 0 && !canGoBack ? dx / 6 : dx
    move(d.dx, false)
  }
  const end = (e: PointerEvent, isCancelled: boolean) => {
    const d = drag.current
    if (d?.pointer !== e.pointerId) return
    drag.current = undefined
    if (!d.moved) return
    swallowClick.current = !isCancelled
    const to = d.dx < 0 ? 'next' : 'prev'
    if (isCancelled || Math.abs(d.dx) < DRAG_TURN || (to === 'prev' && !canGoBack)) {
      return move(0, true)
    }
    move(Math.sign(d.dx) * (box.current?.offsetWidth ?? 0) * 1.2, true)
    timer.current = setTimeout(() => onSwipe(to), FLY_MS)
  }

  return (
    <div
      className={`relative [perspective:1000px] ${direction ? `card-from-${direction}` : ''}`}
    >
      <div
        ref={box}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => end(e, false)}
        onPointerCancel={(e) => end(e, true)}
        onClickCapture={(e) => {
          if (!swallowClick.current) return
          swallowClick.current = false
          e.stopPropagation()
          e.preventDefault()
        }}
        className="relative touch-pan-y [perspective:1000px]"
      >
        {children}
      </div>
    </div>
  )
}
