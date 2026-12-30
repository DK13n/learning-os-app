import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { db, type Classroom } from '../cache/db'
import { importClassroomList, parseClassroomList, toClassroomList } from './classroomList'
import { addClassroom } from './classroomSync'

vi.mock('./classroomSync', () => ({ addClassroom: vi.fn() }))
const add = vi.mocked(addClassroom)

const classroom = (id: string, mode: Classroom['mode']) =>
  ({ id, mode, title: `Lớp ${id}`, addedAt: '2026-01-01' }) as Classroom

beforeEach(async () => {
  add.mockReset()
  await db.classrooms.clear()
})

it('exports links and names only, without the demos', () => {
  const list = toClassroomList([classroom('folder_00001', 'google'), classroom('demo_000001', 'demo')])
  expect(list.classrooms).toEqual([{ folder_id: 'folder_00001', title: 'Lớp folder_00001' }])
  expect(parseClassroomList(`\uFEFF${JSON.stringify(list)}`)).toEqual(list)
})
it('rejects other files', () => {
  expect(parseClassroomList('nope')).toBeUndefined()
  expect(parseClassroomList('{"file_type":"lesson"}')).toBeUndefined()
})
it('adds what is missing and carries on after a failure', async () => {
  await db.classrooms.add(classroom('folder_00001', 'google'))
  add.mockRejectedValueOnce(new Error('no'))
  const list = toClassroomList(
    ['folder_00001', 'folder_00002', 'folder_00003'].map((id) => classroom(id, 'google')),
  )
  const outcomes = await importClassroomList(list)
  expect(outcomes.map((o) => o.status)).toEqual(['existing', 'failed', 'added'])
  expect(add.mock.calls).toEqual([['folder_00002'], ['folder_00003']])
})
