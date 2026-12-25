// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import manifestJson from '../../fixtures/demo_english/00_Project_Manifest.json'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { ClassroomView } from '../lib/useClassroom'
import { projectManifestSchema, type NotificationConfig } from '../schemas'
import { DriveError } from '../services/drive/errors'
import { linkManifest, linkProgress } from '../services/drive/linkFiles'
import { openNotificationSettings, updateNotificationConfig } from '../services/drive/manifestSync'
import { syncLearnerProgress } from '../services/drive/progressSync'
import { ClassNotifications, LearnerNotifications } from './NotificationSettings'

const auth = vi.hoisted(() => ({ state: 'connected', full: true }))
vi.mock('../lib/sync', () => ({ useAuthState: () => auth.state, connectGoogle: vi.fn() }))
vi.mock('../lib/useClassroom', () => ({ useClassrooms: () => [] }))
vi.mock('../services/drive/googleAuth', () => ({
  preloadGoogleAuth: () => Promise.resolve(),
  hasFullAccess: () => auth.full,
}))
vi.mock('../services/drive/linkFiles', () => ({ linkProgress: vi.fn(), linkManifest: vi.fn() }))
vi.mock('../services/drive/classroomSync', () => ({ addClassroom: vi.fn(), syncClassroom: vi.fn() }))
vi.mock('../services/drive/progressSync', () => ({
  syncLearnerProgress: vi.fn(),
  syncsProgress: (c: { mode: string; readOnly: boolean }) => c.mode !== 'demo' && !c.readOnly,
}))
vi.mock('../services/drive/manifestSync', () => ({
  openNotificationSettings: vi.fn(),
  updateNotificationConfig: vi.fn(),
}))
const sync = vi.mocked(syncLearnerProgress)
const update = vi.mocked(updateNotificationConfig)

const manifest = projectManifestSchema.parse(manifestJson)
const ME = 'me@example.com'
const view = (classroom: object, notify = false) =>
  ({
    classroom: { id: 'c', mode: 'google', readOnly: false, ...classroom },
    learnerEmail: ME,
    learners: [{ email: ME, name: 'Lan', notify, role: 'owner' }],
    manifest,
  }) as unknown as ClassroomView

beforeEach(() => {
  auth.state = 'connected'
  auth.full = true
  sync.mockReset().mockResolvedValue('synced')
  update.mockReset().mockResolvedValue()
})
afterEach(cleanup)

it('shows and changes the learner choice, and says when it could not be sent', async () => {
  render(<LearnerNotifications view={view({})} />)
  const toggle = screen.getByRole('switch', { name: 'Nhận Gmail nhắc bài mới' })
  expect(toggle.getAttribute('aria-checked')).toBe('false')
  sync.mockRejectedValueOnce(new DriveError('network', ''))
  await userEvent.click(toggle)
  expect(sync).toHaveBeenCalledWith('c', [{ kind: 'learner', learner: { email: ME, notify: true } }])
  expect((await screen.findByRole('alert')).textContent).toContain('đã lưu trên máy')
})

it('asks visitors to sign in', () => {
  auth.state = 'signed_out'
  render(<LearnerNotifications view={view({ mode: 'public', readOnly: true })} />)
  expect(screen.getByRole('button', { name: 'Đăng nhập Google' })).toBeTruthy()
})

it('helps a Viewer to send their address to the owner', async () => {
  const user = userEvent.setup()
  render(<LearnerNotifications view={view({ readOnly: true })} />)
  await user.click(screen.getByRole('button', { name: 'Copy Gmail gửi chủ lớp' }))
  expect(await screen.findByText('Đã copy Gmail')).toBeTruthy()
  expect(await navigator.clipboard.readText()).toBe(ME)
})

it('is offered only to those who may edit the manifest', async () => {
  vi.mocked(openNotificationSettings).mockResolvedValueOnce(false)
  const { container } = render(<ClassNotifications view={view({})} />)
  await waitFor(() => expect(openNotificationSettings).toHaveBeenCalled())
  expect(container.textContent).toBe('')
})

it('edits recipients and the app address', async () => {
  vi.mocked(openNotificationSettings).mockResolvedValue(true)
  const { rerender } = render(<ClassNotifications view={view({})} />)
  expect(await screen.findByText('Tự tắt nhắc bài')).toBeTruthy()
  const saved = (): NotificationConfig => update.mock.lastCall![1](manifest.notification_config)

  await userEvent.type(screen.getByLabelText('Thêm người nhận'), 'sai')
  await userEvent.click(screen.getByRole('button', { name: 'Thêm email' }))
  expect(screen.getByRole('alert').textContent).toContain('không đúng')
  expect(update).not.toHaveBeenCalled()
  await userEvent.type(screen.getByLabelText('Thêm người nhận'), '@X.vn')
  await userEvent.click(screen.getByRole('button', { name: 'Thêm email' }))
  expect(saved().recipient_emails).toEqual(['demo.learner@example.com', 'sai@x.vn'])

  await userEvent.click(screen.getByRole('button', { name: `Gỡ ${ME}` }))
  expect(saved().excluded_emails).toEqual([ME])

  const url = screen.getByLabelText<HTMLInputElement>('Địa chỉ web app trong email')
  expect(url.value).toBe(window.location.origin)
  await userEvent.clear(url)
  await userEvent.type(url, 'https://hoc.example.com/')
  await userEvent.click(screen.getByRole('button', { name: 'Lưu địa chỉ' }))
  expect(saved().app_url).toBe('https://hoc.example.com')

  rerender(<ClassNotifications view={view({ readOnly: true })} />)
  expect(screen.queryByText('Quản lý thông báo của lớp')).toBeNull()
})

it('links the progress file, explains a missing file and recognises a Viewer', async () => {
  auth.full = false
  vi.mocked(linkProgress).mockRejectedValueOnce(new DriveError('forbidden', '', 'file_not_picked'))
  render(<LearnerNotifications view={view({ mode: 'public', readOnly: true, progressFileId: 'P1' })} />)
  const choose = screen.getByRole('button', { name: 'Chọn file tiến độ' })
  await userEvent.click(choose)
  expect((await screen.findByRole('alert')).textContent).toContain('chưa chọn file')
  expect(screen.getByRole('link', { name: 'mở file tiến độ' }).getAttribute('href')).toContain('id=P1')
  vi.mocked(linkProgress).mockResolvedValueOnce(false)
  await userEvent.click(choose)
  expect(await screen.findByRole('button', { name: 'Copy Gmail gửi chủ lớp' })).toBeTruthy()
})

it('asks the owner to choose the manifest before managing', async () => {
  auth.full = false
  vi.mocked(openNotificationSettings).mockResolvedValue(false)
  vi.mocked(linkManifest).mockResolvedValue(true)
  render(<ClassNotifications view={view({ mode: 'public' })} />)
  await userEvent.click(await screen.findByRole('button', { name: 'Chọn file cài đặt lớp' }))
  expect(await screen.findByLabelText('Thêm người nhận')).toBeTruthy()
})
