import { Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toLatex } from '../../lib/grading/math'
import { Markdown } from '../Markdown'
import { Button, ErrorNote, iconButtonClass } from '../ui'

export interface Range {
  min: number
  max: number
  step: number
  default: number
}

/** Four digits are enough to read; `than` asks for more when they would hide a difference. */
export function short(value: number, than?: number): string {
  const text = String(Number(value.toPrecision(4)))
  return than !== undefined && value !== than && Number(text) === than
    ? String(Number(value.toPrecision(12)))
    : text
}

/** `x - 2`, `x + 1` or `x`. */
export const minus = (name: string, value: number) =>
  value === 0 ? name : `${name} ${value < 0 ? '+' : '-'} ${short(Math.abs(value))}`

/** An expression in dollars for Markdown, or as code if it cannot be typeset. */
export function formula(expr: string, name?: string): string {
  const latex = toLatex(expr)
  if (!latex) return `${name ? `$${name}$ = ` : ''}\`${expr}\``
  return name ? `$${name} = ${latex}$` : `$${latex}$`
}

/** A slider with buttons for single steps, which fingers cannot do on a narrow track. */
export function LabSlider({
  name,
  range: { min, max, step },
  value,
  onChange,
}: {
  name: string
  range: Range
  value: number
  onChange: (value: number) => void
}) {
  const move = (by: number) => {
    const next = min + Math.round((value - min) / step + by) * step
    onChange(Number(Math.min(max, Math.max(min, next)).toFixed(10)))
  }
  return (
    <div className="flex items-center gap-1 text-sm">
      <span className="w-20 shrink-0 font-medium tabular-nums">
        {name} = {short(value)}
      </span>
      <button
        type="button"
        aria-label={`Giảm ${name}`}
        className={iconButtonClass}
        disabled={value <= min}
        onClick={() => move(-1)}
      >
        <Minus size={18} aria-hidden />
      </button>
      <input
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 min-w-0 flex-1 accent-accent"
      />
      <button
        type="button"
        aria-label={`Tăng ${name}`}
        className={iconButtonClass}
        disabled={value >= max}
        onClick={() => move(1)}
      >
        <Plus size={18} aria-hidden />
      </button>
    </div>
  )
}

const READ_AFTER_MS = 700

/** Tells screen readers the state once the learner stops moving a slider, not at every step. */
function Announce({ text }: { text: string }) {
  const [said, setSaid] = useState('')
  const first = useRef(text)
  useEffect(() => {
    if (text === first.current) return
    first.current = ''
    const timer = setTimeout(() => setSaid(text), READ_AFTER_MS)
    return () => clearTimeout(timer)
  }, [text])
  return (
    <p aria-live="polite" className="sr-only">
      {said}
    </p>
  )
}

/** What the points tried say about the learner's choice, in words and not only in color. */
export function Status({ text, bad }: { text: string; bad: boolean }) {
  return (
    <>
      <p className={`mt-3 rounded-lg p-3 text-sm ${bad ? 'bg-bad-soft text-bad-ink' : 'bg-soft'}`}>{text}</p>
      <Announce text={text} />
    </>
  )
}

export const NOTHING_FOUND = 'Đây chưa phải chứng minh.'

export function UnreadableExpression({ error }: { error: string }) {
  return <ErrorNote>Không đọc được biểu thức của mô hình. {error}</ErrorNote>
}

/** The lesson says one thing and the numbers another. The learner should know which to doubt. */
export function LessonError({ children }: { children: string }) {
  return (
    <div className="mt-3">
      <ErrorNote>Tham số của bài có thể sai: {children}</ErrorNote>
    </div>
  )
}

/** Uses the delta or N that the proof in the lesson gives for the chosen epsilon. */
export function ProofButton({
  symbol,
  expr,
  on,
  fits,
  onChange,
}: {
  symbol: 'δ' | 'N'
  expr: string
  on: boolean
  fits: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <Button variant={on ? 'primary' : 'secondary'} aria-pressed={on} onClick={() => onChange(!on)}>
        Dùng {symbol} của chứng minh
      </Button>
      <Markdown inline>{formula(expr, symbol === 'δ' ? '\\delta' : 'N')}</Markdown>
      {on && !fits && (
        <span>
          Với ε này, {symbol} của chứng minh nằm ngoài khoảng vẽ, nên hình vẫn dùng {symbol} bạn chọn.
        </span>
      )}
    </div>
  )
}
