import { BookA, Bot, Languages, NotebookPen, Sigma, X } from 'lucide-react'
import { useOpenTool, type Tool } from '../../lib/panels'
import type { Learner } from '../../lib/study'
import { iconButtonClass } from '../ui'
import { DictionaryTool } from './DictionaryTool'
import { NotesTool } from './NotesTool'
import { ReferenceTool } from './ReferenceTool'
import { TranslateTool } from './TranslateTool'
import { TutorTool } from './TutorTool'

const tabs = [
  { tool: 'notes', label: 'Sổ tay', Icon: NotebookPen, Body: NotesTool },
  { tool: 'tutor', label: 'Gia sư AI', Icon: Bot, Body: TutorTool },
  { tool: 'dictionary', label: 'Từ điển', Icon: BookA, Body: DictionaryTool },
  { tool: 'translate', label: 'Dịch', Icon: Languages, Body: TranslateTool },
  { tool: 'reference', label: 'Tra nhanh', Icon: Sigma, Body: ReferenceTool },
] as const satisfies { tool: Tool; [key: string]: unknown }[]

export default function ToolboxPanel({
  tool,
  learner,
  onClose,
}: {
  tool: Tool
  learner: Learner
  onClose: () => void
}) {
  const openTool = useOpenTool()
  const { Body } = tabs.find((tab) => tab.tool === tool)!
  return (
    <>
      <div className="flex items-center gap-1 border-b border-line p-1.5">
        <div role="group" aria-label="Chọn công cụ" className="grid min-w-0 flex-1 grid-cols-5">
          {tabs.map(({ tool: name, label, Icon }) => (
            <button
              key={name}
              type="button"
              aria-pressed={name === tool}
              onClick={() => openTool(name)}
              className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-xs text-muted hover:bg-soft aria-pressed:bg-accent-soft aria-pressed:font-medium aria-pressed:text-accent-ink"
            >
              <Icon size={18} aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose} aria-label="Đóng công cụ học" className={iconButtonClass}>
          <X size={20} aria-hidden />
        </button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <Body learner={learner} />
      </div>
    </>
  )
}
