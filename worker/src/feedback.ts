import { z } from 'zod'
import { withDrive, type User } from './account'
import type { Guidelines } from './content/guidelines'
import type { Env } from './env'
import type { Drive } from './google'
import { ApiError } from './http'
import type { Writes } from './lock'
import { iso, nextRunAt, type ClassRow, type SlotRow } from './rows'
import { unlessGone } from './workerFiles'

/**
 * Members say what they think of a lesson. The owner approves what learners send, then Gemini gets
 * it without names and decides what to make of it. See docs/ONLINE_STORE_SPEC.md section 6.6.
 */

const DAILY_LIMIT = 10
const MAX_INBOX = 50
const MAX_LISTED = 300

const CATEGORIES = [
  'too_easy',
  'too_hard',
  'too_long',
  'too_short',
  'unclear',
  'error',
  'want_more',
  'liked',
  'other',
] as const

const feedbackSchema = z
  .object({
    /** Made by the app, so that sending again after a lost answer changes nothing. */
    feedback_id: z.string().regex(/^[\w-]{8,64}$/),
    scope: z.enum(['lesson', 'class']),
    lesson_id: z.string().max(100).optional(),
    categories: z.array(z.enum(CATEGORIES)).min(1).max(CATEGORIES.length),
    comment: z.string().trim().max(1000).optional(),
  })
  .refine((f) => (f.scope === 'lesson') === (f.lesson_id !== undefined))
  .refine((f) => f.comment || !f.categories.some((c) => c === 'error' || c === 'other'))

export const checkFeedback = (body: unknown) => feedbackSchema.safeParse(body)

/** Makes the next run rewrite the inbox, and the write map that points to it. */
const feedbackChanged = (env: Env, classId: string) =>
  env.DB.prepare(
    `UPDATE classes SET feedback_version = feedback_version + 1, next_run_at = min(next_run_at, ?)
     WHERE class_id = ?`,
  ).bind(iso(Date.now()), classId)

/** Lets Gemini see everything approved that it has not been given yet. */
const passOn = (env: Env, classId: string) =>
  env.DB.prepare(
    `INSERT INTO feedback_decisions (class_id, feedback_id)
     SELECT class_id, feedback_id FROM feedback WHERE class_id = ? AND review_status = 'approved'
     ON CONFLICT DO NOTHING`,
  ).bind(classId)

export async function sendFeedback(
  env: Env,
  classId: string,
  user: User & { role: 'owner' | 'learner' },
  body: unknown,
) {
  const parsed = checkFeedback(body)
  if (!parsed.success) {
    const message = 'Chọn ít nhất một nhãn. Nhãn "có lỗi" và "khác" cần viết rõ, tối đa 1000 ký tự.'
    throw new ApiError(400, 'invalid', message)
  }
  const { feedback_id, scope, lesson_id = null, categories, comment } = parsed.data
  const isOwner = user.role === 'owner'
  const now = Date.now()
  const dayAgo = iso(now - 86_400_000)
  const today = `(SELECT count(*) FROM feedback WHERE class_id = ?1 AND user_id = ?3
    AND submitted_at > ?4)`
  const isOpen = `EXISTS (SELECT 1 FROM slots WHERE class_id = ?1 AND slot_key = 'lesson:' || ?5
    AND published_at IS NOT NULL)`
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO feedback (class_id, feedback_id, user_id, scope, lesson_id, categories, comment,
         review_status, submitted_at, reviewed_at)
       SELECT ?1, ?2, ?3, ?6, ?5, ?7, ?8, ?9, ?10, ?11
       WHERE (?5 IS NULL OR ${isOpen}) AND (?9 = 'approved' OR ${today} < ${DAILY_LIMIT})
       ON CONFLICT DO NOTHING`,
    ).bind(
      classId,
      feedback_id,
      user.user_id,
      dayAgo,
      lesson_id,
      scope,
      JSON.stringify([...new Set(categories)]),
      comment || null,
      isOwner ? 'approved' : 'pending',
      iso(now),
      isOwner ? iso(now) : null,
    ),
    env.DB.prepare(
      `SELECT (SELECT user_id FROM feedback WHERE class_id = ?1 AND feedback_id = ?2) AS sender,
         ?5 IS NULL OR ${isOpen} AS is_open, ${today} AS today`,
    ).bind(classId, feedback_id, user.user_id, dayAgo, lesson_id),
    ...(isOwner ? [passOn(env, classId), feedbackChanged(env, classId)] : []),
  ])
  const { sender, is_open } = results[1]!.results[0] as { sender: string | null; is_open: number }
  if (sender === user.user_id) return
  if (sender) throw new ApiError(409, 'conflict', 'Mã feedback này đã được dùng.')
  if (!is_open) throw new ApiError(404, 'not_found', 'Bài học này chưa được đăng.')
  throw new ApiError(429, 'rate_limited', `Mỗi ngày gửi được tối đa ${DAILY_LIMIT} feedback.`)
}

interface FeedbackRow {
  feedback_id: string
  user_id: string
  name: string | null
  email: string
  scope: string
  lesson_id: string | null
  categories: string
  comment: string | null
  review_status: string
  submitted_at: string
  decision: string | null
  reason: string | null
  fix_status: string | null
}

/** What became of it. Nobody learns whether the owner or Gemini turned it down. */
function stateOf({ review_status, decision, fix_status }: FeedbackRow) {
  if (review_status === 'pending') return 'pending'
  if (review_status === 'rejected' || decision === 'rejected') return 'not_selected'
  if (decision === null) return 'approved'
  return decision === 'fix_lesson' && fix_status !== 'done' ? 'fixing' : 'applied'
}

/** The owner sees everything, others only what they sent themselves. */
export async function listFeedback(
  env: Env,
  classId: string,
  user: User & { role: 'owner' | 'learner' },
) {
  const isOwner = user.role === 'owner'
  const { results } = await env.DB.prepare(
    `SELECT f.*, u.name, u.email, d.decision, d.reason, d.fix_status
     FROM feedback f JOIN users u USING (user_id)
       LEFT JOIN feedback_decisions d ON d.class_id = f.class_id AND d.feedback_id = f.feedback_id
     WHERE f.class_id = ?1 AND (?3 OR f.user_id = ?2)
     ORDER BY f.review_status = 'pending' DESC, f.submitted_at DESC LIMIT ${MAX_LISTED}`,
  )
    .bind(classId, user.user_id, isOwner ? 1 : 0)
    .all<FeedbackRow>()
  return results.map((row) => ({
    feedback_id: row.feedback_id,
    scope: row.scope,
    lesson_id: row.lesson_id,
    categories: JSON.parse(row.categories) as string[],
    comment: row.comment,
    submitted_at: row.submitted_at,
    state: stateOf(row),
    ...(isOwner && {
      review_status: row.review_status,
      sender: { user_id: row.user_id, name: row.name, email: row.email },
      reason: row.reason,
    }),
  }))
}

const reviewSchema = z.object({
  feedback_ids: z.array(z.string()).min(1).max(MAX_LISTED),
  review_status: z.enum(['approved', 'rejected']),
})

/** Only waiting feedback changes: what Gemini was given cannot be taken back. */
export async function reviewFeedback(env: Env, classId: string, body: unknown) {
  const parsed = reviewSchema.safeParse(body)
  if (!parsed.success) throw new ApiError(400, 'invalid', 'Lựa chọn duyệt không hợp lệ.')
  const { feedback_ids, review_status } = parsed.data
  const [updated] = await env.DB.batch([
    env.DB.prepare(
      `UPDATE feedback SET review_status = ?, reviewed_at = ?
       WHERE class_id = ? AND review_status = 'pending'
         AND feedback_id IN (SELECT value FROM json_each(?))`,
    ).bind(review_status, iso(Date.now()), classId, JSON.stringify(feedback_ids)),
    ...(review_status === 'approved' ? [passOn(env, classId), feedbackChanged(env, classId)] : []),
  ])
  return { changed: updated!.meta.changes }
}

// ------ Guidelines

export async function listGuidelines(env: Env, classId: string) {
  const [contents, disabled] = await env.DB.batch([
    env.DB.prepare(
      `SELECT json FROM contents WHERE class_id = ? AND slot_key = 'log:guidelines'`,
    ).bind(classId),
    env.DB.prepare('SELECT guideline_id FROM disabled_guidelines WHERE class_id = ?').bind(classId),
  ])
  const row = contents!.results[0] as { json: string } | undefined
  const off = new Set((disabled!.results as { guideline_id: string }[]).map((g) => g.guideline_id))
  const { guidelines } = row ? (JSON.parse(row.json) as Guidelines) : { guidelines: [] }
  return guidelines.map((g) => ({ ...g, enabled: !off.has(g.guideline_id) }))
}

export async function switchGuideline(env: Env, classId: string, id: string, enabled: unknown) {
  if (typeof enabled !== 'boolean') throw new ApiError(400, 'invalid', 'Thiếu lựa chọn bật hoặc tắt.')
  const known = `EXISTS (SELECT 1 FROM slots s, json_each(s.known_ids) k
    WHERE s.class_id = ?1 AND s.slot_key = 'log:guidelines' AND k.value = ?2)`
  const [found] = await env.DB.batch([
    env.DB.prepare(`SELECT ${known} AS is_known`).bind(classId, id),
    enabled
      ? env.DB.prepare(
          'DELETE FROM disabled_guidelines WHERE class_id = ? AND guideline_id = ?',
        ).bind(classId, id)
      : env.DB.prepare(
          `INSERT INTO disabled_guidelines (class_id, guideline_id, disabled_at)
           SELECT ?1, ?2, ?3 WHERE ${known} ON CONFLICT DO NOTHING`,
        ).bind(classId, id, iso(Date.now())),
    feedbackChanged(env, classId),
  ])
  if (!(found!.results[0] as { is_known: number }).is_known) {
    throw new ApiError(404, 'not_found', 'Không có định hướng này.')
  }
}

// ------ Files in Drive

/** Remembers what Gemini decided, which also takes those items out of the inbox. */
export const saveDecisions = (env: Env, classId: string, decisions: Guidelines['decisions']) => [
  env.DB.prepare(
    `UPDATE feedback_decisions SET decision = d.value ->> 'decision', reason = d.value ->> 'reason',
       fix_status = d.value ->> 'fix_status'
     FROM json_each(?2) d
     WHERE feedback_decisions.class_id = ?1
       AND feedback_decisions.feedback_id = d.value ->> 'feedback_id'`,
  ).bind(classId, JSON.stringify(decisions)),
  env.DB.prepare(
    'UPDATE classes SET feedback_version = feedback_version + 1 WHERE class_id = ?',
  ).bind(classId),
]

/** Approved feedback Gemini has not decided about, oldest first and without names. */
async function inbox(env: Env, row: ClassRow) {
  const { results } = await env.DB.prepare(
    `SELECT f.feedback_id, m.role, f.scope, f.lesson_id, f.categories, f.comment, f.submitted_at
     FROM feedback_decisions d JOIN feedback f USING (class_id, feedback_id)
       JOIN members m USING (class_id, user_id)
     WHERE d.class_id = ? AND d.decision IS NULL ORDER BY f.submitted_at LIMIT ${MAX_INBOX}`,
  )
    .bind(row.class_id)
    .all<Omit<FeedbackRow, 'user_id'> & { role: string }>()
  return {
    schema_version: '1.0.0',
    file_type: 'feedback_inbox',
    project_id: (JSON.parse(row.course_plan) as { project_id: string }).project_id,
    revision: row.feedback_version,
    updated_at: iso(Date.now()),
    disabled_guideline_ids: JSON.parse(row.disabled_guidelines) as string[],
    items: results.map(({ role, lesson_id, comment, categories, ...item }) => ({
      ...item,
      from: role,
      ...(lesson_id && { lesson_id }),
      categories: JSON.parse(categories) as string[],
      ...(comment && { comment }),
    })),
  }
}

export async function writeInbox(env: Env, row: ClassRow, slots: SlotRow[], writes: Writes) {
  const id = slots.find((slot) => slot.slot_key === 'log:feedback')?.file_id
  if (id) {
    const text = JSON.stringify(await inbox(env, row), null, 2)
    const work = (drive: Drive) => unlessGone(drive.updateDoc(id, text))
    await withDrive(env, row.owner_id, work, row.refresh_token_enc ? row : undefined)
  }
  writes.push(
    env.DB.prepare(
      `UPDATE classes SET feedback_written = ?, map_dirty = 1, last_error = NULL, next_run_at = ?
       WHERE class_id = ?`,
    ).bind(row.feedback_version, nextRunAt({ ...row, next_scan_at: '' }), row.class_id),
  )
}
