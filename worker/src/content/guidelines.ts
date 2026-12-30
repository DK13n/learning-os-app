import { z } from 'zod'
import { fileHeader } from '../../../src/schemas/common'

/** `teaching_guidelines.json`, see docs/ONLINE_STORE_SPEC.md section 6.6. */
export const guidelinesSchema = z
  .object({
    ...fileHeader('teaching_guidelines'),
    revision: z.number().int().min(1),
    updated_at: z.string(),
    guidelines: z.array(
      z
        .object({
          guideline_id: z.string().min(1),
          rule: z.string().min(1).max(300),
          applies_to: z.enum(['all', 'weekly_plan', 'lesson', 'exercise']),
          rationale: z.string(),
          source_feedback_ids: z.array(z.string()).min(1),
          priority: z.enum(['owner', 'normal']),
          status: z.enum(['active', 'retired']),
          created_at: z.string(),
          updated_at: z.string(),
        })
        .passthrough(),
    ),
    decisions: z.array(
      z
        .object({
          feedback_id: z.string(),
          decision: z.enum(['adopted', 'fix_lesson', 'rejected']),
          reason: z.string(),
          guideline_id: z.string().optional(),
          lesson_id: z.string().optional(),
          fix_status: z.enum(['pending', 'done']).optional(),
          decided_at: z.string(),
        })
        .passthrough(),
    ),
  })
  .passthrough()

export type Guidelines = z.infer<typeof guidelinesSchema>
