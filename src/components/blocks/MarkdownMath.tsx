import { AlertTriangle, BookOpen, Lightbulb, Sigma, StickyNote } from 'lucide-react'
import type { MarkdownMathBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import type { BlockProps } from './types'

const callouts = {
  tip: { label: 'Mẹo', Icon: Lightbulb, style: 'bg-good-soft', ink: 'text-good-ink' },
  warning: { label: 'Lưu ý', Icon: AlertTriangle, style: 'bg-warn-soft', ink: 'text-warn-ink' },
  formula: { label: 'Công thức', Icon: Sigma, style: 'bg-accent-soft', ink: 'text-accent-ink' },
  grammar: { label: 'Ngữ pháp', Icon: BookOpen, style: 'bg-accent-soft', ink: 'text-accent-ink' },
  note: { label: 'Ghi chú', Icon: StickyNote, style: 'bg-soft', ink: 'text-muted' },
}

export function MarkdownMath({ block }: BlockProps<MarkdownMathBlock>) {
  const title = block.title && <h3 className="mb-2 font-semibold">{block.title}</h3>
  if (!block.callout) {
    return (
      <div>
        {title}
        <Markdown>{block.markdown}</Markdown>
      </div>
    )
  }
  const { label, Icon, style, ink } = callouts[block.callout]
  return (
    <aside className={`rounded-2xl p-4 ${style}`}>
      <p className={`mb-2 flex items-center gap-2 text-sm font-semibold ${ink}`}>
        <Icon size={16} aria-hidden />
        {label}
      </p>
      {title}
      <Markdown>{block.markdown}</Markdown>
    </aside>
  )
}
