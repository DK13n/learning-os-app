import { expect, it } from 'vitest'
import progressJson from '../../fixtures/demo_english/learner_progress.json'
import { learnerProgressSchema } from '../schemas'
import { calendarWeeks, conceptMastery } from './dashboard'

const progress = learnerProgressSchema.parse(progressJson)

it('lists the weakest concepts first', () => {
  const mastery = (score_pct: number) => ({ score_pct, attempts: 2, last_practiced_at: '2026-12-26' })
  const p = structuredClone(progress)
  p.summary.mastery_by_concept = { b: mastery(90), a: mastery(42.6), c: mastery(90) }
  p.summary.weak_concepts = ['a']
  expect(conceptMastery(p).map((c) => [c.concept, c.score, c.isWeak])).toEqual([
    ['a', 43, true],
    ['b', 90, false],
    ['c', 90, false],
  ])
})

it('lays out whole weeks from Monday with the activity of each day', () => {
  const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString()
  const p = structuredClone(progress)
  p.lesson_logs = []
  p.exercise_attempts = [at(20, 23), at(21, 0), at(21, 12)].map((attempted_at) => ({
    ...progress.exercise_attempts[0]!,
    attempted_at,
  }))
  // 23 December 2026 is a Wednesday.
  const weeks = calendarWeeks(p, 2, new Date(2026, 11, 23, 9))
  expect(weeks.map((w) => w.map((d) => d.date.getDate()))).toEqual([
    [14, 15, 16, 17, 18, 19, 20],
    [21, 22, 23, 24, 25, 26, 27],
  ])
  expect(weeks.flat().map((d) => d.count)).toEqual([0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 0, 0, 0, 0])
  expect(weeks[1]!.findIndex((d) => d.isToday)).toBe(2)
  expect(weeks[1]!.map((d) => d.isFuture)).toEqual([false, false, false, true, true, true, true])
  // On a Sunday the current week is still the one that began six days earlier.
  expect(calendarWeeks(p, 1, new Date(2026, 11, 27))[0]![0]!.date.getDate()).toBe(21)
})
