// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { db, removeClassroom, type Note } from '../../services/cache/db'
import { addNote, countNotes, listNotes, notesToMarkdown } from '../../services/cache/notes'
import { NotesTool } from './NotesTool'
import { addToNote, emptyNote, noteDraft } from './state'

vi.mock('../../lib/useClassroom', () => ({
  lastClassroomId: () => null,
  useClassroom: (id: string) => (id === 'C1' ? { classroom: { id, title: 'Toán' } } : null),
}))

const show = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <NotesTool />
    </MemoryRouter>,
  )
const items = () => within(screen.getByRole('list', { name: 'Sổ tay' })).queryAllByRole('listitem')

beforeEach(async () => {
  noteDraft.set(emptyNote)
  await db.notes.clear()
})
afterEach(cleanup)

it('saves a note for the open lesson, and deletes it with a way back', async () => {
  show('/classrooms/C1/lessons/W01_S02')
  await userEvent.type(await screen.findByLabelText('Viết điều bạn muốn nhớ'), 'Nhớ đổi dấu')
  await userEvent.click(screen.getByRole('button', { name: 'Lưu' }))
  await waitFor(() => expect(items()).toHaveLength(1))
  expect((await listNotes('C1'))[0]).toMatchObject({ lessonId: 'W01_S02', kind: 'note', text: 'Nhớ đổi dấu' })
  expect(noteDraft.get().text).toBe('')

  await userEvent.click(screen.getByRole('button', { name: 'Xóa' }))
  await waitFor(() => expect(items()).toHaveLength(0))
  await userEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }))
  await waitFor(() => expect(items()).toHaveLength(1))
})

it('hides meanings until they are asked for, and marks questions as understood', async () => {
  await addNote({ classroomId: 'C1', kind: 'word', text: 'limit', meaning: 'giới hạn' })
  await addNote({ classroomId: 'C1', kind: 'question', text: 'Vì sao?' })
  show('/classrooms/C1/roadmap')
  await userEvent.click(await screen.findByRole('button', { name: 'Che nghĩa để tự nhớ' }))
  expect(screen.queryByText('giới hạn')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Bấm để xem nghĩa' }))
  screen.getByText('giới hạn')
  await userEvent.click(screen.getByRole('button', { name: 'Đã hiểu' }))
  await screen.findByRole('button', { name: 'Vẫn chưa hiểu' })
})

it('keeps notes of a removed class, but does not show them elsewhere', async () => {
  await addNote({ classroomId: 'GONE', lessonId: 'W01_S01', kind: 'note', text: 'Riêng' })
  await removeClassroom('GONE')
  expect((await countNotes('GONE')).get('W01_S01')).toBe(1)
  show('/classrooms/GONE/roadmap')
  await screen.findByRole('button', { name: 'Lưu' })
  expect(screen.queryByText('Riêng')).toBeNull()
})

it('adds to an unsaved note instead of replacing it', () => {
  addToNote({ kind: 'word', text: 'limit', meaning: 'giới hạn' })
  expect(noteDraft.get()).toEqual({ kind: 'word', text: 'limit', meaning: 'giới hạn' })
  addToNote({ kind: 'note', text: '> đoạn', meaning: '' })
  expect(noteDraft.get()).toEqual({ kind: 'note', text: 'limit: giới hạn\n\n> đoạn\n\n', meaning: '' })
})

it('exports everything, oldest first', () => {
  const note = (text: string, more: Partial<Note>) => ({ text, kind: 'note', ...more }) as Note
  const text = notesToMarkdown(
    'Toán',
    [note('mới', {}), note('cũ', { lessonId: 'L' }), note('limit', { kind: 'word', meaning: 'giới hạn' })],
    () => 'Bài 1',
  )
  expect(text).toMatch(/^# Sổ tay: Toán\n\n## Ghi chú\n\ncũ\n\n_Bài 1_/)
  expect(text.indexOf('cũ')).toBeLessThan(text.indexOf('mới'))
  expect(text).toContain('- **limit**: giới hạn')
})
