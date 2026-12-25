import { z } from 'zod'
import {
  difficultySchema,
  fileHeader,
  interactiveBlockTypeSchema,
  percentSchema,
  weekNumberSchema,
} from './common'

/** Files in 04_Logs/. Only learner_progress.json is ever written by the app. */

export const registeredLearnerSchema = z
  .object({
    email: z.string(),
    name: z.string().optional(),
    notify: z.boolean().optional(),
    role: z.enum(['owner', 'learner']).optional(),
    joined_at: z.string().optional(),
    last_active_at: z.string().optional(),
  })
  .passthrough()

export const lessonLogSchema = z
  .object({
    log_id: z.string().optional(),
    session_id: z.string().optional(),
    learner_email: z.string().optional(),
    lesson_id: z.string(),
    week_number: weekNumberSchema,
    status: z.enum(['in_progress', 'completed']),
    started_at: z.string(),
    completed_at: z.string().nullable().optional(),
    time_spent_seconds: z.number().int().min(0),
    inline_accuracy_pct: percentSchema.nullable().optional(),
    confidence_rating: z.number().int().min(1).max(5).nullable().optional(),
    notes: z.string().optional(),
  })
  .passthrough()

export const exerciseAttemptSchema = z
  .object({
    attempt_id: z.string(),
    learner_email: z.string().optional(),
    exercise_id: z.string(),
    source_type: z.enum(['inline_lesson', 'exercise_bank']),
    source_id: z.string(),
    block_type: interactiveBlockTypeSchema,
    concept_tags: z.array(z.string()),
    is_correct: z.boolean(),
    score_pct: percentSchema,
    time_spent_seconds: z.number().int().min(0),
    attempted_at: z.string(),
    self_rating: z.enum(['again', 'hard', 'good', 'easy']).optional(),
  })
  .passthrough()

export const learnerProgressSchema = z
  .object({
    ...fileHeader('learner_progress'),
    revision: z.number().int().min(1),
    updated_at: z.string(),
    registered_learners: z.array(registeredLearnerSchema).optional(),
    summary: z
      .object({
        total_sessions_completed: z.number().int().min(0),
        total_exercises_attempted: z.number().int().min(0),
        average_accuracy_pct: percentSchema,
        current_streak_days: z.number().int().min(0),
        recommended_difficulty: difficultySchema,
        mastery_by_concept: z.record(
          z.string(),
          z
            .object({
              score_pct: percentSchema,
              attempts: z.number().int().min(0),
              last_practiced_at: z.string(),
            })
            .passthrough(),
        ),
        weak_concepts: z.array(z.string()),
      })
      .passthrough(),
    lesson_logs: z.array(lessonLogSchema),
    exercise_attempts: z.array(exerciseAttemptSchema),
  })
  .passthrough()

export const contentLedgerSchema = z
  .object({
    ...fileHeader('content_ledger'),
    updated_at: z.string(),
    covered_weeks: z.array(weekNumberSchema),
    lessons_index: z.array(
      z
        .object({
          lesson_id: z.string(),
          week_number: weekNumberSchema,
          title: z.string(),
          topic_tags: z.array(z.string()),
          file_id: z.string().optional(),
          published_at: z.string(),
        })
        .passthrough(),
    ),
    exercises_index: z.array(
      z
        .object({
          exercise_id: z.string(),
          group_slug: z.string(),
          block_type: interactiveBlockTypeSchema,
          concept_tags: z.array(z.string()),
          prompt_fingerprint: z.string().optional(),
          created_at: z.string(),
        })
        .passthrough(),
    ),
  })
  .passthrough()

const layerScore = (max: number) => z.number().int().min(0).max(max)

export const qaAuditLogSchema = z
  .object({
    ...fileHeader('qa_audit_log'),
    updated_at: z.string(),
    entries: z.array(
      z
        .object({
          audit_id: z.string(),
          audited_at: z.string(),
          target_type: z.enum(['lesson', 'exercise_bank', 'weekly_plan']),
          target_id: z.string(),
          decision: z.enum(['PASS', 'REVISED_PASS', 'REJECTED']),
          total_score: z.number().int().min(0).max(100),
          layer_scores: z
            .object({
              schema_syntax: layerScore(25),
              factual_accuracy: layerScore(45),
              anti_duplication: layerScore(15),
              level_fit: layerScore(15),
            })
            .passthrough(),
          issues_found: z.array(z.string()).optional(),
          revisions_applied: z.array(z.string()).optional(),
          verifier_note: z.string().optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough()

export const pipelineConfigSchema = z
  .object({
    ...fileHeader('pipeline_config'),
    updated_at: z.string(),
    status: z.enum(['pending_orchestration', 'active', 'paused']),
    core_skills: z.array(z.string()),
    custom_skills: z.array(z.string()),
    scheduled_tasks: z.array(
      z
        .object({
          task_id: z.string(),
          name: z.string(),
          cadence: z.string(),
          days: z.array(z.string()).optional(),
          prompt_summary: z.string().optional(),
          enabled: z.boolean(),
        })
        .passthrough(),
    ),
  })
  .passthrough()

export type RegisteredLearner = z.infer<typeof registeredLearnerSchema>
export type LessonLog = z.infer<typeof lessonLogSchema>
export type ExerciseAttempt = z.infer<typeof exerciseAttemptSchema>
export type LearnerProgress = z.infer<typeof learnerProgressSchema>
export type ContentLedger = z.infer<typeof contentLedgerSchema>
export type QaAuditLog = z.infer<typeof qaAuditLogSchema>
export type PipelineConfig = z.infer<typeof pipelineConfigSchema>
