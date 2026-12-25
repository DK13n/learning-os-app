import { Check, Circle, Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PASS_PCT, percent, type AttemptResult } from '../../lib/grading/score'
import { compareSpeech, saysPhrase } from '../../lib/grading/text'
import { createRecognition, type Recognition } from '../../lib/speech'
import { aiConfig, aiSettings } from '../../lib/settings'
import { useDraft } from '../../lib/study'
import { quickPrompts } from '../../lib/tutor'
import type { SpeakingPracticeBlock } from '../../schemas'
import { SpeakButton } from '../SpeakButton'
import { AskTutorButton } from '../toolbox/AskTutorButton'
import { Button, ErrorNote } from '../ui'
import { ExerciseFrame } from './ExerciseFrame'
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

export function SpeakingPractice({
  block,
  classroomContext,
  onAttempt,
  previousScore,
}: BlockProps<SpeakingPracticeBlock>) {
  const { lang, target_transcript: target, key_phrases: phrases, rubric_criteria: rubric } = block
  const [transcript, setTranscript] = useState('')
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string>()
  const [result, setResult] = useState<AttemptResult>()
  const recognition = useRef<Recognition>(undefined)
  useDraft(block.block_id, transcript)
  const hasTutor = Boolean(aiConfig(aiSettings.use()))

  useEffect(() => () => recognition.current?.abort(), [])

  const listen = () => {
    setError(undefined)
    const next = createRecognition(lang)
    if (!next) {
      setError('Trình duyệt này không nhận được giọng nói. Hãy gõ câu trả lời.')
      return
    }
    setTranscript('')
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
  const check = () => {
    recognition.current?.stop()
    // Shadowing is judged on the whole sentence, free answers on the key phrases.
    const scorePct = target
      ? percent(compared.filter((w) => w.said).length, compared.length)
      : phrases.length
        ? percent(covered.length, phrases.length)
        : 100
    const next = { scorePct, isCorrect: scorePct >= PASS_PCT, extra: { transcript } }
    setResult(next)
    onAttempt?.(next)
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
      }}
      actions={
        <>
          <Button
            variant={listening ? 'danger' : 'primary'}
            onClick={() => (listening ? recognition.current?.stop() : listen())}
          >
            {listening ? <Square size={16} aria-hidden /> : <Mic size={16} aria-hidden />}
            {listening ? 'Dừng nói' : 'Bắt đầu nói'}
          </Button>
          <Button variant="secondary" disabled={!transcript.trim() || listening} onClick={check}>
            Chấm điểm
          </Button>
        </>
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
          readOnly={listening || Boolean(result)}
          onChange={(e) => setTranscript(e.target.value)}
          className="mt-1 block w-full rounded-lg border border-line bg-page p-3 text-base font-normal"
        />
      </label>
      {error && <ErrorNote>{error}</ErrorNote>}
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
      {rubric.length > 0 && (
        <div className="text-sm">
          <p className="font-medium">Tự nghe lại theo các tiêu chí:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-muted">
            {rubric.map((criterion) => (
              <li key={criterion}>{criterion}</li>
            ))}
          </ul>
        </div>
      )}
      {result && hasTutor && (
        <AskTutorButton
          classroomId={classroomContext.classroomId}
          blockId={block.block_id}
          question={quickPrompts.speaking}
        />
      )}
    </ExerciseFrame>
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
