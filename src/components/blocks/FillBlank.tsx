import { createContext, useContext, useState, type ComponentProps } from 'react'
import rehypeKatex from 'rehype-katex'
import type { Components } from 'react-markdown'
import { percent, type AttemptResult } from '../../lib/grading/score'
import { sameText } from '../../lib/grading/text'
import { useDraft } from '../../lib/study'
import type { FillBlankBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { Button } from '../ui'
import { blankIds, liftBlanksOutOfMath, rehypeBlanks } from './blankTemplate'
import { ExerciseFrame } from './ExerciseFrame'
import type { BlockProps } from './types'

type Blank = FillBlankBlock['blanks'][number]

interface BlankState {
  answers: Record<string, string>
  /** Per blank, once checked. */
  verdicts?: Record<string, boolean>
  numberOf: (id: string) => number
  accepted: (id: string) => string
  hasBank: boolean
  change: (id: string, value: string) => void
  focus: (id: string) => void
}

const BlankContext = createContext<BlankState | null>(null)

function BlankInput({ id = '' }: { id?: string }) {
  const state = useContext(BlankContext)!
  const value = state.answers[id] ?? ''
  const verdict = state.verdicts?.[id]
  const look =
    verdict === undefined
      ? 'border-muted bg-page'
      : verdict
        ? 'border-good-ink bg-good-soft text-good-ink'
        : 'border-bad-ink bg-bad-soft text-bad-ink'
  return (
    <>
      <input
        type="text"
        value={value}
        readOnly={state.verdicts !== undefined}
        onChange={(e) => state.change(id, e.target.value)}
        onFocus={() => state.focus(id)}
        aria-label={`Chỗ trống ${state.numberOf(id)}`}
        aria-invalid={verdict === false || undefined}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        // With a word bank the on-screen keyboard would only cover the words.
        inputMode={state.hasBank ? 'none' : undefined}
        style={{ width: `${Math.min(24, Math.max(6, value.length + 3))}ch` }}
        className={`mx-1 inline-block min-h-11 max-w-full rounded-lg border px-2 text-center font-sans text-base ${look}`}
      />
      {verdict === false && (
        <span className="mr-1 font-sans text-sm font-medium text-good-ink">{state.accepted(id)}</span>
      )}
    </>
  )
}

const rehype: ComponentProps<typeof Markdown>['extraRehype'] = [rehypeBlanks, rehypeKatex]
// `blank` is our own element, so it is missing from the HTML element types.
const components = { blank: BlankInput } as Components

async function isAccepted(blank: Blank, answer: string): Promise<boolean> {
  if (!answer.trim()) return false
  if (blank.accepted_answers.some((a) => sameText(a, answer, blank.case_sensitive))) return true
  if (!blank.math_equivalent) return false
  const { mathEquivalent } = await import('../../lib/grading/math')
  return blank.accepted_answers.some((a) => mathEquivalent(answer, a))
}

export function FillBlank({ block, onAttempt, previousScore }: BlockProps<FillBlankBlock>) {
  const { blanks, word_bank: bank = [] } = block
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [verdicts, setVerdicts] = useState<Record<string, boolean>>()
  const [result, setResult] = useState<AttemptResult>()
  const [focused, setFocused] = useState<string>()
  const [checking, setChecking] = useState(false)
  useDraft(
    block.block_id,
    blanks
      .filter((b) => answers[b.id]?.trim())
      .map((b) => `${b.id}: ${answers[b.id]}`)
      .join('; '),
  )

  const used = blankIds(block.prompt_template)
  // A blank the template forgot to place would otherwise be impossible to answer.
  const missing = blanks.filter((b) => !used.includes(b.id)).map((b) => `{{${b.id}}}`)
  const template = liftBlanksOutOfMath([block.prompt_template, ...missing].join(' '))

  const check = async () => {
    setChecking(true)
    const checked = await Promise.all(
      blanks.map(async (b) => [b.id, await isAccepted(b, answers[b.id] ?? '')] as const),
    )
    const right = checked.filter(([, ok]) => ok).length
    const next = { scorePct: percent(right, blanks.length), isCorrect: right === blanks.length }
    setVerdicts(Object.fromEntries(checked))
    setResult(next)
    setChecking(false)
    onAttempt?.(next)
  }

  const change = (id: string, value: string) => setAnswers((a) => ({ ...a, [id]: value }))
  const place = (word: string) => {
    const firstEmpty = blanks.find((b) => !answers[b.id])?.id
    const target = focused && !answers[focused] ? focused : (firstEmpty ?? focused)
    if (target) change(target, word)
  }
  const usesLeft = (word: string) =>
    bank.filter((w) => w === word).length - Object.values(answers).filter((a) => a === word).length

  const state: BlankState = {
    answers,
    verdicts,
    numberOf: (id) => blanks.findIndex((b) => b.id === id) + 1,
    accepted: (id) => blanks.find((b) => b.id === id)?.accepted_answers[0] ?? '',
    hasBank: bank.length > 0,
    change,
    focus: setFocused,
  }
  return (
    <ExerciseFrame
      type="fill_blank"
      title={block.title}
      hints={block.hint ? [block.hint] : []}
      previousScore={previousScore}
      result={result}
      explanation={block.explanation}
      onRetry={() => {
        setAnswers({})
        setVerdicts(undefined)
        setResult(undefined)
        setFocused(undefined)
      }}
      actions={
        <Button
          disabled={checking || !blanks.some((b) => answers[b.id]?.trim())}
          onClick={() => void check()}
        >
          Kiểm tra
        </Button>
      }
    >
      <BlankContext value={state}>
        <Markdown extraRehype={rehype} components={components}>
          {template}
        </Markdown>
      </BlankContext>
      {bank.length > 0 && !result && (
        <div role="group" aria-label="Các từ để điền" className="flex flex-wrap gap-2">
          {bank.map((word, i) => (
            <Button key={i} variant="secondary" disabled={usesLeft(word) <= 0} onClick={() => place(word)}>
              {word}
            </Button>
          ))}
        </div>
      )}
    </ExerciseFrame>
  )
}
