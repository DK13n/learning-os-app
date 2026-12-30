// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Classroom } from '../../services/cache/db'
import { CloudError } from '../../services/cloud/api'
import { joinClass, sendFeedback, showInvite } from '../../services/cloud/classes'
import { FeedbackForm } from './FeedbackForm'
import { JoinDialog } from './JoinDialog'

const account = vi.hoisted(() => ({ isSignedIn: false, email: 'an@example.com' }))
vi.mock('../../services/cloud/api', async (original) => ({ ...(await original()), hasCloud: true }))
vi.mock('../../services/cloud/account', async (original) => ({
  ...(await original()),
  useCloudAccount: () => account,
}))
vi.mock('../../services/cloud/classes', async (original) => ({
  ...(await original()),
  showInvite: vi.fn(),
  joinClass: vi.fn(),
  sendFeedback: vi.fn(),
}))

beforeEach(() => {
  account.isSignedIn = false
  // jsdom has no dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  vi.mocked(showInvite).mockReset().mockResolvedValue({ title: 'Tiếng Anh B1', owner_name: 'Lan' })
  vi.mocked(joinClass).mockReset().mockResolvedValue('c1')
  vi.mocked(sendFeedback).mockReset().mockResolvedValue()
})
afterEach(cleanup)

const Where = () => <output>{useLocation().pathname}</output>
const openInvite = () =>
  render(
    <MemoryRouter initialEntries={['/?join=CODE']}>
      <JoinDialog />
      <Where />
    </MemoryRouter>,
  )

it('says who will see the results, and keeps the invite through signing in', async () => {
  openInvite()
  const link = await screen.findByRole('link', { name: 'Đăng nhập Google để vào lớp' })
  expect(link.getAttribute('href')).toBe('/api/auth/login?join=CODE')
  expect(screen.getByText('chủ lớp xem được Gmail và kết quả học của bạn')).toBeTruthy()
  expect(joinClass).not.toHaveBeenCalled()
})

it('joins only after a click, then opens the class', async () => {
  account.isSignedIn = true
  openInvite()
  const button = await screen.findByRole('button', { name: 'Vào lớp' })
  expect(joinClass).not.toHaveBeenCalled()
  await userEvent.click(button)
  expect(joinClass).toHaveBeenCalledWith('CODE')
  await waitFor(() =>
    expect(screen.getByRole('status').textContent).toBe('/classrooms/c1/roadmap'),
  )
})

it('asks for an explanation where it needs one, and repeats a failed try under the same ID', async () => {
  const classroom = { id: 'c1', cloud: { role: 'learner' } } as Classroom
  render(<FeedbackForm classroom={classroom} lessonId="W01_S01" />)
  const send = screen.getByRole<HTMLButtonElement>('button', { name: 'Gửi góp ý' })
  expect(send.disabled).toBe(true)
  await userEvent.click(screen.getByRole('checkbox', { name: 'Có lỗi' }))
  expect(send.disabled).toBe(true)
  await userEvent.type(screen.getByRole('textbox'), 'Câu 2 sai đáp án')

  vi.mocked(sendFeedback).mockRejectedValueOnce(new CloudError('network', 'Không kết nối được.'))
  await userEvent.click(send)
  expect((await screen.findByRole('alert')).textContent).toContain('Không kết nối được.')
  await userEvent.click(send)
  expect(await screen.findByText('Đã gửi góp ý. Cảm ơn bạn.')).toBeTruthy()
  const [first, second] = vi.mocked(sendFeedback).mock.calls.map(([, draft]) => draft)
  expect(second).toEqual(first)
  expect(first).toMatchObject({ lesson_id: 'W01_S01', categories: ['error'], comment: 'Câu 2 sai đáp án' })
})
