import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Download, MessageCircleQuestion, Pencil, Trash2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useMatch } from 'react-router'
import { useOpenTool } from '../../lib/panels'
import { lessonTitle } from '../../lib/plainNames'
import { lastClassroomId, useClassroom, type ClassroomView } from '../../lib/useClassroom'
import { db, type Note, type NoteKind } from '../../services/cache/db'
import { addNote, changeNote, listNotes, notesToMarkdown } from '../../services/cache/notes'
import { Markdown } from '../Markdown'
import { Badge, Button, iconButtonClass } from '../ui'
import { emptyNote, noteDraft, tutorDraft, type NoteDraft } from './state'

const kinds: { value: NoteKind; label: string; placeholder: string }[] = [
  { value: 'note', label: 'Ghi chú', placeholder: 'Viết điều bạn muốn nhớ' },
  { value: 'word', label: 'Từ vựng', placeholder: 'Từ hoặc cụm từ' },
  { value: 'question', label: 'Chưa hiểu', placeholder: 'Chỗ nào bạn chưa hiểu?' },
]
const chipClass =
  'min-h-11 shrink-0 rounded-full border border-line px-3 text-sm whitespace-nowrap hover:bg-soft aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:font-medium aria-pressed:text-accent-ink'
/** Fewer notes than this are found without a search. */
const SEARCH_FROM = 6

export function NotesTool() {
  const openId = useMatch('/classrooms/:id/*')?.params.id
  const lessonId = useMatch('/classrooms/:id/lessons/:lessonId')?.params.lessonId
  const view = useClassroom(openId ?? lastClassroomId() ?? '')
  if (view === undefined) return null
  // Notes of a class that is not on this device any more stay out of sight.
  return <Notebook key={view?.classroom.id} view={view} lessonId={view ? lessonId : undefined} />
}

function Notebook({ view, lessonId }: { view: ClassroomView | null; lessonId?: string }) {
  const classroomId = view?.classroom.id ?? ''
  const notes = useLiveQuery(() => listNotes(classroomId), [classroomId])
  const draft = noteDraft.use()
  const [filter, setFilter] = useState<NoteKind>()
  const [onlyLesson, setOnlyLesson] = useState(false)
  const [search, setSearch] = useState('')
  const [isHiding, setIsHiding] = useState(false)
  const [deleted, setDeleted] = useState<Note>()
  if (!notes) return null

  const titleOf = (id: string) => lessonTitle(view?.registry, id)
  const inLesson = notes.filter((n) => !onlyLesson || !lessonId || n.lessonId === lessonId)
  const wanted = search.trim().toLowerCase()
  const shown = inLesson.filter(
    (n) =>
      (!filter || n.kind === filter) &&
      `${n.text}\n${n.meaning ?? ''}`.toLowerCase().includes(wanted),
  )

  return (
    <div className="space-y-4 p-4">
      <NoteForm
        value={draft}
        onChange={noteDraft.set}
        onSave={async (content) => {
          await addNote({ ...content, classroomId, lessonId })
          noteDraft.set({ ...emptyNote, kind: content.kind })
        }}
      />
      <p className="text-sm text-muted">
        {lessonId ? `Ghi cho bài: ${titleOf(lessonId)}. ` : ''}Sổ tay chỉ lưu trên máy này, chỉ bạn
        xem được. Xóa dữ liệu trình duyệt sẽ mất sổ tay, nên thỉnh thoảng hãy tải về.
      </p>

      {deleted && (
        <div role="status" className="flex items-center justify-between gap-2 rounded-lg bg-soft py-1 pr-1 pl-3 text-sm">
          Đã xóa một mục.
          <button
            type="button"
            className="min-h-11 rounded-lg px-3 font-medium text-accent-ink hover:bg-card"
            onClick={() => void db.notes.put(deleted).then(() => setDeleted(undefined))}
          >
            Hoàn tác
          </button>
        </div>
      )}

      {notes.length > 0 && (
        <>
          <div role="group" aria-label="Lọc sổ tay" className="-mx-4 flex gap-2 overflow-x-auto px-4">
            {lessonId && (
              <button
                type="button"
                aria-pressed={onlyLesson}
                onClick={() => setOnlyLesson(!onlyLesson)}
                className={chipClass}
              >
                Bài này
              </button>
            )}
            {kinds.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(filter === value ? undefined : value)}
                className={chipClass}
              >
                {label} ({inLesson.filter((n) => n.kind === value).length})
              </button>
            ))}
          </div>
          {notes.length >= SEARCH_FROM && (
            <input
              type="search"
              aria-label="Tìm trong sổ tay"
              placeholder="Tìm trong sổ tay"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-11 w-full field bg-page px-3 text-base placeholder:text-muted"
            />
          )}
          {shown.some((n) => n.kind === 'word' && n.meaning) && (
            <Button variant="secondary" aria-pressed={isHiding} onClick={() => setIsHiding(!isHiding)}>
              {isHiding ? 'Hiện nghĩa' : 'Che nghĩa để tự nhớ'}
            </Button>
          )}
        </>
      )}

      {notes.length > 0 && !shown.length && <p className="text-muted">Không có mục nào khớp.</p>}
      <ul aria-label="Sổ tay" className="space-y-3">
        {shown.map((note) => (
          <NoteItem
            // A hidden meaning that was looked at is hidden again with the next round.
            key={`${note.id}${isHiding}`}
            note={note}
            isHiding={isHiding}
            source={
              view && note.lessonId && note.lessonId !== lessonId ? (
                <Link
                  to={`/classrooms/${classroomId}/lessons/${note.lessonId}`}
                  className="inline-flex min-h-11 items-center text-sm text-accent-ink underline"
                >
                  {titleOf(note.lessonId)}
                </Link>
              ) : null
            }
            onDelete={() => void db.notes.delete(note.id).then(() => setDeleted(note))}
          />
        ))}
      </ul>
      {notes.length > 0 && (
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => save(notesToMarkdown(view?.classroom.title ?? 'Chung', notes, titleOf))}
        >
          <Download size={16} aria-hidden />
          Tải sổ tay về máy
        </Button>
      )}
    </div>
  )
}

function save(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'so-tay.md'
  link.click()
  // Safari reads the file after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function NoteForm({
  value,
  onChange,
  onSave,
  onCancel,
}: {
  value: NoteDraft
  onChange: (value: NoteDraft) => void
  onSave: (value: NoteDraft) => Promise<unknown>
  onCancel?: () => void
}) {
  const { kind, text, meaning } = value
  const { placeholder } = kinds.find((k) => k.value === kind)!
  const inputClass =
    'block w-full field bg-page px-3 py-2 text-base placeholder:text-muted'
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!text.trim()) return
        void onSave({ kind, text: text.trim(), meaning: kind === 'word' ? meaning.trim() : '' })
      }}
    >
      <div role="group" aria-label="Loại ghi chú" className="flex flex-wrap gap-2">
        {kinds.map(({ value: option, label }) => (
          <button
            key={option}
            type="button"
            aria-pressed={kind === option}
            onClick={() => onChange({ ...value, kind: option })}
            className={chipClass}
          >
            {label}
          </button>
        ))}
      </div>
      <textarea
        rows={kind === 'word' ? 1 : 4}
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        onChange={(e) => onChange({ ...value, text: e.target.value })}
        className={inputClass}
      />
      {kind === 'word' && (
        <textarea
          rows={2}
          aria-label="Nghĩa hoặc ví dụ"
          placeholder="Nghĩa hoặc ví dụ"
          value={meaning}
          onChange={(e) => onChange({ ...value, meaning: e.target.value })}
          className={inputClass}
        />
      )}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={!text.trim()}>
          Lưu
        </Button>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Hủy
          </Button>
        )}
      </div>
    </form>
  )
}

function NoteItem({
  note,
  isHiding,
  source,
  onDelete,
}: {
  note: Note
  isHiding: boolean
  source: ReactNode
  onDelete: () => void
}) {
  const openTool = useOpenTool()
  const [edited, setEdited] = useState<NoteDraft>()
  const [isSeen, setIsSeen] = useState(false)
  const { id, kind, text, meaning = '', isDone } = note
  if (edited) {
    return (
      <li className="panel p-3">
        <NoteForm
          value={edited}
          onChange={setEdited}
          onSave={(content) => changeNote(id, content).then(() => setEdited(undefined))}
          onCancel={() => setEdited(undefined)}
        />
      </li>
    )
  }
  return (
    <li className="panel p-3">
      {kind === 'question' && (
        <p className="mb-2">
          <Badge tone={isDone ? 'good' : 'warn'}>{isDone ? 'Đã hiểu' : 'Chưa hiểu'}</Badge>
        </p>
      )}
      <div className={kind === 'word' ? 'font-semibold' : ''}>
        <Markdown>{text}</Markdown>
      </div>
      {meaning &&
        (isHiding && !isSeen ? (
          <button
            type="button"
            onClick={() => setIsSeen(true)}
            className="mt-1 min-h-11 w-full rounded-lg bg-soft text-sm text-muted"
          >
            Bấm để xem nghĩa
          </button>
        ) : (
          <p className="mt-1 break-words whitespace-pre-wrap">{meaning}</p>
        ))}
      {source}
      <div className="mt-1 flex flex-wrap items-center justify-end">
        {kind === 'question' && (
          <>
            {!isDone && (
              <button
                type="button"
                className="mr-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-accent-ink hover:bg-soft"
                onClick={() => {
                  tutorDraft.set(`Giải thích giúp mình chỗ này: ${text}`)
                  openTool('tutor')
                }}
              >
                <MessageCircleQuestion size={16} aria-hidden />
                Hỏi AI
              </button>
            )}
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-accent-ink hover:bg-soft"
              onClick={() => void changeNote(id, { isDone: !isDone })}
            >
              <Check size={16} aria-hidden />
              {isDone ? 'Vẫn chưa hiểu' : 'Đã hiểu'}
            </button>
          </>
        )}
        <button
          type="button"
          aria-label="Sửa"
          className={iconButtonClass}
          onClick={() => setEdited({ kind, text, meaning })}
        >
          <Pencil size={16} aria-hidden />
        </button>
        <button type="button" aria-label="Xóa" className={iconButtonClass} onClick={onDelete}>
          <Trash2 size={16} aria-hidden />
        </button>
      </div>
    </li>
  )
}
