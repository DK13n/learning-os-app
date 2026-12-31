import { createStore } from '../../lib/store'
import type { NoteKind } from '../../services/cache/db'

/** Inputs of the tools. They live here so other parts can fill them and closing keeps them. */
export const dictionaryWord = createStore('')

export interface TranslateInput {
  text: string
  from: string
  to: string
}
export const translateInput = createStore<TranslateInput | null>(null)

export const tutorDraft = createStore('')

export interface NoteDraft {
  kind: NoteKind
  text: string
  meaning: string
}
export const emptyNote: NoteDraft = { kind: 'note', text: '', meaning: '' }
export const noteDraft = createStore(emptyNote)

/** Puts something from the lesson or a tool into the new note, after what is already written. */
export function addToNote(added: NoteDraft): void {
  const old = noteDraft.get()
  if (!old.text.trim() && !old.meaning.trim()) return noteDraft.set(added)
  const flat = ({ text, meaning }: NoteDraft) => (meaning ? `${text}: ${meaning}` : text).trimEnd()
  noteDraft.set({
    kind: old.kind === 'word' ? 'note' : old.kind,
    text: `${flat(old)}\n\n${flat(added)}\n\n`,
    meaning: '',
  })
}
