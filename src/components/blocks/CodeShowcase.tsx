import { Check, Copy } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import type { CodeShowcaseBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import type { BlockProps } from './types'

const CodeEditor = lazy(() => import('../CodeEditor'))

export function CodeShowcase({ block }: BlockProps<CodeShowcaseBlock>) {
  const { code, language, annotations = [] } = block
  const [line, setLine] = useState<number>()
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    await navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{block.title ?? language}</h3>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-muted hover:bg-soft"
        >
          {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          <span aria-live="polite">{copied ? 'Đã sao chép' : 'Sao chép'}</span>
        </button>
      </div>
      <Suspense fallback={<pre className="overflow-x-auto rounded-lg bg-page p-3 text-sm">{code}</pre>}>
        <CodeEditor code={code} language={language} label={`Mã ${language}`} markedLine={line} />
      </Suspense>
      {annotations.length > 0 && (
        <ul className="space-y-1">
          {annotations.map((note, i) => (
            <li key={i}>
              <button
                type="button"
                aria-pressed={line === note.line}
                onClick={() => setLine(line === note.line ? undefined : note.line)}
                className="flex min-h-11 w-full items-start gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-soft aria-pressed:bg-accent-soft"
              >
                <span className="shrink-0 font-semibold text-accent-ink">Dòng {note.line}</span>
                <span className="min-w-0">
                  <Markdown inline>{note.note}</Markdown>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
