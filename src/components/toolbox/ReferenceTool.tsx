import { Check, Copy } from 'lucide-react'
import { useRef, useState } from 'react'
import { canSpeak, speak, stopSpeaking } from '../../lib/speech'
import type { Learner } from '../../lib/study'
import { Markdown } from '../Markdown'
import { Button, iconButtonClass } from '../ui'
import { codeSheets, ipaGroups, latexGroups } from './referenceData'

const sheets = [
  { id: 'math', label: 'Ký hiệu toán' },
  { id: 'ipa', label: 'Phiên âm IPA' },
  { id: 'code', label: 'Cú pháp code' },
] as const
type Sheet = (typeof sheets)[number]['id']

const bySubject: Record<string, Sheet> = { language: 'ipa', programming: 'code' }

export function ReferenceTool({ learner: { subject } }: { learner: Learner }) {
  const [picked, setPicked] = useState<Sheet>()
  const sheet = picked ?? bySubject[subject] ?? 'math'
  return (
    <div className="space-y-4 p-4">
      <div role="group" aria-label="Chọn bảng tra" className="grid grid-cols-3 gap-1 rounded-lg bg-soft p-1">
        {sheets.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === sheet}
            onClick={() => setPicked(id)}
            className="min-h-11 rounded-md px-1 text-sm aria-pressed:bg-card aria-pressed:font-medium aria-pressed:shadow-sm"
          >
            {label}
          </button>
        ))}
      </div>
      {sheet === 'math' ? <LatexPad /> : sheet === 'ipa' ? <IpaChart /> : <CodeSheets />}
    </div>
  )
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const Icon = copied ? Check : Copy
  return (
    <button
      type="button"
      disabled={!text}
      onClick={() => void copy()}
      aria-label={copied ? 'Đã chép' : label}
      className={`${iconButtonClass} disabled:opacity-60`}
    >
      <Icon size={18} aria-hidden />
    </button>
  )
}

/** Symbols are added at the cursor of a small LaTeX editor with a preview. */
function LatexPad() {
  const [latex, setLatex] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const insert = (symbol: string) => {
    const { selectionStart: start = latex.length, selectionEnd: end = latex.length } =
      input.current ?? {}
    const before = latex.slice(0, start)
    const text = `${before && !/\s$/.test(before) ? ' ' : ''}${symbol}`
    setLatex(before + text + latex.slice(end))
    const cursor = start + text.length
    requestAnimationFrame(() => input.current?.setSelectionRange(cursor, cursor))
  }
  return (
    <>
      <div className="rounded-lg border border-line">
        <div className="flex min-h-14 items-center overflow-x-auto p-3" aria-live="polite">
          {latex.trim() ? (
            <Markdown>{`$$\n${latex}\n$$`}</Markdown>
          ) : (
            <p className="text-sm text-muted">Chạm vào ký hiệu để ghép công thức.</p>
          )}
        </div>
        <div className="flex items-start gap-1 border-t border-line p-1">
          <textarea
            ref={input}
            rows={2}
            spellCheck={false}
            aria-label="Mã LaTeX"
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            className="min-w-0 flex-1 resize-none rounded-md bg-transparent p-2 font-mono text-base md:text-sm"
          />
          <CopyButton text={latex} label="Chép mã LaTeX" />
        </div>
      </div>
      {latex && (
        <Button variant="secondary" onClick={() => setLatex('')}>
          Xóa công thức
        </Button>
      )}
      {latexGroups.map(({ title, symbols }) => (
        <section key={title}>
          <h3 className="text-sm font-semibold">{title}</h3>
          <div className="mt-2 flex flex-wrap gap-1">
            {symbols.map((symbol) => (
              <button
                key={symbol}
                type="button"
                aria-label={`Chèn ${symbol}`}
                title={symbol}
                onClick={() => insert(symbol)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line px-2 hover:bg-soft"
              >
                <Markdown inline>{`$${symbol}$`}</Markdown>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

function IpaChart() {
  return (
    <>
      <p className="text-sm text-muted">
        {canSpeak() ? 'Chạm vào ô để nghe từ ví dụ.' : 'Mỗi ô có một từ ví dụ.'}
      </p>
      {ipaGroups.map(({ title, sounds }) => (
        <section key={title}>
          <h3 className="text-sm font-semibold">{title}</h3>
          <div lang="en" className="mt-2 grid grid-cols-4 gap-1">
            {sounds.map(([symbol, word]) => (
              <button
                key={symbol}
                type="button"
                onClick={() => {
                  stopSpeaking()
                  if (canSpeak()) void speak(word, 'en-GB')
                }}
                className="min-h-14 rounded-lg border border-line p-1 hover:bg-soft"
              >
                <span className="block text-lg">{symbol}</span>
                <span className="block text-xs text-muted">{word}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  )
}

function CodeSheets() {
  return codeSheets.map(({ title, rows }, i) => (
    <details key={title} open={i === 0} className="rounded-lg border border-line px-3">
      <summary className="min-h-11 cursor-pointer py-2.5 font-medium">{title}</summary>
      <dl className="space-y-3 pb-3">
        {rows.map(([name, code]) => (
          <div key={name}>
            <dt className="flex items-center justify-between text-sm">
              {name}
              <CopyButton text={code} label={`Chép: ${name}`} />
            </dt>
            <dd>
              <pre className="overflow-x-auto rounded-lg bg-soft p-3 text-sm">
                <code>{code}</code>
              </pre>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  ))
}
