import { z } from 'zod'
import type { User } from './account'
import { defaultNotifications } from './content/classFiles'
import type { Env } from './env'
import { ApiError } from './http'
import { busy } from './lock'
import { iso } from './rows'

/** What the owner sets for a whole class. The next run writes it to the manifest for Gemini. */

const emails = z.array(z.email().max(254)).max(200)

const settingsSchema = z.object({
  paused: z.boolean().optional(),
  notification_config: z
    .object({
      enabled: z.boolean(),
      recipient_emails: emails,
      excluded_emails: emails,
      app_url: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(500)]),
    })
    .optional(),
})

export const checkSettings = (body: unknown) => settingsSchema.safeParse(body)

export async function getSettings(env: Env, classId: string, owner: User) {
  const row = await env.DB.prepare(
    'SELECT status, notification_config FROM classes WHERE class_id = ?',
  )
    .bind(classId)
    .first<{ status: string; notification_config: string | null }>()
  return {
    paused: row!.status === 'paused',
    notification_config: {
      ...defaultNotifications(owner.email, env.APP_ORIGIN),
      ...(JSON.parse(row!.notification_config ?? '{}') as object),
    },
  }
}

/**
 * Pausing stops the Worker from reading and writing Drive. Learners go on with what there is.
 * Refused during a run, which ends by overwriting the status and `manifest_dirty`.
 */
export async function saveSettings(env: Env, classId: string, body: unknown): Promise<void> {
  const parsed = checkSettings(body)
  if (!parsed.success) throw new ApiError(400, 'invalid', 'Cài đặt không hợp lệ.')
  const { paused, notification_config } = parsed.data
  const status = paused === undefined ? null : paused ? 'paused' : 'active'
  const { meta } = await env.DB.prepare(
    `UPDATE classes SET status = ifnull(?2, status),
       scan_pending = max(scan_pending, ?2 IS NOT NULL),
       notification_config = ifnull(?3, notification_config),
       manifest_dirty = max(manifest_dirty, ?3 IS NOT NULL),
       next_run_at = min(next_run_at, ?4)
     WHERE class_id = ?1 AND lock_until < ?4 AND (?2 IS NULL OR status != 'provisioning')`,
  )
    .bind(
      classId,
      status,
      notification_config ? JSON.stringify(notification_config) : null,
      iso(Date.now()),
    )
    .run()
  // Also while the files are still being created: such a class cannot be paused.
  if (!meta.changes) throw busy()
}
