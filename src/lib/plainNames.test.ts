import { expect, it } from 'vitest'
import type { RegistryIndex } from '../schemas'
import { auditTitle, fileLabel, lessonTitle, taskTime, taskTitle } from './plainNames'

const registry = {
  weeks: [{ lessons: [{ lesson_id: 'W01_S01', title: 'Lời đề nghị' }] }],
} as unknown as RegistryIndex

it('names a lesson by its title, else by its place in the course', () => {
  expect(lessonTitle(registry, 'W01_S01')).toBe('Lời đề nghị')
  expect(lessonTitle(registry, 'W02_S03')).toBe('Tuần 2, buổi 3')
  expect(lessonTitle(undefined, 'strange_code')).toBe('Bài học')
})

it('names what was checked without its code', () => {
  const groups = new Map([['vocab', 'Từ vựng']])
  const title = (target_type: 'lesson' | 'exercise_bank' | 'weekly_plan', target_id: string) =>
    auditTitle({ target_type, target_id }, registry, groups)
  expect(title('lesson', 'W01_S01')).toBe('Lời đề nghị')
  expect(title('exercise_bank', 'vocab')).toBe('Từ vựng')
  expect(title('exercise_bank', 'other_bank')).toBe('Bộ bài tập')
  expect(title('weekly_plan', 'W03_plan')).toBe('Kế hoạch tuần 3')
})

it.each([
  ['[LearningOS] English B1 - Ke hoach tuan', 'Lập kế hoạch tuần'],
  ['[LearningOS] Kế hoạch tuần', 'Lập kế hoạch tuần'],
  ['[LearningOS] English B1 - Tao bai & Thong bao hoc', 'Soạn bài và báo lịch học'],
  ['[LearningOS] English B1 - Ôn tập tháng', 'Ôn tập tháng'],
  ['[LearningOS]', 'Việc theo lịch'],
])('cleans the task name %s', (name, title) => {
  expect(taskTitle({ name }, 'English B1')).toBe(title)
})

it('says when a task runs, and nothing for an unknown rhythm', () => {
  expect(taskTime({ cadence: 'study_days', days: ['Mon', 'Sun'] })).toBe('Thứ 2, Chủ nhật')
  expect(taskTime({ cadence: 'weekly' })).toBe('Hằng tuần')
  expect(taskTime({ cadence: 'cron_0_7' })).toBe('')
})

it('describes files in words', () => {
  expect(fileLabel('W01_S02_lesson.json')).toBe('Bài học tuần 1, buổi 2')
  expect(fileLabel('W04_plan.json')).toBe('Kế hoạch tuần 4')
  expect(fileLabel('something_new.json')).toBe('Dữ liệu của lớp')
})
