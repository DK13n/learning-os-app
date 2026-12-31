// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Classroom } from '../../services/cache/db'
import { cloud } from '../../services/cloud/api'
import type { Member } from '../../services/cloud/classes'
import { refreshNotices } from '../../services/cloud/notices'
import { Bell } from './Bell'
import { SendNotice } from './SendNotice'

const account = vi.hoisted(() => ({ isSignedIn: true, userId: 'user-1234567', email: 'an@example.com' }))
vi.mock('../../services/cloud/api', async (original) => ({
  ...(await original()),
  hasCloud: true,
  cloud: vi.fn(),
}))
vi.mock('../../services/cloud/account', async (original) => ({
  ...(await original()),
  useCloudAccount: () => account,
  getCloudAccount: () => account,
}))

const item = (n: number, change: object = {}) => ({
  notice_id: `n${n}`,
  class_id: 'class-1',
  class_title: 'Tiếng Anh',
  kind: 'message',
  body: `Tin ${n}`,
  lesson_id: null,
  created_at: `2026-12-0${n}T00:00:00.000Z`,
  ...change,
})
const answers: Record<string, unknown> = {}
const calls = (path: string, method: string) =>
  vi.mocked(cloud).mock.calls.filter(([p, o]) => p === path && o?.method === method)

beforeEach(() => {
  vi.mocked(cloud).mockReset().mockImplementation((path, options) =>
    Promise.resolve(answers[`${options?.method ?? 'GET'} ${path}`]) as Promise<never>,
  )
})
afterEach(cleanup)

it('counts what is new, and marks it seen when opened', async () => {
  answers['GET /notices'] = {
    items: [item(3, { kind: 'lesson', lesson_id: 'W01_S01' }), item(2), item(1)],
    read_at: item(1).created_at,
    muted: [],
  }
  await refreshNotices()
  render(<MemoryRouter><Bell className="" /></MemoryRouter>)
  await userEvent.click(screen.getByRole('button', { name: 'Thông báo, 2 tin mới' }))
  expect(screen.getByRole('link', { name: /Có bài mới/ }).getAttribute('href')).toBe(
    '/classrooms/class-1.user-123/lessons/W01_S01',
  )
  await waitFor(() => expect(calls('/notices/read', 'POST')[0]![1]!.body).toEqual({ until: item(3).created_at }))
  expect(screen.getByRole('button', { name: 'Thông báo' })).toBeTruthy()
  expect(screen.getAllByText(', mới')).toHaveLength(2)
})

it('sends to everyone or to some, but never to who turned the bell off', async () => {
  const classroom = { id: 'c', cloud: { classId: 'class-1', userId: account.userId } } as Classroom
  const member = (name: string, bell = true) =>
    ({ user_id: name, email: `${name}@example.com`, name, role: 'learner', bell }) as Member
  const path = '/classes/class-1/notices'
  answers[`GET ${path}`] = []
  answers[`POST ${path}`] = { recipients: 1 }
  render(<SendNotice classroom={classroom} members={[member('an'), member('binh'), member('chi', false)]} />)
  await userEvent.type(screen.getByLabelText('Nội dung'), 'Tuần này nghỉ')
  expect(screen.getByRole('button', { name: 'Gửi cho tất cả (2 người)' })).toBeTruthy()

  await userEvent.click(screen.getByLabelText('Chọn người'))
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: /chi@/ }).disabled).toBe(true)
  await userEvent.click(screen.getByRole('checkbox', { name: /binh@/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Gửi (1 người)' }))
  expect(await screen.findByText('Đã gửi cho 1 người.')).toBeTruthy()
  expect(calls(path, 'POST')[0]![1]!.body).toMatchObject({ body: 'Tuần này nghỉ', user_ids: ['binh'] })
})
