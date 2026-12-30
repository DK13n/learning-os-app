import { isInviteCode, type User } from './account'
import { randomToken, sha256 } from './crypto'
import type { Env } from './env'
import { ApiError } from './http'
import { claimImported } from './import'

const MAX_MEMBERS = 100

/** Makes a new link, which ends the one before. */
export async function createInvite(env: Env, classId: string) {
  const code = randomToken()
  await env.DB.prepare(
    `INSERT INTO invites (class_id, code_hash, created_at) VALUES (?, ?, ?)
     ON CONFLICT (class_id) DO UPDATE SET
       code_hash = excluded.code_hash, created_at = excluded.created_at`,
  )
    .bind(classId, await sha256(code), new Date().toISOString())
    .run()
  return { url: `${env.APP_ORIGIN}/?join=${code}` }
}

const noInvite = () =>
  new ApiError(404, 'not_found', 'Link mời không đúng hoặc đã được thay. Hãy xin chủ lớp link mới.')

/** What someone sees before signing in. */
export async function showInvite(env: Env, code: unknown) {
  if (!isInviteCode(code)) throw noInvite()
  const invite = await env.DB.prepare(
    `SELECT c.title, u.name AS owner_name FROM invites i JOIN classes c USING (class_id)
       JOIN users u ON u.user_id = c.owner_id WHERE i.code_hash = ?`,
  )
    .bind(await sha256(code))
    .first<{ title: string; owner_name: string | null }>()
  if (!invite) throw noInvite()
  return invite
}

/** Joining twice changes nothing, and the owner stays the owner. */
export async function join(env: Env, user: User, code: unknown) {
  if (!isInviteCode(code)) throw noInvite()
  const hash = await sha256(code)
  const now = new Date().toISOString()
  const [, , joined] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO members (class_id, user_id, role, joined_at, last_active_at)
       SELECT class_id, ?2, 'learner', ?3, ?3 FROM invites i WHERE code_hash = ?1
         AND (SELECT count(*) FROM members m WHERE m.class_id = i.class_id) < ${MAX_MEMBERS}
       ON CONFLICT DO NOTHING`,
    ).bind(hash, user.user_id, now),
    // Gemini reads who is in the class from the progress file.
    progressChanged(env, '(SELECT class_id FROM invites WHERE code_hash = ?)').bind(hash),
    env.DB.prepare(
      `SELECT i.class_id, m.role FROM invites i
         LEFT JOIN members m ON m.class_id = i.class_id AND m.user_id = ?2
       WHERE i.code_hash = ?1`,
    ).bind(hash, user.user_id),
    // What they did in an old class that was moved here.
    ...claimImported(env, hash, '(SELECT class_id FROM invites WHERE code_hash = ?1)'),
  ])
  const row = joined!.results[0] as { class_id: string; role: string | null } | undefined
  if (!row) throw noInvite()
  if (!row.role) throw new ApiError(409, 'class_full', `Lớp đã đủ ${MAX_MEMBERS} người.`)
  return row
}

export const progressChanged = (env: Env, classId = '?') =>
  env.DB.prepare(
    `UPDATE classes SET progress_version = progress_version + 1 WHERE class_id = ${classId}`,
  )

export async function listMembers(env: Env, classId: string) {
  const { results } = await env.DB.prepare(
    `SELECT m.user_id, u.email, u.name, m.role, m.notify, m.joined_at, m.last_active_at,
       (SELECT count(DISTINCT lesson_id) FROM lesson_logs l WHERE l.class_id = m.class_id
          AND l.user_id = m.user_id AND l.json ->> 'status' = 'completed') AS lessons_completed,
       (SELECT count(*) FROM exercise_attempts a WHERE a.class_id = m.class_id
          AND a.user_id = m.user_id) AS exercises_attempted
     FROM members m JOIN users u USING (user_id) WHERE m.class_id = ? ORDER BY m.joined_at`,
  )
    .bind(classId)
    .all()
  return results.map((row) => ({ ...row, notify: row.notify === 1 }))
}

/** Whether Gemini may send this member study reminders. Only they can change it. */
export async function setNotify(env: Env, classId: string, userId: string, notify: unknown) {
  if (typeof notify !== 'boolean') throw new ApiError(400, 'invalid', 'Thiếu lựa chọn nhận email.')
  await env.DB.batch([
    env.DB.prepare('UPDATE members SET notify = ? WHERE class_id = ? AND user_id = ?').bind(
      notify ? 1 : 0,
      classId,
      userId,
    ),
    progressChanged(env).bind(classId),
  ])
}

/** Deletes what they did in the class too. The files in Drive follow at the next runs. */
export async function removeMember(env: Env, classId: string, userId: string): Promise<void> {
  const [, removed] = await env.DB.batch([
    // Nor may an old class bring it back when they join again.
    env.DB.prepare(
      `DELETE FROM imported_progress WHERE class_id = ?1 AND email = (
         SELECT u.email FROM members m JOIN users u USING (user_id)
         WHERE m.class_id = ?1 AND m.user_id = ?2 AND m.role = 'learner')`,
    ).bind(classId, userId),
    env.DB.prepare(
      `DELETE FROM members WHERE class_id = ? AND user_id = ? AND role = 'learner'`,
    ).bind(classId, userId),
    env.DB.prepare(
      `UPDATE classes SET progress_version = progress_version + 1,
         feedback_version = feedback_version + 1 WHERE class_id = ?`,
    ).bind(classId),
  ])
  if (!removed!.meta.changes) {
    throw new ApiError(404, 'not_found', 'Không có học viên này. Chủ lớp không thể rời lớp của mình.')
  }
}

/** Classes this person learns in without owning them. */
export const listLearning = async (env: Env, userId: string) =>
  (
    await env.DB.prepare(
      `SELECT c.class_id, c.project_id, c.title, o.name AS owner_name, m.notify = 1 AS notify
       FROM members m JOIN classes c USING (class_id) JOIN users o ON o.user_id = c.owner_id
       WHERE m.user_id = ? AND m.role = 'learner' ORDER BY m.joined_at`,
    )
      .bind(userId)
      .all()
  ).results.map((row) => ({ ...row, notify: row.notify === 1 }))
