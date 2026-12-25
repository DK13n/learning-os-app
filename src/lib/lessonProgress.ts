import type { Block, ExerciseAttempt, InteractiveBlock, LearnerProgress, Lesson } from '../schemas'
import { interactiveBlockTypeSchema } from '../schemas'
import type { AttemptResult } from './grading/score'

export const isInteractive = (block: Block): block is InteractiveBlock =>
  interactiveBlockTypeSchema.safeParse(block.block_type).success

export const lessonExercises = (lesson: Lesson): InteractiveBlock[] =>
  [...lesson.sections.flatMap((s) => s.blocks), ...lesson.inline_exercises].filter(isInteractive)

/** Latest score of every exercise tried in this lesson. */
export function latestScores(progress: LearnerProgress, lessonId: string): Map<string, number> {
  const scores = new Map<string, number>()
  // Attempts are stored oldest first.
  for (const a of progress.exercise_attempts) {
    if (a.source_type === 'inline_lesson' && a.source_id === lessonId) {
      scores.set(a.exercise_id, a.score_pct)
    }
  }
  return scores
}

export function meanScore(scores: Iterable<number>): number | null {
  const all = [...scores]
  return all.length ? Math.round(all.reduce((sum, s) => sum + s, 0) / all.length) : null
}

export function toLessonAttempt(
  lesson: Lesson,
  block: InteractiveBlock,
  result: AttemptResult,
  seconds: number,
): ExerciseAttempt {
  return {
    ...result.extra,
    attempt_id: `att_${crypto.randomUUID()}`,
    exercise_id: block.block_id,
    source_type: 'inline_lesson',
    source_id: lesson.lesson_id,
    block_type: block.block_type,
    // Inline exercises carry no tags of their own.
    concept_tags: lesson.topic_tags,
    is_correct: result.isCorrect,
    score_pct: result.scorePct,
    time_spent_seconds: seconds,
    attempted_at: new Date().toISOString(),
    ...(result.selfRating && { self_rating: result.selfRating }),
  }
}
