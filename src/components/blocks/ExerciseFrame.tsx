import { CheckCircle2, Lightbulb, RotateCcw, XCircle } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { AttemptResult } from '../../lib/grading/score'
import { blockTypeLabels } from '../../lib/messages'
import type { InteractiveBlockType } from '../../schemas'
import { Markdown } from '../Markdown'
import { Badge, Button } from '../ui'

/** Shared frame of the exercise blocks: heading, hints, result, explanation, retry. */
export function ExerciseFrame({
  type,
  title,
  prompt,
  hints = [],
  previousScore,
  result,
  explanation,
  actions,
  onRetry,
  children,
}: {
  type: InteractiveBlockType
  title?: string
  prompt?: string
  hints?: string[]
  previousScore?: number
  result?: AttemptResult
  explanation?: string
  /** Buttons shown until there is a result. */
  actions?: ReactNode
  onRetry?: () => void
  children: ReactNode
}) {
  const [hintsShown, setHintsShown] = useState(0)
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-card p-4 md:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{title ?? blockTypeLabels[type]}</h3>
        {!result && previousScore !== undefined && (
          <Badge tone={previousScore === 100 ? 'good' : 'neutral'}>Lần trước {previousScore}%</Badge>
        )}
      </div>
      {prompt && <Markdown>{prompt}</Markdown>}
      {children}

      {hintsShown > 0 && (
        <ul className="space-y-2 rounded-lg bg-warn-soft p-3 text-sm">
          {hints.slice(0, hintsShown).map((hint, i) => (
            <li key={i}>
              <Markdown>{hint}</Markdown>
            </li>
          ))}
        </ul>
      )}
      <div aria-live="polite">{result && <Result result={result} explanation={explanation} />}</div>

      <div className="flex flex-wrap gap-2 empty:hidden">
        {!result && actions}
        {!result && hintsShown < hints.length && (
          <Button variant="secondary" onClick={() => setHintsShown(hintsShown + 1)}>
            <Lightbulb size={16} aria-hidden />
            {hintsShown ? 'Gợi ý tiếp' : 'Gợi ý'}
          </Button>
        )}
        {result && onRetry && (
          <Button
            variant="secondary"
            onClick={() => {
              setHintsShown(0)
              onRetry()
            }}
          >
            <RotateCcw size={16} aria-hidden />
            Làm lại
          </Button>
        )}
      </div>
    </section>
  )
}

function Result({ result, explanation }: { result: AttemptResult; explanation?: string }) {
  const Icon = result.isCorrect ? CheckCircle2 : XCircle
  return (
    <div className={`rounded-lg p-3 ${result.isCorrect ? 'bg-good-soft' : 'bg-bad-soft'}`}>
      <p
        className={`flex items-center gap-2 font-semibold ${result.isCorrect ? 'text-good-ink' : 'text-bad-ink'}`}
      >
        <Icon size={18} aria-hidden />
        {result.isCorrect ? 'Đạt' : 'Chưa đúng'}, {result.scorePct}%
      </p>
      {explanation && (
        <div className="mt-2 text-sm">
          <Markdown>{explanation}</Markdown>
        </div>
      )}
    </div>
  )
}
