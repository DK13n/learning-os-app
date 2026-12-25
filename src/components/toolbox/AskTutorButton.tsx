import { Bot } from 'lucide-react'
import { useOpenTool } from '../../lib/panels'
import { setActiveBlock, toLearner } from '../../lib/study'
import { useClassroom } from '../../lib/useClassroom'
import { ask, useChat } from '../../lib/tutor'
import { Button } from '../ui'

/** Sends a prepared question about one block and opens the tutor. */
export function AskTutorButton({
  classroomId,
  blockId,
  question: { label, prompt },
}: {
  classroomId: string
  blockId: string
  question: { label: string; prompt: string }
}) {
  const openTool = useOpenTool()
  const manifest = useClassroom(classroomId)?.manifest
  const busy = useChat().reply !== null
  return (
    <Button
      variant="secondary"
      disabled={busy}
      onClick={() => {
        setActiveBlock(blockId)
        ask(toLearner(manifest), label, prompt)
        openTool('tutor')
      }}
    >
      <Bot size={16} aria-hidden />
      {label} bằng AI
    </Button>
  )
}
