import { Check, X } from 'lucide-react'
import { useId, useState } from 'react'
import { scoreMcq, type AttemptResult } from '../../lib/grading/score'
import { useDraft } from '../../lib/study'
import type { McqBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { Button } from '../ui'
import { BlockRenderer } from './BlockRenderer'
import { ExerciseFrame } from './ExerciseFrame'
import type { BlockProps } from './types'

export function Mcq({ block, classroomContext, onAttempt, previousScore }: BlockProps<McqBlock>) {
  const { options, correct_ids: correctIds } = block
  const multiple = block.multi_select ?? correctIds.length > 1
  const name = useId()
  const [chosen, setChosen] = useState<string[]>([])
  const [result, setResult] = useState<AttemptResult>()
  useDraft(
    block.block_id,
    options
      .filter((o) => chosen.includes(o.id))
      .map((o) => o.content)
      .join('; '),
  )

  const choose = (id: string) => {
    if (!multiple) setChosen([id])
    else setChosen(chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id])
  }
  const check = () => {
    const next = scoreMcq(correctIds, chosen)
    setResult(next)
    onAttempt?.(next)
  }
  const look = (id: string) => {
    if (!result) return 'border-line hover:bg-soft has-checked:border-accent has-checked:bg-accent-soft'
    if (correctIds.includes(id)) return 'border-good-ink bg-good-soft'
    return chosen.includes(id) ? 'border-bad-ink bg-bad-soft' : 'border-line opacity-70'
  }

  return (
    <ExerciseFrame
      type="mcq"
      title={block.title}
      prompt={block.prompt}
      hints={block.hint ? [block.hint] : []}
      previousScore={previousScore}
      result={result}
      explanation={block.explanation}
      onRetry={() => {
        setChosen([])
        setResult(undefined)
      }}
      actions={
        <Button disabled={!chosen.length} onClick={check}>
          Kiểm tra
        </Button>
      }
    >
      {block.media_block && (
        <BlockRenderer block={block.media_block} classroomContext={classroomContext} />
      )}
      <fieldset disabled={Boolean(result)} className="space-y-2">
        <legend className="mb-2 text-sm text-muted">
          {multiple ? 'Chọn tất cả đáp án đúng' : 'Chọn một đáp án'}
        </legend>
        {options.map((option) => {
          const isRight = correctIds.includes(option.id)
          const wasChosen = chosen.includes(option.id)
          return (
            <div key={option.id}>
              <label
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 ${look(option.id)}`}
              >
                <input
                  type={multiple ? 'checkbox' : 'radio'}
                  name={name}
                  checked={wasChosen}
                  onChange={() => choose(option.id)}
                  className="mt-1 size-4 shrink-0 accent-accent"
                />
                <span className="min-w-0 flex-1">
                  <Markdown inline>{option.content}</Markdown>
                </span>
                {result && isRight && <Check size={18} aria-label="Đáp án đúng" className="mt-0.5 shrink-0 text-good-ink" />}
                {result && !isRight && wasChosen && (
                  <X size={18} aria-label="Bạn chọn sai" className="mt-0.5 shrink-0 text-bad-ink" />
                )}
              </label>
              {result && option.feedback && (wasChosen || isRight) && (
                <div className="px-3 pt-1 text-sm text-muted">
                  <Markdown inline>{option.feedback}</Markdown>
                </div>
              )}
            </div>
          )
        })}
      </fieldset>
    </ExerciseFrame>
  )
}
