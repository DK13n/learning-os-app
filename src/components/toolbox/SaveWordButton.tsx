import { NotebookPen } from 'lucide-react'
import { useOpenTool } from '../../lib/panels'
import { Button } from '../ui'
import { addToNote } from './state'

/** Opens the notebook with a word and its meaning filled in, to be changed before saving. */
export function SaveWordButton({ text, meaning }: { text: string; meaning: string }) {
  const openTool = useOpenTool()
  return (
    <Button
      variant="secondary"
      onClick={() => {
        addToNote({ kind: 'word', text, meaning })
        openTool('notes')
      }}
    >
      <NotebookPen size={16} aria-hidden />
      Lưu vào sổ tay
    </Button>
  )
}
