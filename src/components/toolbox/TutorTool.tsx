import { RotateCcw, Send, Square } from 'lucide-react'
import { useRef } from 'react'
import { Link } from 'react-router'
import { isInteractive } from '../../lib/lessonProgress'
import { errorMessage } from '../../lib/messages'
import { aiConfig, aiSettings } from '../../lib/settings'
import {
  blockLabel,
  LESSON,
  setActiveBlock,
  useActiveBlock,
  useDrafts,
  useFollowActiveBlock,
  useStudy,
  type Learner,
} from '../../lib/study'
import {
  ask,
  normalizeMath,
  quickPrompts,
  resetChat,
  retry,
  stopReply,
  useChat,
  type ChatMessage,
} from '../../lib/tutor'
import { Markdown } from '../Markdown'
import { Button, buttonClass, ErrorNote, iconButtonClass } from '../ui'
import { tutorDraft } from './state'

const stopNotes: Partial<Record<NonNullable<ChatMessage['stop']>, string>> = {
  length: 'Câu trả lời dài quá nên bị cắt. Bạn có thể nhắn “tiếp tục”.',
  refused: 'AI đã từ chối trả lời câu này.',
  stopped: 'Bạn đã dừng câu trả lời.',
}

export function TutorTool({ learner }: { learner: Learner }) {
  if (!aiConfig(aiSettings.use())) {
    return (
      <div className="space-y-4 p-5">
        <p>
          Gia sư AI dùng khóa API của riêng bạn từ Google Gemini, OpenAI hoặc Anthropic Claude. Khóa
          chỉ lưu trên trình duyệt này.
        </p>
        <Link to="/settings#ai" className={buttonClass()}>
          Thêm khóa API
        </Link>
      </div>
    )
  }
  return <Chat learner={learner} />
}

function Chat({ learner }: { learner: Learner }) {
  const { messages, reply, error } = useChat()
  const study = useStudy()
  useFollowActiveBlock(study)
  const activeId = useActiveBlock()
  const drafts = useDrafts()
  const draft = tutorDraft.use()
  const input = useRef<HTMLTextAreaElement>(null)
  const block = study?.blocks.find((b) => b.block_id === activeId)
  const busy = reply !== null

  const send = () => {
    if (!draft.trim() || busy) return
    ask(learner, draft.trim())
    tutorDraft.set('')
  }
  const quick = study
    ? [
        quickPrompts.explain,
        ...(block && isInteractive(block) ? [quickPrompts.hint] : []),
        ...(block && drafts[block.block_id] ? [quickPrompts.check] : []),
        quickPrompts.similar,
      ]
    : []

  return (
    <div className="flex h-full flex-col">
      {/* Reversed, so the view stays at the newest text while a reply is written. */}
      <div className="relative flex min-h-0 flex-1 flex-col-reverse overflow-y-auto">
        <div role="log" aria-label="Trò chuyện với gia sư" className="mb-auto space-y-4 p-4">
          {messages.length === 0 && (
            <p className="text-sm text-muted">
              {study
                ? 'Hỏi về phần bạn đang học. Nội dung phần đó và câu trả lời đang làm được gửi kèm tới AI.'
                : 'Hỏi bất cứ điều gì. Khi bạn mở một bài học, gia sư sẽ thấy phần bạn đang học.'}
            </p>
          )}
          {messages.map((message, i) => (
            <Message key={i} message={message} />
          ))}
          {busy && (reply ? <Reply text={reply} /> : <p className="text-muted">Đang trả lời.</p>)}
          {error !== undefined && (
            <div className="space-y-2">
              <ErrorNote>{errorMessage(error)}</ErrorNote>
              <Button variant="secondary" onClick={retry}>
                Thử lại
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-2 border-t border-line p-3">
        {study && (
          <label className="flex items-center gap-2 text-sm">
            <span className="shrink-0 text-muted">Gửi kèm</span>
            <select
              value={block?.block_id ?? LESSON}
              onChange={(e) => setActiveBlock(e.target.value)}
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-card px-2 text-base md:text-sm"
            >
              <option value={LESSON}>Toàn bộ: {study.title}</option>
              {study.blocks.map((b) => (
                <option key={b.block_id} value={b.block_id}>
                  {blockLabel(b)}
                </option>
              ))}
            </select>
          </label>
        )}
        {quick.length > 0 && (
          <div className="-mx-3 flex gap-2 overflow-x-auto px-3 py-1">
            {quick.map(({ label, prompt }) => (
              <button
                key={label}
                type="button"
                disabled={busy}
                onClick={() => ask(learner, label, prompt)}
                className="min-h-11 shrink-0 rounded-full border border-line px-3 text-sm whitespace-nowrap hover:bg-soft disabled:opacity-60"
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex items-end gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            send()
            input.current?.focus()
          }}
        >
          <textarea
            ref={input}
            rows={2}
            aria-label="Câu hỏi cho gia sư"
            placeholder="Nhập câu hỏi"
            value={draft}
            onChange={(e) => tutorDraft.set(e.target.value)}
            onKeyDown={(e) => {
              // Enter also confirms a word in Vietnamese and other input methods.
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
              e.preventDefault()
              send()
            }}
            className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-line bg-page px-3 py-2 text-base placeholder:text-muted"
          />
          {messages.length > 0 && !busy && (
            <button
              type="button"
              onClick={resetChat}
              aria-label="Cuộc trò chuyện mới"
              title="Cuộc trò chuyện mới"
              className={iconButtonClass}
            >
              <RotateCcw size={18} aria-hidden />
            </button>
          )}
          {busy ? (
            <Button variant="secondary" aria-label="Dừng trả lời" onClick={stopReply}>
              <Square size={18} aria-hidden />
            </Button>
          ) : (
            <Button type="submit" aria-label="Gửi" disabled={!draft.trim()}>
              <Send size={18} aria-hidden />
            </Button>
          )}
        </form>
      </div>
    </div>
  )
}

const Reply = ({ text }: { text: string }) => <Markdown>{normalizeMath(text)}</Markdown>

function Message({ message: { role, text, stop } }: { message: ChatMessage }) {
  if (role === 'user') {
    return (
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-accent-soft px-4 py-2 break-words whitespace-pre-wrap">
        {text}
      </p>
    )
  }
  const note = stop && stopNotes[stop]
  return (
    <div className="space-y-1">
      <Reply text={text} />
      {note && <p className="text-sm text-muted">{note}</p>}
    </div>
  )
}
