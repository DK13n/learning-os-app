import { describe, expect, it } from 'vitest'
import { learnerProgressSchema, type ExerciseAttempt, type LessonLog } from '../../schemas'
import type { ProgressDelta } from '../cache/db'
import { calendarWeeks, conceptMastery } from '../../lib/dashboard'
import {
  currentStreak,
  emptyProgress,
  isSyntheticTestAttempt,
  learnerView,
  MAX_STORED_ATTEMPTS,
  mergeLearnerProgress,
} from './progressMerge'

const attempt = (id: string, score: number, extra: Partial<ExerciseAttempt> = {}): ProgressDelta => ({
  kind: 'attempt',
  attempt: {
    attempt_id: id,
    exercise_id: 'ex',
    source_type: 'inline_lesson',
    source_id: 'W01_S01',
    block_type: 'mcq',
    concept_tags: ['algebra'],
    is_correct: score === 100,
    score_pct: score,
    time_spent_seconds: 5,
    attempted_at: '2026-12-20T12:00:00Z',
    ...extra,
  },
})
const lesson = (extra: Partial<LessonLog>): ProgressDelta => ({
  kind: 'lesson',
  log: {
    lesson_id: 'W01_S01',
    week_number: 1,
    status: 'in_progress',
    started_at: '2026-12-20T12:00:00Z',
    time_spent_seconds: 60,
    ...extra,
  },
})
/** Different exercises done on one day. */
const studyDay = (d: number, count = 5, extra: Partial<ExerciseAttempt> = {}) =>
  Array.from({ length: count }, (_, i) =>
    attempt(`d${d}-${i}`, 0, { exercise_id: `ex${i}`, attempted_at: day(d), ...extra }),
  )
const base = emptyProgress('p', 5)
const day = (n: number) => new Date(2026, 0, n, 12).toISOString()

describe('mergeLearnerProgress', () => {
  it('updates totals, mastery and weak concepts, and stays schema-valid', () => {
    const merged = mergeLearnerProgress(base, [
      attempt('a', 100),
      attempt('b', 0, { concept_tags: ['algebra', 'graphs'] }),
    ])
    expect(learnerProgressSchema.parse(merged).summary).toMatchObject({
      total_exercises_attempted: 2,
      average_accuracy_pct: 50,
      weak_concepts: ['algebra', 'graphs'],
      mastery_by_concept: { algebra: { score_pct: 50, attempts: 2 }, graphs: { attempts: 1 } },
    })
  })

  it('ignores attempts it already has and does not modify its input', () => {
    const before = structuredClone(base)
    const once = mergeLearnerProgress(base, [attempt('a', 100)])
    expect(mergeLearnerProgress(once, [attempt('a', 100), attempt('a', 0)])).toEqual(once)
    expect(base).toEqual(before)
  })

  it('gives the same result whichever device syncs first', () => {
    const a = [attempt('a', 100, { attempted_at: day(1) }), lesson({ time_spent_seconds: 90 })]
    const b = [attempt('b', 40, { attempted_at: day(2) }), lesson({ completed_at: day(2), status: 'completed' })]
    expect(mergeLearnerProgress(mergeLearnerProgress(base, a), b)).toEqual(mergeLearnerProgress(mergeLearnerProgress(base, b), a))
  })

  it('keeps the latest completion and the longest time of a lesson', () => {
    const merged = mergeLearnerProgress(base, [
      lesson({ status: 'completed', completed_at: day(5), confidence_rating: 4 }),
      lesson({ status: 'completed', completed_at: day(3), confidence_rating: 2, time_spent_seconds: 999 }),
      lesson({ status: 'in_progress' }),
    ])
    expect(merged.lesson_logs).toHaveLength(1)
    expect(merged.lesson_logs[0]).toMatchObject({
      status: 'completed',
      completed_at: day(5),
      confidence_rating: 4,
      time_spent_seconds: 999,
    })
    expect(merged.summary.total_sessions_completed).toBe(1)
  })

  it('caps history but keeps counting', () => {
    const many = Array.from({ length: MAX_STORED_ATTEMPTS + 20 }, (_, i) =>
      attempt(`a${i}`, 100, { attempted_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString() }),
    )
    const merged = mergeLearnerProgress(base, many)
    expect(merged.exercise_attempts).toHaveLength(MAX_STORED_ATTEMPTS)
    expect(merged.exercise_attempts[0]!.attempt_id).toBe('a20')
    expect(merged.summary.total_exercises_attempted).toBe(MAX_STORED_ATTEMPTS + 20)
    expect(merged.summary.mastery_by_concept.algebra!.attempts).toBe(MAX_STORED_ATTEMPTS + 20)
  })

  it('counts consecutive days with enough exercises', () => {
    const streak = (...deltas: ProgressDelta[]) =>
      mergeLearnerProgress(base, deltas).summary.current_streak_days
    const two = [...studyDay(1), ...studyDay(2)]
    expect(streak(...two, ...studyDay(3))).toBe(3)
    expect(streak(...studyDay(1), ...studyDay(3), ...studyDay(4))).toBe(2)
    // Too few, the same exercise again and again, answers only looked at, or a lesson ticked off.
    expect(streak(...two, ...studyDay(3, 4))).toBe(2)
    expect(streak(...two, ...studyDay(3, 9, { exercise_id: 'same' }))).toBe(2)
    expect(streak(...two, ...studyDay(3, 5, { solution_viewed: true }))).toBe(2)
    expect(streak(...two, lesson({ status: 'completed', completed_at: day(3) }))).toBe(2)
    // Lessons may use the same IDs.
    expect(streak(...two, ...studyDay(3, 4), attempt('x', 0, { exercise_id: 'ex0', source_id: 'W01_S02', attempted_at: day(3) }))).toBe(3)
  })

  it('shows a streak as lost after a missed day', () => {
    const progress = mergeLearnerProgress(base, [...studyDay(1), ...studyDay(2), ...studyDay(3, 1)])
    expect(currentStreak(progress, Date.parse(day(3)))).toBe(2)
    expect(currentStreak(progress, Date.parse(day(4)))).toBe(0)
    expect(currentStreak(base)).toBe(0)
  })

  it.each([
    [100, 6],
    [75, 5],
    [30, 4],
  ])('moves difficulty one step after ten attempts at %i%%', (score, expected) => {
    const ten = Array.from({ length: 10 }, (_, i) => attempt(`a${i}`, score))
    expect(mergeLearnerProgress(base, ten.slice(1)).summary.recommended_difficulty).toBe(5)
    expect(mergeLearnerProgress(base, ten).summary.recommended_difficulty).toBe(expected)
  })
})

describe('connection tests', () => {
  const real = attempt('real', 80, { attempted_at: day(3) })
  const tests = [
    attempt('x1', 0, { exercise_id: 'connection-test', concept_tags: ['connection'], attempted_at: day(1) }),
    attempt('x2', 0, { source_id: 'connection-test', attempted_at: day(2) }),
    attempt('test-1', 0, { attempted_at: day(4) }),
  ]
  const attemptOf = (d: ProgressDelta) => (d.kind === 'attempt' ? d.attempt : undefined)!

  it('recognises every form and nothing else', () => {
    expect(tests.map((d) => isSyntheticTestAttempt(attemptOf(d)))).toEqual([true, true, true])
    expect(isSyntheticTestAttempt(attemptOf(real))).toBe(false)
    expect(isSyntheticTestAttempt(attemptOf(attempt('latest-test-1', 1)))).toBe(false)
  })

  it('never counts them, whether new or already in the file', () => {
    const clean = mergeLearnerProgress(base, [real]).summary
    expect(clean).toMatchObject({ total_exercises_attempted: 1, average_accuracy_pct: 80, current_streak_days: 0, weak_concepts: [] })
    expect(mergeLearnerProgress(base, [real, ...tests]).summary).toEqual(clean)
    // A file whose stored summary was already skewed by them is repaired.
    const skewed = {
      ...base,
      exercise_attempts: tests.map(attemptOf),
      summary: {
        ...base.summary,
        total_exercises_attempted: 3,
        weak_concepts: ['connection', 'algebra'],
        mastery_by_concept: { connection: { score_pct: 0, attempts: 1, last_practiced_at: day(1) } },
      },
    }
    expect(mergeLearnerProgress(skewed, [real]).summary).toEqual(clean)
  })

  it('does not let them fill up a day', () => {
    const almost = [...studyDay(3, 4), attempt('test-2', 0, { exercise_id: 'ex9', attempted_at: day(3) })]
    expect(mergeLearnerProgress(base, almost).summary.current_streak_days).toBe(0)
  })

  it('leaves them out of what the dashboard shows', () => {
    const view = learnerView(mergeLearnerProgress(base, [real, ...tests]), undefined)
    expect(view.exercise_attempts.map((a) => a.attempt_id)).toEqual(['real'])
    expect(conceptMastery(view).map((c) => c.concept)).toEqual(['algebra'])
    const active = calendarWeeks(view, 3, new Date(2026, 0, 5)).flat().filter((d) => d.count)
    expect(active.map((d) => d.date.getDate())).toEqual([3])
  })
})

describe('several learners', () => {
  const by = (learner_email: string) => ({ learner_email })

  it('keeps a log per learner and counts the lesson once', () => {
    const done = { status: 'completed', completed_at: day(2) } as const
    const merged = mergeLearnerProgress(base, [
      lesson({ ...done }),
      lesson({ ...done, ...by('a@x.vn') }),
      lesson({ ...done, ...by('A@x.vn '), time_spent_seconds: 90 }),
      lesson(by('b@x.vn')),
    ])
    expect(merged.lesson_logs).toHaveLength(3)
    expect(merged.summary.total_sessions_completed).toBe(1)
  })

  it('separates logs with different log_id', () => {
    const merged = mergeLearnerProgress(base, [lesson({ log_id: '1' }), lesson({ log_id: '2' }), lesson({ log_id: '1' })])
    expect(merged.lesson_logs).toHaveLength(2)
  })

  it('keeps the newest version of an attempt', () => {
    const once = mergeLearnerProgress(base, [attempt('a', 0, { attempted_at: day(1) })])
    const twice = mergeLearnerProgress(once, [attempt('a', 100, { attempted_at: day(2) })])
    expect(twice.summary).toMatchObject({ total_exercises_attempted: 1, average_accuracy_pct: 100 })
  })

  it('does not let one learner push out the history of another', () => {
    const many = Array.from({ length: MAX_STORED_ATTEMPTS + 50 }, (_, i) => attempt(`m${i}`, 100, { ...by('a@x.vn'), attempted_at: day(20) }))
    const merged = mergeLearnerProgress(base, [attempt('old', 50, { ...by('b@x.vn'), attempted_at: day(1) }), ...many])
    expect(merged.exercise_attempts).toHaveLength(MAX_STORED_ATTEMPTS + 1)
    expect(learnerView(merged, 'b@x.vn').summary.average_accuracy_pct).toBe(50)
  })

  it('gives old records to the owner once people have registered', () => {
    const old = mergeLearnerProgress(base, [attempt('old', 100), lesson({ status: 'completed' })])
    expect(learnerView(old, 'a@x.vn').exercise_attempts).toHaveLength(1)
    const joined = mergeLearnerProgress(old, [
      { kind: 'learner', learner: { email: 'A@x.vn', role: 'owner' } },
      { kind: 'learner', learner: { email: 'b@x.vn' } },
      { kind: 'learner', learner: { email: 'not an email' } },
    ])
    expect(joined.registered_learners).toMatchObject([
      { email: 'a@x.vn', role: 'owner', notify: true },
      { email: 'b@x.vn', role: 'learner', notify: true },
    ])
    expect(learnerView(joined, 'a@x.vn').exercise_attempts).toHaveLength(1)
    expect(learnerView(joined, 'b@x.vn').exercise_attempts).toHaveLength(0)
    expect(learnerView(joined, 'b@x.vn').summary.total_sessions_completed).toBe(0)
  })
})
