import { db, type Note, type NoteKind } from './db'

type Content = Pick<Note, 'classroomId' | 'lessonId' | 'kind' | 'text' | 'meaning'>

/** Newest first. */
export const listNotes = async (classroomId: string): Promise<Note[]> =>
  (await db.notes.where({ classroomId }).sortBy('createdAt')).reverse()

export async function countNotes(classroomId: string): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  for (const { lessonId } of await db.notes.where({ classroomId }).toArray()) {
    if (lessonId) counts.set(lessonId, (counts.get(lessonId) ?? 0) + 1)
  }
  return counts
}

export async function addNote(content: Content): Promise<void> {
  // The only copy, so the browser is asked not to clear it.
  void globalThis.navigator?.storage?.persist?.()
  const now = new Date().toISOString()
  await db.notes.add({ ...content, id: crypto.randomUUID(), createdAt: now, updatedAt: now })
}

export const changeNote = (id: string, changes: Partial<Pick<Note, 'kind' | 'text' | 'meaning' | 'isDone'>>) =>
  db.notes.update(id, { ...changes, updatedAt: new Date().toISOString() })

const headings: Record<NoteKind, string> = {
  note: 'Ghi chú',
  word: 'Từ vựng',
  question: 'Chưa hiểu',
}

/** A file to keep or print, in the order the notes were written. */
export function notesToMarkdown(title: string, notes: Note[], lessonOf: (id: string) => string): string {
  const parts = (['note', 'question', 'word'] as const).flatMap((kind) => {
    const items = notes.filter((n) => n.kind === kind).reverse()
    if (!items.length) return []
    const lines = items.map(({ text, meaning, lessonId, isDone }) => {
      const from = lessonId ? `\n\n_${lessonOf(lessonId)}_` : ''
      if (kind === 'word') return `- **${text}**${meaning ? `: ${meaning.replaceAll('\n', ' ')}` : ''}`
      return `${isDone ? '(Đã hiểu) ' : ''}${text}${from}\n\n---`
    })
    return [`## ${headings[kind]}`, lines.join(kind === 'word' ? '\n' : '\n\n')]
  })
  return [`# Sổ tay: ${title}`, ...parts].join('\n\n') + '\n'
}
