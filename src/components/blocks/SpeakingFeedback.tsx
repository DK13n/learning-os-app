import { Fragment, useState } from 'react'
import { percent } from '../../lib/grading/score'
import type { SpeakingReview } from '../../lib/grading/speaking'
import type { SpeakingPracticeBlock } from '../../schemas'
import { SpeakButton } from '../SpeakButton'
import { Button } from '../ui'

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The text with every required phrase marked. */
function Marked({ text, phrases }: { text: string; phrases: string[] }) {
  if (!phrases.length) return text
  // Longest first, so that a phrase inside another does not cut it short.
  const longest = phrases.toSorted((a, b) => b.length - a.length).map(escaped)
  // With one group, every second part is a match.
  return text.split(new RegExp(`(${longest.join('|')})`, 'giu')).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="rounded bg-accent-soft px-0.5 font-medium text-accent-ink">
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  )
}

/** Model answers with the required phrases marked. Only shown once the learner has answered. */
export function SampleAnswers({ block }: { block: SpeakingPracticeBlock }) {
  const { lang, key_phrases: phrases, target_transcript: target } = block
  const samples = block.sample_answers ?? (target ? [{ text: target }] : [])
  if (!samples.length) {
    return <p className="text-sm text-muted">Bài này chưa có câu trả lời mẫu.</p>
  }
  return (
    <section aria-label="Câu trả lời mẫu" className="rounded-lg bg-soft p-3">
      <h4 className="text-sm font-semibold">Câu trả lời mẫu</h4>
      <ul className="mt-1 space-y-2">
        {samples.map(({ text, translation }) => (
          <li key={text} className="flex items-start gap-1">
            <div className="min-w-0 flex-1 pt-1.5">
              <p lang={lang}>
                <Marked text={text} phrases={phrases} />
              </p>
              {translation && <p className="text-sm text-muted">{translation}</p>}
            </div>
            <SpeakButton text={text} lang={lang} label="Nghe câu mẫu" />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Without a model to ask, the learner compares the answer with the samples. */
export function SelfCheck({
  criteria,
  onDone,
}: {
  criteria: string[]
  onDone: (scorePct: number) => void
}) {
  const [met, setMet] = useState<string[]>([])
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-semibold">So với câu mẫu, câu của bạn đạt ý nào?</legend>
      {criteria.map((criterion) => (
        <label key={criterion} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-accent"
            checked={met.includes(criterion)}
            onChange={(e) =>
              setMet(e.target.checked ? [...met, criterion] : met.filter((c) => c !== criterion))
            }
          />
          {criterion}
        </label>
      ))}
      <Button onClick={() => onDone(percent(met.length, criteria.length))}>Lưu kết quả</Button>
    </fieldset>
  )
}

export function Review({ review, lang }: { review: SpeakingReview; lang: string }) {
  const { comment, corrections, improved } = review
  return (
    <section aria-label="Nhận xét của AI" className="space-y-3 text-sm">
      {comment && <p>{comment}</p>}
      {corrections.length > 0 && (
        <ul className="space-y-2">
          {corrections.map(({ said, better, why }, i) => (
            <li key={i}>
              <p lang={lang}>
                {said && <del className="text-bad-ink">{said}</del>}{' '}
                <ins className="font-medium text-good-ink no-underline">{better}</ins>
              </p>
              {why && <p className="text-muted">{why}</p>}
            </li>
          ))}
        </ul>
      )}
      {improved && (
        <div className="flex items-start gap-1">
          <div className="min-w-0 flex-1 pt-1.5">
            <p className="font-semibold">Câu của bạn sau khi sửa</p>
            <p lang={lang} className="text-base">
              {improved}
            </p>
          </div>
          <SpeakButton text={improved} lang={lang} label="Nghe câu đã sửa" />
        </div>
      )}
      <p className="text-muted">AI chấm từ chữ nghe được, nên không chấm phát âm và có thể nhầm.</p>
    </section>
  )
}
