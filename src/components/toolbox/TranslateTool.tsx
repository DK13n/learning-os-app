import { ArrowRightLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errorMessage, languageName } from '../../lib/messages'
import { translateSettings } from '../../lib/settings'
import type { Learner } from '../../lib/study'
import { translate } from '../../services/tools/translate'
import { SpeakButton } from '../SpeakButton'
import { Button, ErrorNote, iconButtonClass } from '../ui'
import { SaveWordButton } from './SaveWordButton'
import { translateInput, type TranslateInput } from './state'

export function TranslateTool({ learner }: { learner: Learner }) {
  const input = translateInput.use()
  const { libreUrl } = translateSettings.use()
  const fallback = { text: '', from: learner.targetLang, to: learner.instructionLang }
  // Subjects taught in Vietnamese often have Vietnamese as both languages.
  if (languageName(fallback.from) === languageName(fallback.to)) fallback.from = 'en'
  const key = JSON.stringify(input)
  return (
    <div className="space-y-4 p-4">
      <TranslateForm key={`${key}${fallback.from}`} initial={input ?? fallback} />
      {input && <Result key={`${key}${libreUrl}`} input={input} />}
      <p className="text-sm text-muted">
        Đoạn văn được gửi tới {libreUrl || 'MyMemory (miễn phí, có giới hạn mỗi ngày)'}. Bản dịch
        được lưu trên máy.
      </p>
    </div>
  )
}

function TranslateForm({ initial }: { initial: TranslateInput }) {
  const [text, setText] = useState(initial.text)
  const [{ from, to }, setPair] = useState(initial)
  const submit = () => text.trim() && translateInput.set({ text: text.trim(), from, to })
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <div className="flex items-center justify-between text-sm">
        <span className="flex-1 font-medium">{languageName(from)}</span>
        <button
          type="button"
          aria-label="Đổi chiều dịch"
          onClick={() => setPair({ text, from: to, to: from })}
          className={iconButtonClass}
        >
          <ArrowRightLeft size={18} aria-hidden />
        </button>
        <span className="flex-1 text-right font-medium">{languageName(to)}</span>
      </div>
      <textarea
        lang={from}
        rows={4}
        maxLength={2000}
        aria-label="Đoạn văn cần dịch"
        placeholder="Nhập hoặc dán đoạn văn"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="block w-full rounded-lg border border-line bg-page p-3 text-base placeholder:text-muted"
      />
      <Button type="submit" className="w-full" disabled={!text.trim()}>
        Dịch
      </Button>
    </form>
  )
}

function Result({ input: { text, from, to } }: { input: TranslateInput }) {
  const [result, setResult] = useState<string>()
  const [error, setError] = useState<unknown>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    translate(text, from, to, translateSettings.get()).then(
      (translated) => current && setResult(translated),
      (e: unknown) => current && setError(e),
    )
    return () => {
      current = false
    }
  }, [text, from, to, attempt])

  if (error !== undefined) {
    return (
      <div className="space-y-3">
        <ErrorNote>{errorMessage(error)}</ErrorNote>
        <Button
          variant="secondary"
          onClick={() => {
            setError(undefined)
            setAttempt(attempt + 1)
          }}
        >
          Thử lại
        </Button>
      </div>
    )
  }
  if (result === undefined) return <p className="text-muted">Đang dịch.</p>
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-1 rounded-lg bg-soft p-3">
        <p lang={to} role="status" className="min-w-0 flex-1 py-2 break-words whitespace-pre-wrap">
          {result}
        </p>
        <SpeakButton text={result} lang={to} label="Nghe bản dịch" />
      </div>
      <SaveWordButton text={text} meaning={result} />
    </div>
  )
}
