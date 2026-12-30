import { z } from 'zod'
import { fileHeader } from '../../schemas/common'

/**
 * `feedback_inbox.json`, see docs/ONLINE_STORE_SPEC.md section 6.6. In a private class it also keeps
 * what Gemini already decided on, because there is no server to remember it. Gemini skips those.
 */
export const inboxSchema = z.object({
  ...fileHeader('feedback_inbox'),
  revision: z.number().int().min(1),
  updated_at: z.string(),
  disabled_guideline_ids: z.array(z.string()),
  items: z.array(
    z.object({
      feedback_id: z.string(),
      from: z.enum(['owner', 'learner']),
      scope: z.enum(['lesson', 'class']),
      lesson_id: z.string().optional(),
      categories: z.array(z.string()),
      comment: z.string().optional(),
      submitted_at: z.string(),
    }),
  ),
})
export type Inbox = z.infer<typeof inboxSchema>
