import { z } from 'zod'
import type { Env } from './env'
import { ApiError } from './http'
import { iso } from './rows'

/**
 * What the bell in the app shows: messages from the owner, new lessons, and for the owner who
 * joined and what feedback waits. Whoever turned the bell off for a class gets nothing from it.
 */

const DAY_MS = 86_400_000
const DAILY_LIMIT = 20
const MAX_BODY = 500
const MAX_LISTED = 30
const MAX_SENT = 20
const SHOWN_MS = 60 * DAY_MS

const messageSchema = z.object({
  /** Made by the app, so that sending again after a lost answer changes nothing. */
  notice_id: z.string().regex(/^[\w-]{8,64}$/),
  body: z.string().trim().min(1).max(MAX_BODY),
  /** Everyone when missing. */
  user_ids: z.array(z.string().max(64)).min(1).max(200).optional(),
})
export const checkMessage = (body: unknown) => messageSchema.safeParse(body)

/** Only learners who are in the class now and left their bell on get it. */
export async function sendMessage(env: Env, classId: string, body: unknown) {
  const parsed = checkMessage(body)
  if (!parsed.success) {
    throw new ApiError(400, 'invalid', `Hãy viết nội dung, tối đa ${MAX_BODY} ký tự, và chọn người nhận.`)
  }
  const { notice_id, body: text, user_ids } = parsed.data
  const now = Date.now()
  const today = `(SELECT count(*) FROM notices
    WHERE class_id = ?1 AND kind = 'message' AND created_at > ?3)`
  const [, sent] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO notices (class_id, notice_id, kind, body, recipients, created_at)
       SELECT ?1, ?2, 'message', ?4, r.list, ?5
       FROM (SELECT json_group_array(user_id) AS list, count(*) AS n FROM members
         WHERE class_id = ?1 AND role = 'learner' AND bell = 1
           AND (?6 IS NULL OR user_id IN (SELECT value FROM json_each(?6)))) r
       WHERE r.n > 0 AND ${today} < ${DAILY_LIMIT}
       ON CONFLICT DO NOTHING`,
    ).bind(
      classId,
      notice_id,
      iso(now - DAY_MS),
      text,
      iso(now),
      user_ids ? JSON.stringify(user_ids) : null,
    ),
    env.DB.prepare(
      `SELECT ${today} AS today, (SELECT json_array_length(recipients) FROM notices
         WHERE class_id = ?1 AND notice_id = ?2) AS recipients`,
    ).bind(classId, notice_id, iso(now - DAY_MS)),
    env.DB.prepare('DELETE FROM notices WHERE class_id = ? AND created_at < ?').bind(
      classId,
      iso(now - SHOWN_MS),
    ),
  ])
  const { today: count, recipients } = sent!.results[0] as {
    today: number
    recipients: number | null
  }
  if (recipients !== null) return { recipients }
  if (count >= DAILY_LIMIT) {
    throw new ApiError(429, 'rate_limited', `Mỗi ngày gửi được tối đa ${DAILY_LIMIT} thông báo.`)
  }
  throw new ApiError(409, 'no_recipients', 'Không có ai nhận: họ đã tắt chuông hoặc đã rời lớp.')
}

/** For the owner: what they sent, newest first. */
export const listMessages = async (env: Env, classId: string) =>
  (
    await env.DB.prepare(
      `SELECT notice_id, body, created_at, json_array_length(recipients) AS recipients
       FROM notices WHERE class_id = ? AND kind = 'message'
       ORDER BY created_at DESC LIMIT ${MAX_SENT}`,
    )
      .bind(classId)
      .all()
  ).results

/** Takes a message back from every bell. */
export const deleteMessage = (env: Env, classId: string, id: string) =>
  env.DB.prepare(`DELETE FROM notices WHERE class_id = ? AND notice_id = ? AND kind = 'message'`)
    .bind(classId, id)
    .run()

/** To run when a lesson is published for the first time. */
export const announceLesson = (env: Env, classId: string, slotKey: string, title: string) =>
  env.DB.prepare(
    `INSERT INTO notices (class_id, notice_id, kind, body, lesson_id, created_at)
     VALUES (?, ?, 'lesson', ?, ?, ?) ON CONFLICT DO NOTHING`,
  ).bind(classId, slotKey, title, slotKey.slice('lesson:'.length), iso(Date.now()))

/** Across all classes of one person. Nobody but the owner is told who else is in a class. */
export async function listNotices(env: Env, userId: string) {
  const [items, account, muted] = await env.DB.batch([
    env.DB.prepare(
      `SELECT x.*, c.title AS class_title FROM (
         SELECT n.notice_id, n.class_id, n.kind, n.body, n.lesson_id, n.created_at
         FROM members m JOIN notices n USING (class_id)
         WHERE m.user_id = ?1 AND m.bell = 1 AND n.created_at >= m.joined_at
           AND (n.recipients IS NULL
             OR EXISTS (SELECT 1 FROM json_each(n.recipients) r WHERE r.value = ?1))
         UNION ALL
         SELECT 'join:' || l.user_id, l.class_id, 'join',
           CASE WHEN u.name IS NULL THEN u.email ELSE u.name || ' (' || u.email || ')' END,
           NULL, l.joined_at
         FROM members m JOIN members l ON l.class_id = m.class_id AND l.role = 'learner'
           JOIN users u ON u.user_id = l.user_id
         WHERE m.user_id = ?1 AND m.role = 'owner' AND m.bell = 1
         UNION ALL
         SELECT 'feedback', f.class_id, 'feedback', CAST(count(*) AS TEXT), NULL, max(f.submitted_at)
         FROM members m JOIN feedback f ON f.class_id = m.class_id AND f.review_status = 'pending'
         WHERE m.user_id = ?1 AND m.role = 'owner' AND m.bell = 1
         GROUP BY f.class_id
       ) x JOIN classes c USING (class_id)
       WHERE x.created_at > ?2 ORDER BY x.created_at DESC LIMIT ${MAX_LISTED}`,
    ).bind(userId, iso(Date.now() - SHOWN_MS)),
    env.DB.prepare('SELECT bell_read_at FROM users WHERE user_id = ?').bind(userId),
    env.DB.prepare('SELECT class_id FROM members WHERE user_id = ? AND bell = 0').bind(userId),
  ])
  return {
    items: items!.results,
    read_at: (account!.results[0] as { bell_read_at: string }).bell_read_at,
    muted: (muted!.results as { class_id: string }[]).map((row) => row.class_id),
  }
}

/** `until` is the newest notice they were shown, so that one arriving meanwhile stays new. */
export async function markRead(env: Env, userId: string, until: unknown) {
  const time = typeof until === 'string' ? Date.parse(until) : NaN
  if (Number.isNaN(time)) throw new ApiError(400, 'invalid', 'Thiếu thời điểm đã xem.')
  await env.DB.prepare('UPDATE users SET bell_read_at = max(bell_read_at, ?) WHERE user_id = ?')
    .bind(iso(Math.min(time, Date.now())), userId)
    .run()
}
