// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { InvalidFileError } from '../../services/drive/errors'
import { pickCoursePlan } from '../../services/drive/picker'
import {
  createPlannedClass,
  findPlannedClasses,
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
vi.mock('../../services/drive/picker', () => ({ pickCoursePlan: vi.fn() }))
vi.mock('../../services/planned/open', () => ({
  createPlannedClass: vi.fn(),
  findPlannedClasses: vi.fn(),
  openPlannedClass: vi.fn(),
  previewPlan: vi.fn(),
}))

const chosen = {
  fileId: 'PLAN',
  fileCount: 16,
  plan: { title: 'Tiếng Anh B1', weeks: [{ sessions: [{}, {}] }, { sessions: [{}] }] },
} as unknown as ChosenPlan
const onOpened = vi.fn()
const show = () => render(<PrivateClassSection onOpened={onOpened} aside={(work) => work()} />)
const click = async (name: string) =>
  userEvent.click(await screen.findByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(findPlannedClasses).mockResolvedValue([])
  vi.mocked(pickCoursePlan).mockResolvedValue('PLAN')
  vi.mocked(previewPlan).mockResolvedValue(chosen)
})
afterEach(cleanup)

it('shows what will be created and creates it only after a click', async () => {
  vi.mocked(createPlannedClass).mockResolvedValue({ id: 'FOLDER' } as never)
  show()
  await click('Chọn course_plan.json')
  expect(await screen.findByText('2 tuần, 3 buổi học')).toBeTruthy()
  expect(createPlannedClass).not.toHaveBeenCalled()
  await click('Tạo lớp')
  await waitFor(() => expect(onOpened).toHaveBeenCalledWith('FOLDER'))
})

it('opens the class again instead of making a second one from the same plan', async () => {
  vi.mocked(previewPlan).mockResolvedValue({ ...chosen, existingId: 'OLD' })
  vi.mocked(openPlannedClass).mockResolvedValue({ id: 'OLD' } as never)
  show()
  await click('Chọn course_plan.json')
  await click('Mở lớp đã tạo')
  await waitFor(() => expect(onOpened).toHaveBeenCalledWith('OLD'))
  expect(screen.queryByRole('button', { name: 'Tạo lớp' })).toBeNull()
})

it('lists what Gemini has to correct in the plan', async () => {
  const issues = [{ path: 'weeks[0].title', message: 'Thiếu tiêu đề' }]
  vi.mocked(previewPlan).mockRejectedValue(new InvalidFileError({ filename: 'course_plan.json', issues }))
  show()
  await click('Chọn course_plan.json')
  expect(await screen.findByText('weeks[0].title: Thiếu tiêu đề')).toBeTruthy()
})

it('opens a class made on another device', async () => {
  vi.mocked(findPlannedClasses).mockResolvedValue([{ folderId: 'F2', title: 'Toán 9' }])
  vi.mocked(openPlannedClass).mockResolvedValue({ id: 'F2' } as never)
  show()
  await click('Mở lớp Toán 9')
  await waitFor(() => expect(onOpened).toHaveBeenCalledWith('F2'))
})

it('writes commands that name the write map and the skill', () => {
  expect(promptFor('lesson', 'MAP')).toMatch(/learning-lesson-author-v2[\s\S]*ID: MAP/)
  expect(promptFor('fix', 'MAP')).toContain('next.fix')
})
