import { expect, it } from 'vitest'
import lessonJson from '../../fixtures/demo_english/W01_S01_lesson.json'
import { exerciseAttemptSchema, lessonSchema } from '../schemas'
import { mergeLearnerProgress, emptyProgress } from '../services/drive/progressMerge'
import { latestScores, lessonExercises, meanScore, toLessonAttempt } from './lessonProgress'

const lesson = lessonSchema.parse(lessonJson)

it('finds the exercises of a lesson', () => {
  expect(lessonExercises(lesson).map((e) => e.block_id)).toEqual(['ex1', 'ex2', 'ex3'])
})

it('builds valid attempts and keeps the latest score', () => {
  const [mcq] = lessonExercises(lesson)
  const attempts = [40, 100].map((scorePct, i) => ({
    ...toLessonAttempt(lesson, mcq!, { scorePct, isCorrect: scorePct === 100, extra: { note: 1 } }, 7),
    attempted_at: new Date(1e12 + i).toISOString(),
  }))
  attempts.forEach((a) => expect(exerciseAttemptSchema.parse(a)).toEqual(a))
  expect(attempts[0]).toMatchObject({ exercise_id: 'ex1', source_id: 'W01_S01', concept_tags: lesson.topic_tags })
  const progress = mergeLearnerProgress(
    emptyProgress('p', 3),
    attempts.map((attempt) => ({ kind: 'attempt', attempt })),
  )
  expect(latestScores(progress, 'W01_S01')).toEqual(new Map([['ex1', 100]]))
  expect(latestScores(progress, 'other').size).toBe(0)
  expect(meanScore([100, 51])).toBe(76)
  expect(meanScore([])).toBeNull()
})
