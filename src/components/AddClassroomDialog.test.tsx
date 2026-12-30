// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Classroom } from '../services/cache/db'
import { addClassroom } from '../services/drive/classroomSync'
import { DriveError } from '../services/drive/errors'
import { openPrivateFolder } from '../services/drive/linkFiles'
import { AddClassroomDialog } from './AddClassroomDialog'

const auth = vi.hoisted(() => ({ state: 'connected' }))
vi.mock('../lib/sync', () => ({ useAuthState: () => auth.state, connectGoogle: vi.fn() }))
vi.mock('../lib/useClassroom', () => ({ useClassrooms: () => [] }))
vi.mock('../services/drive/googleAuth', () => ({ preloadGoogleAuth: () => Promise.resolve() }))
vi.mock('../services/drive/classroomSync', () => ({ addClassroom: vi.fn() }))
vi.mock('../services/drive/linkFiles', () => ({ openPrivateFolder: vi.fn() }))

const show = () =>
  render(
    <MemoryRouter initialEntries={['/?addFolder=FOLDER_1']}>
      <Routes>
        <Route path="/" element={<AddClassroomDialog />} />
        <Route path="/classrooms/:id/roadmap" element={<p>Đã mở lớp</p>} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  auth.state = 'connected'
  // jsdom does not implement modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
  vi.mocked(addClassroom).mockReset().mockRejectedValue(new DriveError('private_folder', ''))
  vi.mocked(openPrivateFolder).mockReset()
})
afterEach(cleanup)

it('offers sign-in for a private class', async () => {
  auth.state = 'signed_out'
  vi.mocked(addClassroom).mockRejectedValue(new DriveError('auth_required', ''))
  show()
  expect(await screen.findByRole('button', { name: 'Đăng nhập rồi thêm lớp' })).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Chọn file của lớp' })).toBeNull()
})

it('steps aside for Google’s window, comes back after a failure and then opens the class', async () => {
  const user = userEvent.setup()
  const wasOpen: boolean[] = []
  const dialog = () => document.querySelector('dialog')!
  vi.mocked(openPrivateFolder)
    .mockImplementationOnce(() => {
      wasOpen.push(dialog().open)
      return Promise.reject(new DriveError('forbidden', '', 'registry_not_picked'))
    })
    .mockResolvedValueOnce({ id: 'FOLDER_1' } as Classroom)
  show()
  await user.click(await screen.findByRole('button', { name: 'Chọn file của lớp' }))
  expect(wasOpen).toEqual([false])
  await waitFor(() => expect(dialog().open).toBe(true))
  expect(screen.getByRole('alert').textContent).toContain('chưa chọn file 00_Registry_Index.json')

  await user.click(screen.getByRole('button', { name: 'Chọn file của lớp' }))
  expect(await screen.findByText('Đã mở lớp')).toBeTruthy()
  expect(openPrivateFolder).toHaveBeenCalledWith('FOLDER_1')
})
