import { useState } from 'react'
import { percent, shuffled, type AttemptResult } from '../../lib/grading/score'
import type { MatchingBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { SpeakButton } from '../SpeakButton'
import { ExerciseFrame } from './ExerciseFrame'
import type { BlockProps } from './types'

type Side = 'left' | 'right'
interface Pick {
  side: Side
  id: string
}

export function Matching({
  block,
  classroomContext,
  onAttempt,
  previousScore,
}: BlockProps<MatchingBlock>) {
  const { pairs } = block
  const ids = pairs.map((p) => p.id)
  const [rightOrder, setRightOrder] = useState(() => shuffled(ids, ids))
  const [selected, setSelected] = useState<Pick>()
  const [matched, setMatched] = useState<string[]>([])
  const [wrong, setWrong] = useState<Pick[]>([])
  const [missed, setMissed] = useState<string[]>([])
  const [result, setResult] = useState<AttemptResult>()

  const pick = (next: Pick) => {
    setWrong([])
    if (!selected || selected.side === next.side) {
      setSelected(selected?.id === next.id && selected.side === next.side ? undefined : next)
      return
    }
    setSelected(undefined)
    const left = selected.side === 'left' ? selected.id : next.id
    // Two pairs may share the same text on the right; either one is a correct match.
    const text = (id: string) => pairs.find((p) => p.id === id)?.right
    const right = selected.side === 'right' ? selected.id : next.id
    if (left !== right && text(left) !== text(right)) {
      setWrong([selected, next])
      if (!missed.includes(left)) setMissed([...missed, left])
      return
    }
    if (left !== right) {
      setRightOrder(rightOrder.map((id) => (id === left ? right : id === right ? left : id)))
    }
    const done = [...matched, left]
    setMatched(done)
    if (done.length < pairs.length) return
    const scorePct = percent(pairs.length - missed.length, pairs.length)
    const finished = { scorePct, isCorrect: scorePct === 100 }
    setResult(finished)
    onAttempt?.(finished)
  }

  const item = (side: Side, id: string) => {
    const pair = pairs.find((p) => p.id === id)!
    const text = pair[side]
    const type = pair[`${side}_type`] ?? 'text'
    const lang = pair.audio_lang ?? classroomContext.targetLang
    const position = matched.indexOf(id)
    const isSelected = selected?.side === side && selected.id === id
    const isWrong = wrong.some((w) => w.side === side && w.id === id)
    const look =
      position >= 0
        ? 'border-good-ink bg-good-soft'
        : isWrong
          ? 'border-bad-ink bg-bad-soft'
          : isSelected
            ? 'border-accent bg-accent-soft'
            : 'border-line hover:bg-soft'
    return (
      <li key={id} className={`flex items-center rounded-lg border ${look}`}>
        {type === 'audio' && <SpeakButton text={text} lang={lang} label="Nghe" />}
        <button
          type="button"
          disabled={position >= 0}
          aria-pressed={isSelected}
          onClick={() => pick({ side, id })}
          className="min-h-12 min-w-0 flex-1 px-3 py-2 text-left text-sm break-words"
        >
          {position >= 0 && <span className="font-semibold">{position + 1}. </span>}
          {type === 'audio' ? (
            position >= 0 ? text : 'Chọn âm này'
          ) : (
            <Markdown inline>{type === 'latex' && !text.includes('$') ? `$${text}$` : text}</Markdown>
          )}
        </button>
      </li>
    )
  }

  return (
    <ExerciseFrame
      type="matching"
      title={block.title}
      prompt={block.instruction}
      previousScore={previousScore}
      result={result}
      explanation={block.explanation}
      onRetry={() => {
        setRightOrder(shuffled(ids, ids))
        setMatched([])
        setMissed([])
        setResult(undefined)
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <ul aria-label="Cột trái" className="space-y-2">
          {ids.map((id) => item('left', id))}
        </ul>
        <ul aria-label="Cột phải" className="space-y-2">
          {rightOrder.map((id) => item('right', id))}
        </ul>
      </div>
      <p role="status" className="text-sm text-muted">
        {wrong.length ? 'Chưa khớp, hãy thử lại.' : `Đã ghép ${matched.length}/${pairs.length}`}
      </p>
    </ExerciseFrame>
  )
}
