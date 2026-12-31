import { BookA, Languages, MessageCircleQuestion, NotebookPen, Square, Volume2 } from 'lucide-react'
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { useOpenTool } from '../../lib/panels'
import { canSpeak, speak, stopSpeaking } from '../../lib/speech'
import { blockIdOf, LESSON, setActiveBlock, useStudy, type Learner } from '../../lib/study'
import { addToNote, dictionaryWord, translateInput, tutorDraft } from './state'
import { selectionLang, selectionText, translationPair } from './selection'

const MAX_LENGTH = 2000
const WIDTH = 440
const HEIGHT = 52

interface Selected {
  text: string
  lang: string
  blockId?: string
  left: number
  top: number
}

/** Tools for the text selected in a lesson or an exercise. */
export function SelectionPopover({ learner }: { learner: Learner }) {
  const study = useStudy()
  const openTool = useOpenTool()
  const [selected, setSelected] = useState<Selected>()
  const [speaking, setSpeaking] = useState(false)

  const read = useEffectEvent((): Selected | undefined => {
    const selection = document.getSelection()
    if (!study || !selection || selection.isCollapsed || !selection.rangeCount) return undefined
    const range = selection.getRangeAt(0)
    const node = range.commonAncestorContainer
    const element = node instanceof Element ? node : node.parentElement
    const main = document.querySelector('main')
    if (!main?.contains(element) || element?.closest('input, textarea, [contenteditable]')) {
      return undefined
    }
    const text = selectionText(selection)
    if (!text || text.length > MAX_LENGTH) return undefined
    const box = range.getBoundingClientRect()
    const area = main.getBoundingClientRect()
    if (box.bottom < area.top || box.top > area.bottom) return undefined
    // Below the text, because phones put their own menu above it.
    const below = box.bottom + 12
    const top = below + HEIGHT > area.bottom ? Math.max(area.top, box.top - HEIGHT - 8) : below
    const width = Math.min(WIDTH, area.width - 16)
    const center = box.left + box.width / 2 - width / 2
    return {
      text,
      lang: selectionLang(range.startContainer.parentElement, text, learner),
      blockId: blockIdOf(range.startContainer.parentElement, study),
      left: Math.min(Math.max(center, area.left + 8), area.right - width - 8),
      top,
    }
  })
  const refresh = useEffectEvent(() => setSelected(read()))

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const later = () => {
      clearTimeout(timer)
      // Wait until the learner has stopped dragging.
      timer = setTimeout(refresh, 200)
    }
    document.addEventListener('selectionchange', later)
    document.addEventListener('scroll', later, true)
    window.addEventListener('resize', later)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', later)
      document.removeEventListener('scroll', later, true)
      window.removeEventListener('resize', later)
    }
  }, [])

  if (!selected || !study) return null
  const { text, lang, blockId, left, top } = selected
  const done = () => {
    document.getSelection()?.removeAllRanges()
    setSelected(undefined)
  }
  const isWord = text.split(/\s+/).length <= 3

  return (
    <div
      role="toolbar"
      aria-label="Công cụ cho đoạn đã chọn"
      // Pressing a button would otherwise clear the selection first.
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      style={{ left, top, maxWidth: WIDTH }}
      className="fixed z-30 flex rounded-xl border border-line bg-card p-1 shadow-lg"
    >
      <Action
        icon={<Languages size={16} aria-hidden />}
        label="Dịch"
        onClick={() => {
          translateInput.set({ text, ...translationPair(lang, learner) })
          openTool('translate')
          done()
        }}
      />
      {isWord && lang.startsWith('en') && (
        <Action
          icon={<BookA size={16} aria-hidden />}
          label="Từ điển"
          onClick={() => {
            dictionaryWord.set(text)
            openTool('dictionary')
            done()
          }}
        />
      )}
      {canSpeak() && (
        <Action
          icon={speaking ? <Square size={16} aria-hidden /> : <Volume2 size={16} aria-hidden />}
          label={speaking ? 'Dừng' : 'Đọc'}
          onClick={() => {
            stopSpeaking()
            if (speaking) return
            setSpeaking(true)
            void speak(text, lang).then(() => setSpeaking(false))
          }}
        />
      )}
      <Action
        icon={<NotebookPen size={16} aria-hidden />}
        label="Ghi lại"
        onClick={() => {
          addToNote(
            isWord
              ? { kind: 'word', text, meaning: '' }
              : { kind: 'note', text: `> ${text.replaceAll('\n', '\n> ')}\n\n`, meaning: '' },
          )
          openTool('notes')
          done()
        }}
      />
      <Action
        icon={<MessageCircleQuestion size={16} aria-hidden />}
        label="Hỏi AI"
        onClick={() => {
          setActiveBlock(blockId ?? LESSON)
          tutorDraft.set(`Giải thích giúp mình: “${text}”`)
          openTool('tutor')
          done()
        }}
      />
    </div>
  )
}

function Action({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 text-sm whitespace-nowrap hover:bg-soft max-md:[&>svg]:hidden"
    >
      {icon}
      {label}
    </button>
  )
}
