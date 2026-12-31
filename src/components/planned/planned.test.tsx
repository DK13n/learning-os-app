// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DriveError, InvalidFileError } from '../../services/drive/errors'
import { pickClassFolder, pickCoursePlan } from '../../services/drive/picker'
import {
  createPlannedClass,
  findPlannedClasses,
  inspectFolder,
  openPlannedClass,
  previewPlan,
  type ChosenPlan,
} from '../../services/planned/open'
import { promptFor } from '../../services/planned/prompts'
import { PrivateClassSection } from './PrivateClassSection'

vi.mock('../../lib/sync', () => ({
  useAuthState: () => 'connected',
  useAccountEmail: () => 'owner@example.com',
}))
vi.mock('../GoogleConnect', () => ({ GoogleConnectButton: () => null }))
vi.mock('../../services/drive/picker', () => ({ pickClassFolder: vi.fn(), pickCoursePlan: vi.fn() }))
vi.mock('../../services/planned/open', () => ({
  createPlannedClass: vi.fn(),
  findPlannedClasses: vi.fn(),
  inspectFolder: vi.fn(),
  openPlannedClass: vi.fn(),
  previewPlan: vi.fn(),
}))

const folder = { id: 'FOLDER', name: 'Tiếng Anh', isShared: false, planIds: [] as string[] }
const chosen = {
  folder,
  fileId: 'PLAN',
  fileCount: 16,
  plan: { title: 'Tiếng Anh B1', weeks: [{ sessions: [{}, {}] }, { sessions: [{}] }] },
} as unknown as ChosenPlan
const onOpened = vi.fn()
const show = () => render(<PrivateClassSection onOpened={onOpened} aside={(work) => work()} />, { wrapper: MemoryRouter })
const click = async (name: string) =>
  userEvent.click(await screen.findByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(findPlannedClasses).mockResolvedValue([])
  vi.mocked(pickClassFolder).mockResolvedValue('FOLDER')
  vi.mocked(inspectFolder).mockResolvedValue({ folder })
  vi.mocked(pickCoursePlan).mockResolvedValue('PLAN')
  vi.mocked(previewPlan).mockResolvedValue(chosen)
  vi.mocked(openPlannedClass).mockImplementation((id) => Promise.resolve(id))
})
afterEach(cleanup)

it('asks for the folder, then for a plan in it, and creates only after a click', async () => {
  vi.mocked(createPlannedClass).mockResolvedValue('FOLDER')
  show()
  expect(screen.queryByRole('button', { name: /course_plan/ })).toBeNull()
  await click('Chọn thư mục lớp')
  expect(await screen.findByText(/2 tuần, 3 buổi học/)).toBeTruthy()
  expect(pickCoursePlan).toHaveBeenCalledWith('FOLDER')
  expect(createPlannedClass).not.toHaveBeenCalled()
  await click('Tạo lớp')
  await waitFor(() => expect(onOpened).toHaveBeenCalledWith('FOLDER'))
})

it('does not ask for a plan the app can already see', async () => {
  vi.mocked(inspectFolder).mockResolvedValue({ folder: { ...folder, planIds: ['SEEN'] } })
  show()
  await click('Chọn thư mục lớp')
  await screen.findByRole('button', { name: 'Tạo lớp' })
  expect(pickCoursePlan).not.toHaveBeenCalled()
  expect(vi.mocked(previewPlan).mock.lastCall![1]).toBe('SEEN')
})

it('opens the class the folder already has', async () => {
  vi.mocked(inspectFolder).mockResolvedValue({ existingId: 'FOLDER' })
  show()
  await click('Chọn thư mục lớp')
  await waitFor(() => expect(onOpened).toHaveBeenCalledWith('FOLDER'))
  expect(pickCoursePlan).not.toHaveBeenCalled()
  expect(createPlannedClass).not.toHaveBeenCalled()
})

it('offers the class made from the same plan instead of a second one', async () => {
  vi.mocked(previewPlan).mockResolvedValue({ ...chosen, existing: { folderId: 'OLD', title: 'Lớp cũ' } })
  show()
  await click('Chọn thư mục lớp')
  await click('Mở lớp đã tạo')
  await waitFor(() => expect(onOpened).toHaveBeenCalledWith('OLD'))
  expect(screen.queryByRole('button', { name: 'Tạo lớp' })).toBeNull()
})

it('explains why a folder or a plan is refused, and lets people choose again', async () => {
  vi.mocked(inspectFolder).mockRejectedValueOnce(new DriveError('forbidden', '', 'folder_occupied'))
  show()
  await click('Chọn thư mục lớp')
  expect((await screen.findByRole('alert')).textContent).toContain('không ghi đè')
  vi.mocked(previewPlan).mockRejectedValueOnce(new DriveError('forbidden', '', 'plan_outside_folder'))
  await click('Chọn thư mục lớp')
  expect((await screen.findByText(/không nằm trong thư mục lớp/))).toBeTruthy()
  await click('Chọn course_plan.json')
  expect(await screen.findByRole('button', { name: 'Tạo lớp' })).toBeTruthy()
})

it('lists what Gemini has to correct in the plan', async () => {
  const issues = [{ path: 'weeks[0].title', message: 'Thiếu tiêu đề' }]
  vi.mocked(previewPlan).mockRejectedValue(new InvalidFileError({ filename: 'course_plan.json', issues }))
  show()
  await click('Chọn thư mục lớp')
  expect(await screen.findByText('weeks[0].title: Thiếu tiêu đề')).toBeTruthy()
})

it('opens a class made on another device', async () => {
  vi.mocked(findPlannedClasses).mockResolvedValue([{ folderId: 'F2', title: 'Toán 9' }])
  show()
  await click('Mở lớp Toán 9')
  await waitFor(() => expect(onOpened).toHaveBeenCalledWith('F2'))
})

it('writes commands that name the write map and the skill', () => {
  expect(promptFor('lesson', 'MAP')).toMatch(/learning-lesson-author-v2[\s\S]*ID: MAP/)
  expect(promptFor('fix', 'MAP')).toContain('next.fix')
  expect(promptFor('schedule', 'MAP')).toMatch(/learning-pipeline-orchestrator-v2[\s\S]*ID: MAP/)
})
