// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { celebrated } from '../lib/effects'
import type { ClassroomView } from '../lib/useClassroom'
import { StreakCard } from './Streak'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const exercises = (count: number, attempted_at: string) =>
  Array.from({ length: count }, (_, i) => ({
    attempt_id: `att_${attempted_at}_${i}`,
    exercise_id: `ex${i}`,
    source_id: 'W01_S01',
    attempted_at,
  }))

const viewWith = (streak: number, days: string[]) =>
  ({
    classroom: { id: 'C1' },
    streak,
    progress: {
      lesson_logs: [],
      exercise_attempts: days.flatMap((attempted_at) => exercises(5, attempted_at)),
    },
  }) as unknown as ClassroomView

const renderOn = (now: Date, view: ClassroomView) => {
  vi.useFakeTimers({ now, toFake: ['Date'] })
  render(<StreakCard view={view} />)
  return within(screen.getByRole('list')).getAllByRole('listitem')
}

// A Wednesday.
const NOW = new Date(2026, 11, 30, 12)
const at = (day: number) => new Date(2026, 11, day, 9).toISOString()

it('fills in the days of this week that had enough exercises', () => {
  const days = renderOn(NOW, viewWith(2, [at(29), at(30)]))
  expect(days.map((d) => d.textContent)).toEqual([
    'T2, chưa đủ bài',
    'T3, đã đủ bài',
    'T4, đã đủ bài',
    'T5, chưa đủ bài',
    'T6, chưa đủ bài',
    'T7, chưa đủ bài',
    'CN, chưa đủ bài',
  ])
  expect(days.findIndex((d) => d.getAttribute('aria-current') === 'date')).toBe(2)
  screen.getByText('Hôm nay đã đủ bài')
})

it('says when today is still needed to keep the streak', () => {
  renderOn(NOW, viewWith(1, [at(29)]))
  screen.getByText('Làm 5 bài tập hôm nay để giữ chuỗi')
})

it('counts down the exercises left today', () => {
  const view = viewWith(1, [at(29)])
  view.progress.exercise_attempts.push(...(exercises(3, at(30)) as never[]))
  const days = renderOn(NOW, view)
  screen.getByText('Làm thêm 2 bài tập hôm nay để giữ chuỗi')
  expect(days[2]!.textContent).toBe('T4, chưa đủ bài')
})

it('invites to start when there is no streak', () => {
  renderOn(NOW, viewWith(0, []))
  screen.getByText('Làm 5 bài tập hôm nay để bắt đầu chuỗi')
})

it('celebrates a finished day once, and not the days before it', () => {
  celebrated.update({ C1: 0 })
  const isNew = (day: HTMLElement) => day.querySelector('.piece-new') !== null
  expect(renderOn(NOW, viewWith(1, [at(29)])).some(isNew)).toBe(false)
  cleanup()
  expect(renderOn(NOW, viewWith(2, [at(29), at(30)])).map(isNew).indexOf(true)).toBe(2)
  cleanup()
  expect(renderOn(NOW, viewWith(2, [at(29), at(30)])).some(isNew)).toBe(false)
})
