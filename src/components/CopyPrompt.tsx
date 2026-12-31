import { Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { Button } from './ui'

/** Copies a command for an agent. Its text is folded away, and opens when copying is not allowed. */
export function CopyPrompt({ text, label = 'Sao chép lệnh' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState<string>()
  const [isShown, setIsShown] = useState(false)
  const isCopied = copied === text
  return (
    <div className="space-y-1">
      <Button
        onClick={() =>
          void navigator.clipboard.writeText(text).then(
            () => setCopied(text),
            () => setIsShown(true),
          )
        }
      >
        {isCopied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        <span aria-live="polite">{isCopied ? 'Đã sao chép' : label}</span>
      </Button>
      <details open={isShown} onToggle={(e) => setIsShown(e.currentTarget.open)}>
        <summary className="min-h-11 w-fit cursor-pointer py-3 text-sm text-muted">Xem nội dung lệnh</summary>
        <pre className="rounded-lg bg-soft p-3 font-sans text-sm break-words whitespace-pre-wrap select-all">
          {text}
        </pre>
      </details>
    </div>
  )
}
