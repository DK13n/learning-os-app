import { z } from 'zod'
import { blockSchema, interactiveBlockSchema } from './blocks'
import { blockTypeSchema, difficultySchema, fileHeader, weekNumberSchema } from './common'

/**
 * Files authored by the Gemini agents and read-only for the app.
 * Where schemas/*.schema.json leaves an item untyped (registry weeks/banks, lesson sections,
 * manifest sub-objects), only the fields the app depends on are required.
 */

export const notificationConfigSchema = z
  .object({
    enabled: z.boolean(),
    channel: z.string(),
    /** Older files say `self`: the account that runs Gemini. */
    recipient_email: z.string().optional(),
    recipient_emails: z.array(z.string()).optional(),
    auto_sync_drive_permissions: z.boolean().optional(),
    auto_collect_learner_emails: z.boolean().optional(),
    excluded_emails: z.array(z.string()).optional(),
    style: z.string(),
    app_url: z.string().optional(),
  })
  .passthrough()

export const projectManifestSchema = z
  .object({
    ...fileHeader('project_manifest'),
    project_id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(2),
    subtitle: z.string().optional(),
    subject_domain: z.enum(['language', 'math', 'programming', 'science', 'business', 'general']),
    icon: z.string().optional(),
    theme_color: z.string().optional(),
    drive_root_folder_id: z.string(),
    folder_ids: z
      .object({
        weekly_plans: z.string(),
        lessons: z.string(),
        visual_exercises: z.string(),
        logs: z.string(),
      })
      .passthrough(),
    language: z.object({ instruction_lang: z.string(), target_lang: z.string() }).passthrough(),
    learner_profile: z
      .object({
        current_level: z.string(),
        target_level: z.string(),
        daily_minutes: z.number(),
        sessions_per_week: z.number(),
        preferred_days: z.array(z.string()),
      })
      .passthrough(),
    curriculum_roadmap: z
      .object({
        total_weeks: z.number(),
        progression_strategy: z.string(),
        milestones: z.array(z.object({}).passthrough()),
      })
      .passthrough(),
    lesson_blueprint: z
      .object({
        structure_sections: z.array(z.string()),
        target_duration_minutes: z.number(),
        enabled_block_types: z.array(blockTypeSchema),
        exercise_groups: z.array(
          z
            .object({
              slug: z.string(),
              title: z.string(),
              description: z.string().optional(),
              preferred_block_types: z.array(blockTypeSchema).optional(),
            })
            .passthrough(),
        ),
      })
      .passthrough(),
    knowledge_verification_policy: z
      .object({
        strictness_level: z.enum(['standard', 'strict', 'academic']),
        authoritative_sources: z.array(z.string()).min(1),
        mandatory_checks: z.array(z.string()).min(1),
        forbidden_patterns: z.array(z.string()),
        require_source_citation: z.boolean(),
        minimum_qa_score: z.number().int().min(70).max(100),
      })
      .passthrough(),
    notification_config: notificationConfigSchema,
  })
  .passthrough()

export const registryIndexSchema = z
  .object({
    ...fileHeader('registry_index'),
    revision: z.number().int().min(1),
    updated_at: z.string(),
    manifest_file_id: z.string(),
    current_week: z.number().int().min(0),
    weeks: z.array(
      z
        .object({
          week_number: weekNumberSchema,
          plan_file_id: z.string(),
          plan_updated_at: z.string().optional(),
          title: z.string().optional(),
          lessons: z.array(
            z
              .object({
                lesson_id: z.string(),
                session_number: z.number().int().min(1),
                title: z.string(),
                file_id: z.string().nullable(),
                updated_at: z.string().optional(),
                status: z.string(),
                difficulty: z.number().optional(),
                estimated_minutes: z.number().optional(),
              })
              .passthrough(),
          ),
        })
        .passthrough(),
    ),
    exercise_banks: z.array(
      z
        .object({
          group_slug: z.string(),
          title: z.string(),
          file_id: z.string(),
          updated_at: z.string().optional(),
          item_count: z.number().int().min(0).optional(),
        })
        .passthrough(),
    ),
    logs: z
      .object({
        content_ledger_file_id: z.string(),
        learner_progress_file_id: z.string(),
        qa_audit_log_file_id: z.string(),
        pipeline_config_file_id: z.string(),
      })
      .passthrough(),
  })
  .passthrough()

export const weeklyPlanSchema = z
  .object({
    ...fileHeader('weekly_plan'),
    week_number: weekNumberSchema,
    title: z.string().min(2),
    date_range: z
      .object({ start: z.string().optional(), end: z.string().optional() })
      .passthrough()
      .optional(),
    difficulty_level: difficultySchema,
    adaptation_notes: z.string(),
    remedial_focus: z.array(z.string()),
    sessions: z
      .array(
        z
          .object({
            lesson_id: z.string(),
            session_number: z.number().int().min(1),
            scheduled_day: z.string(),
            title: z.string(),
            objectives: z.array(z.string()),
            topic_tags: z.array(z.string()),
            is_remedial: z.boolean(),
            estimated_minutes: z.number().int().min(5),
            status: z.enum(['planned', 'published', 'completed']),
            lesson_file_id: z.string().nullable().optional(),
          })
          .passthrough(),
      )
      .min(1),
    exercise_targets: z.array(
      z
        .object({
          group_slug: z.string(),
          target_new_items: z.number().int().min(0),
          focus_concepts: z.array(z.string()),
          preferred_block_types: z.array(blockTypeSchema),
        })
        .passthrough(),
    ),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .passthrough()

export const lessonSchema = z
  .object({
    ...fileHeader('lesson'),
    lesson_id: z.string(),
    week_number: weekNumberSchema,
    session_number: z.number().int().min(1),
    title: z.string(),
    subtitle: z.string().optional(),
    status: z.enum(['draft', 'published']),
    difficulty_level: difficultySchema,
    estimated_minutes: z.number(),
    topic_tags: z.array(z.string()),
    prerequisites: z.array(z.string()).optional(),
    learning_objectives: z.array(z.string()),
    sections: z
      .array(
        z
          .object({
            section_id: z.string(),
            title: z.string(),
            section_type: z.string(),
            blocks: z.array(blockSchema),
          })
          .passthrough(),
      )
      .min(1),
    inline_exercises: z.array(blockSchema),
    references: z.array(
      z
        .object({
          title: z.string(),
          source: z.string().optional(),
          url: z.string().optional(),
          note: z.string().optional(),
        })
        .passthrough(),
    ),
    qa_metadata: z
      .object({
        verified_at: z.string(),
        qa_score: z.number(),
        checks_passed: z.array(z.string()),
        verifier_note: z.string().optional(),
      })
      .passthrough(),
  })
  .passthrough()

export const exerciseBankSchema = z
  .object({
    ...fileHeader('exercise_bank'),
    group_slug: z.string(),
    group_title: z.string(),
    description: z.string(),
    updated_at: z.string(),
    items: z.array(
      z
        .object({
          exercise_id: z.string(),
          source_lesson_id: z.string(),
          week_number: weekNumberSchema,
          difficulty_level: difficultySchema,
          concept_tags: z.array(z.string()),
          created_at: z.string(),
          qa_score: z.number().int().min(0).max(100).optional(),
          block: interactiveBlockSchema,
        })
        .passthrough(),
    ),
  })
  .passthrough()

export type NotificationConfig = z.infer<typeof notificationConfigSchema>
export type ProjectManifest = z.infer<typeof projectManifestSchema>
export type RegistryIndex = z.infer<typeof registryIndexSchema>
export type WeeklyPlan = z.infer<typeof weeklyPlanSchema>
export type Lesson = z.infer<typeof lessonSchema>
export type ExerciseBank = z.infer<typeof exerciseBankSchema>
