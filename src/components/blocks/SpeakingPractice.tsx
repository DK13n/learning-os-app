import { Check, Circle, Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PASS_PCT, percent, type AttemptResult } from '../../lib/grading/score'
import {
  answerGaps,
  reviewAnswer,
  toResult,
  type AnswerGaps,
  type SpeakingReview,
} from '../../lib/grading/speaking'
import { compareSpeech, saysPhrase } from '../../lib/grading/text'
import { createRecognition, type Recognition } from '../../lib/speech'
import { aiConfig, aiSettings } from '../../lib/settings'
import { toLearner, useDraft } from '../../lib/study'
import { quickPrompts } from '../../lib/tutor'
import { useClassroom } from '../../lib/useClassroom'
import type { SpeakingPracticeBlock } from '../../schemas'
import { SpeakButton } from '../SpeakButton'
import { AskTutorButton } from '../toolbox/AskTutorButton'
import { Button, ErrorNote } from '../ui'
import { ExerciseFrame } from './ExerciseFrame'
import { Review, SampleAnswers, SelfCheck } from './SpeakingFeedback'
import type { BlockProps } from './types'

const modeLabels = { shadowing: 'Đọc theo mẫu', prompt_response: 'Trả lời', roleplay: 'Đóng vai' }

const micErrors: Record<string, string> = {
  'not-allowed': 'Trình duyệt chưa được phép dùng micro. Hãy cấp quyền hoặc gõ câu trả lời.',
  'service-not-allowed': 'Trình duyệt này không cho nhận giọng nói. Bạn có thể gõ câu trả lời.',
  network: 'Nhận giọng nói cần có mạng. Bạn có thể gõ câu trả lời.',
  'no-speech': 'Chưa nghe thấy gì. Hãy thử nói lại gần micro hơn.',
  'audio-capture': 'Không tìm thấy micro. Bạn có thể gõ câu trả lời.',
  'language-not-supported': 'Trình duyệt không hỗ trợ ngôn ngữ này. Bạn có thể gõ câu trả lời.',
}

/** What anyone can judge by comparing with a sample, before the criteria of the exercise. */
const ownCriteria = ['Đúng tình huống và đủ ý đề bài hỏi', 'Câu trọn vẹn, không sai ngữ pháp']

type Step = 'answer' | 'reviewing' | 'self-check'

export function SpeakingPractice({
  block,
  classroomContext,
  onAttempt,
  previousScore,
}: BlockProps<SpeakingPracticeBlock>) {
  const { lang, key_phrases: phrases, rubric_criteria: rubric } = block
  // Only reading aloud is compared word by word; a free answer may be worded in other ways.
  const target = block.mode === 'shadowing' ? block.target_transcript : undefined
  const [transcript, setTranscript] = useState('')
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string>()
  const [result, setResult] = useState<AttemptResult>()
  const [step, setStep] = useState<Step>('answer')
  const [gaps, setGaps] = useState<AnswerGaps>()
  const [review, setReview] = useState<SpeakingReview>()
  const [reviewFailed, setReviewFailed] = useState(false)
  const reviewing = useRef<AbortController>(undefined)
  const recognition = useRef<Recognition>(undefined)
  useDraft(block.block_id, transcript)
  const ai = aiConfig(aiSettings.use())
  const manifest = useClassroom(classroomContext.classroomId)?.manifest

  useEffect(
    () => () => {
      recognition.current?.abort()
      reviewing.current?.abort()
    },
    [],
  )

  const listen = () => {
    setError(undefined)
    const next = createRecognition(lang)
    if (!next) {
      setError('Trình duyệt này không nhận được giọng nói. Hãy gõ câu trả lời.')
      return
    }
    setTranscript('')
    setGaps(undefined)
    next.onresult = ({ results }) =>
      setTranscript(
        [...results]
          .map((r) => r[0]?.transcript.trim())
          .filter(Boolean)
          .join(' '),
      )
    next.onerror = ({ error: code }) => {
      if (code !== 'aborted') setError(micErrors[code] ?? 'Không nhận được giọng nói. Hãy thử lại.')
    }
    next.onend = () => setListening(false)
    recognition.current = next
    next.start()
    setListening(true)
  }

  const compared = target ? compareSpeech(target, transcript, lang) : []
  const covered = phrases.filter((phrase) => saysPhrase(transcript, phrase, lang))
  const finish = (next: AttemptResult) => {
    setStep('answer')
    setResult(next)
    onAttempt?.(next)
  }
  const check = async () => {
    if (target) {
      const scorePct = percent(compared.filter((w) => w.said).length, compared.length)
      finish({ scorePct, isCorrect: scorePct >= PASS_PCT, extra: { transcript } })
      return
    }
    const found = answerGaps(block, transcript)
    const isReady = !found.missing.length && !found.isTooShort
    setGaps(isReady ? undefined : found)
    if (!isReady) return
    if (!ai) {
      setStep('self-check')
      return
    }
    setStep('reviewing')
    const controller = new AbortController()
    reviewing.current = controller
    try {
      const next = await reviewAnswer(ai, toLearner(manifest), block, transcript, controller.signal)
      if (controller.signal.aborted) return
      setReview(next)
      finish(toResult(next.scorePct, transcript, 'ai'))
    } catch {
      if (controller.signal.aborted) return
      setReviewFailed(true)
      setStep('self-check')
    }
  }
  const giveUp = () => {
    recognition.current?.abort()
    setGaps(undefined)
    finish({ scorePct: 0, isCorrect: false, extra: { transcript, solution_viewed: true } })
  }

  return (
    <ExerciseFrame
      type="speaking_practice"
      title={block.title ?? `Luyện nói: ${modeLabels[block.mode]}`}
      prompt={block.prompt}
      previousScore={previousScore}
      result={result}
      onRetry={() => {
        setTranscript('')
        setResult(undefined)
        setReview(undefined)
        setReviewFailed(false)
      }}
      actions={
        step === 'answer' && (
          <>
            <Button
              variant={listening ? 'danger' : 'primary'}
              onClick={() => (listening ? recognition.current?.stop() : listen())}
            >
              {listening ? <Square size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
              {listening ? 'Dừng nói' : 'Bắt đầu nói'}
            </Button>
            <Button
              variant="secondary"
              disabled={!transcript.trim() || listening}
              onClick={() => void check()}
            >
              Chấm điểm
            </Button>
            {!target && (
              <Button variant="secondary" onClick={giveUp}>
                Bỏ qua, xem câu mẫu
              </Button>
            )}
          </>
        )
      }
    >
      {target && (
        <div className="flex items-start gap-1 rounded-lg bg-soft p-3">
          <div className="min-w-0 flex-1" lang={lang}>
            <p className="text-lg">{target}</p>
            {block.phonetic_ipa && <p className="text-sm text-muted">{block.phonetic_ipa}</p>}
          </div>
          <SpeakButton text={target} lang={lang} label="Nghe câu mẫu" />
        </div>
      )}
      <label className="block text-sm font-medium">
        {listening ? 'Đang nghe' : 'Câu bạn nói (có thể gõ hoặc sửa)'}
        <textarea
          lang={lang}
          rows={2}
          value={transcript}
          readOnly={listening || step !== 'answer' || Boolean(result)}
          onChange={(e) => {
            setTranscript(e.target.value)
            setGaps(undefined)
          }}
          className="mt-1 block w-full rounded-lg border border-line bg-page p-3 text-base font-normal"
        />
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
      <div role="status" className="empty:hidden">
        {gaps && <Gaps gaps={gaps} />}
        {step === 'reviewing' && <p className="text-sm text-muted">AI đang chấm câu của bạn</p>}
        {reviewFailed && (
          <p className="text-sm text-muted">AI chưa chấm được lần này. Bạn hãy tự so với câu mẫu.</p>
        )}
      </div>
      {target && transcript && (
        <p lang={lang} aria-label="So với câu mẫu" className="flex flex-wrap gap-x-1.5 gap-y-1">
          {compared.map(({ word, said }, i) => (
            <span key={i} className={said ? 'text-good-ink' : 'text-bad-ink underline decoration-dotted'}>
              {word}
              {!said && <span className="sr-only"> (thiếu)</span>}
            </span>
          ))}
        </p>
      )}
      {phrases.length > 0 && (
        <Checklist title="Cụm từ cần dùng" items={phrases} done={covered} lang={lang} />
      )}
      {(target || (!result && step !== 'self-check')) && rubric.length > 0 && (
        <div className="text-sm">
          <p className="font-medium">{target ? 'Tự nghe lại theo các tiêu chí:' : 'Tiêu chí:'}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
            {rubric.map((criterion) => (
              <li key={criterion}>{criterion}</li>
            ))}
          </ul>
        </div>
      )}
      {!target && (result || step === 'self-check') && <SampleAnswers block={block} />}
      {step === 'self-check' && (
        <SelfCheck
          criteria={[...new Set([...ownCriteria, ...rubric])]}
          onDone={(scorePct) => finish(toResult(scorePct, transcript, 'self'))}
        />
      )}
      {result && review && <Review review={review} lang={lang} />}
      {result?.extra?.graded_by === 'self' && (
        <p className="text-sm text-muted">Điểm này do bạn tự chấm.</p>
      )}
      {result && ai && !review && transcript.trim() && (
        <AskTutorButton
          classroomId={classroomContext.classroomId}
          blockId={block.block_id}
          question={quickPrompts.speaking}
        />
      )}
    </ExerciseFrame>
  )
}

/** Says what to add. Nothing is recorded until there is an answer to judge. */
function Gaps({ gaps: { missing, isTooShort } }: { gaps: AnswerGaps }) {
  return (
    <div className="space-y-1 rounded-lg bg-warn-soft p-3 text-sm">
      <p className="font-semibold">Chưa đủ để chấm</p>
      {missing.length > 0 && <p>Còn thiếu: {missing.join(', ')}.</p>}
      {isTooShort && <p>Hãy nói thành câu trả lời trọn vẹn, không chỉ đọc các cụm từ.</p>}
    </div>
  )
}

function Checklist({
  title,
  items,
  done,
  lang,
}: {
  title: string
  items: string[]
  done: string[]
  lang: string
}) {
  return (
    <div className="text-sm">
      <p className="font-medium">{title}:</p>
      <ul className="mt-1 space-y-1">
        {items.map((item) => {
          const isDone = done.includes(item)
          const Icon = isDone ? Check : Circle
          return (
            <li key={item} lang={lang} className="flex items-center gap-2">
              <Icon
                size={16}
                aria-label={isDone ? 'Đã dùng' : 'Chưa dùng'}
                className={`shrink-0 ${isDone ? 'text-good-ink' : 'text-muted'}`}
              />
              {item}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
