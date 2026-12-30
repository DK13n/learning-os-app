import { withDrive, type User } from './account'
import { openPicked } from './classes'
import { MAX_BYTES } from './content/check'
import type { Env } from './env'
import type { Drive } from './google'
import { ApiError } from './http'
import { progressChanged } from './members'
import { MERGE_ATTEMPT, MERGE_LOG, readOp, type Attempt, type Log } from './progress'
import { iso, SOON_MS } from './rows'

/**
 * Moves a class that Gemini made before the online store into one of the store. The browser of the
 * owner goes through the old files and calls these once for each, because one request does not have
 * the CPU time for more. Nothing here writes to an old file.
 */

const MAX_ENTRIES = 100
/** For one class. Files of old classes hold at most 1500 answers. */
const MAX_ROWS = 20_000

/** Without the byte order mark Google Docs adds. */
const readPicked = async (drive: Drive, fileId: unknown) =>
  (await drive.readText(await openPicked(drive, fileId))).replace(/^\uFEFF/, '')

/** The text of an old file, for the browser to take apart. */
export async function readOldFile(env: Env, user: User, fileId: unknown): Promise<Response> {
  const text = await withDrive(env, user.user_id, (drive) => readPicked(drive, fileId))
  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

// ------ Lessons and other content

/** Those Gemini goes on with. The Worker makes the others itself. */
const COPIED = /^(plan|lesson|bank):|^log:(ledger|qa)$/

function isBlankLog(text: string): boolean {
  // What was copied before is large, and need not be read to know that it is not blank.
  if (text.length > 2_000) return false
  try {
    const { entries, lessons_index } = JSON.parse(text) as Record<string, unknown[] | undefined>
    return (entries ?? lessons_index)?.length === 0
  } catch {
    return false
  }
}

/**
 * Writes an old file over the one the class has for it. The next scans check and publish it like
 * anything Gemini writes. `kept`: there is something newer already. `waiting`: the file changed and
 * was not read yet, so nobody knows what is in it.
 */
export async function copyOldFile(
  env: Env,
  classId: string,
  user: User,
  { slot_key, file_id }: Record<string, unknown>,
): Promise<{ result: 'copied' | 'kept' | 'waiting' | 'not_in_plan' }> {
  if (typeof slot_key !== 'string' || !COPIED.test(slot_key)) {
    throw new ApiError(400, 'invalid', 'File này không cần chép.')
  }
  const slot = await env.DB.prepare(
    `SELECT s.file_id, s.file_type, s.status, s.published_at, s.drive_modified_time, s.in_plan,
       c.status AS class_status,
       (SELECT json_array_length(t.json, iif(s.slot_key = 'log:qa', '$.entries', '$.lessons_index'))
          FROM contents t WHERE t.class_id = s.class_id AND t.slot_key = s.slot_key) AS entries
     FROM slots s JOIN classes c USING (class_id) WHERE s.class_id = ? AND s.slot_key = ?`,
  )
    .bind(classId, slot_key)
    .first<{
      file_id: string | null
      file_type: string
      status: string
      published_at: string | null
      drive_modified_time: string
      in_plan: number
      class_status: string
      entries: number | null
    }>()
  if (!slot?.in_plan) return { result: 'not_in_plan' }
  if (slot.class_status !== 'active' || !slot.file_id) {
    throw new ApiError(409, 'busy', 'Lớp chưa tạo xong file hoặc đang tạm dừng.')
  }
  const isLog = slot_key.startsWith('log:')
  const isBlank = isLog
    ? !slot.entries
    : !slot.published_at && ['empty', 'invalid'].includes(slot.status)
  if (!isBlank) return { result: 'kept' }

  const target = slot.file_id
  const result = await withDrive(env, user.user_id, async (drive) => {
    const current = await drive.get(target)
    if (current.modifiedTime !== slot.drive_modified_time) {
      // A log is not read until some minutes after the class was made.
      if (!isLog || !isBlankLog(await readPicked(drive, target))) return 'waiting'
    }
    const text = await readPicked(drive, file_id)
    if (!text.trim()) throw new ApiError(400, 'invalid', 'File cũ đang trống.')
    if (text.length > MAX_BYTES) throw new ApiError(413, 'too_large', 'File cũ lớn hơn 1,5 MB.')
    await drive.updateDoc(target, text)
    return 'copied'
  })
  if (result === 'copied') {
    await env.DB.prepare(
      'UPDATE classes SET scan_pending = 1, next_run_at = min(next_run_at, ?) WHERE class_id = ?',
    )
      .bind(iso(Date.now() + SOON_MS), classId)
      .run()
  }
  return { result }
}

// ------ Results

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Gives imported results to the members whose verified address they carry. `classId` is SQL with
 * one parameter, `value`. Sent along with joining, and costs little when there is nothing.
 */
export function claimImported(env: Env, value: string, classId = '?1'): D1PreparedStatement[] {
  const owned = `imported_progress i JOIN users u ON u.email = i.email
    JOIN members m ON m.class_id = i.class_id AND m.user_id = u.user_id
    WHERE i.class_id = ${classId}`
  const members = `email IN (SELECT u.email FROM members m JOIN users u USING (user_id)
    WHERE m.class_id = ${classId})`
  return [
    `INSERT INTO exercise_attempts (class_id, user_id, attempt_id, attempted_at, score_pct, json)
     SELECT i.class_id, u.user_id, i.record_key, i.at, i.json ->> 'score_pct', i.json
     FROM ${owned} AND i.kind = 'attempt' ${MERGE_ATTEMPT}`,
    `INSERT INTO lesson_logs (class_id, user_id, log_key, lesson_id, completed_at, json)
     SELECT i.class_id, u.user_id, i.record_key, i.json ->> 'lesson_id', i.at, i.json
     FROM ${owned} AND i.kind = 'lesson' ${MERGE_LOG}`,
    // Someone who turned reminders off in the old class stays without them.
    `UPDATE members SET notify = 0 WHERE class_id = ${classId} AND user_id IN (
       SELECT u.user_id FROM ${owned} AND i.kind = 'learner' AND i.claimed = 0
         AND i.json ->> 'notify' = 0)`,
    `UPDATE imported_progress SET claimed = 1
     WHERE class_id = ${classId} AND kind = 'learner' AND ${members}`,
    `DELETE FROM imported_progress
     WHERE class_id = ${classId} AND kind != 'learner' AND ${members}`,
  ].map((sql) => env.DB.prepare(sql).bind(value))
}

/**
 * Stores entries `{ email, kind: 'attempt' | 'lesson' | 'learner', attempt | log | learner }`.
 * Sending them again changes nothing. Like in the app's queue, `rejected` can never be stored.
 */
export async function importProgress(env: Env, classId: string, { entries }: Record<string, unknown>) {
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) {
    throw new ApiError(400, 'invalid', `Mỗi lần nhập tối đa ${MAX_ENTRIES} mục.`)
  }
  const rows: object[] = []
  const rejected = entries.flatMap((entry: unknown, index) => {
    const { email: address, ...op } = (entry ?? {}) as Record<string, unknown>
    const email = typeof address === 'string' ? address.trim().toLowerCase() : ''
    if (!EMAIL.test(email) || email.length > 254) return [{ index, reason: 'invalid' }]
    if (op.kind === 'learner') {
      const { notify } = (op.learner ?? {}) as { notify?: unknown }
      rows.push({ email, kind: 'learner', key: '', at: null, data: { notify: notify !== false } })
      return []
    }
    const attempts: Attempt[] = []
    const logs: Log[] = []
    const reason = readOp(op, attempts, logs)
    if (reason) return [{ index, reason }]
    for (const { key, at, data } of attempts) rows.push({ email, kind: 'attempt', key, at, data })
    for (const { key, completed, data } of logs) {
      rows.push({ email, kind: 'lesson', key, at: completed, data })
    }
    return []
  })
  if (rows.length) {
    const hasRoom = `(SELECT count(*) FROM imported_progress WHERE class_id = ?1) < ${MAX_ROWS}`
    const [room] = await env.DB.batch([
      env.DB.prepare(`SELECT ${hasRoom} AS ok`).bind(classId),
      env.DB.prepare(
        `INSERT INTO imported_progress (class_id, email, kind, record_key, at, json)
         SELECT ?1, value ->> 'email', value ->> 'kind', value ->> 'key', value ->> 'at',
           value -> 'data'
         FROM json_each(?2) WHERE ${hasRoom}
         ON CONFLICT DO UPDATE SET at = excluded.at, json = excluded.json
         WHERE claimed = 0 AND (kind = 'learner' OR ifnull(excluded.at, '') > ifnull(at, ''))`,
      ).bind(classId, JSON.stringify(rows)),
      ...claimImported(env, classId),
      progressChanged(env).bind(classId),
    ])
    if (!(room!.results[0] as { ok: number }).ok) {
      throw new ApiError(413, 'too_large', 'Lớp có quá nhiều kết quả đang chờ học viên vào lớp.')
    }
  }
  return { accepted: rows.length, rejected }
}

/** Whose results wait for them to join. */
export async function listImported(env: Env, classId: string) {
  const { results } = await env.DB.prepare(
    `SELECT email, sum(kind = 'attempt') AS exercises_attempted,
       count(DISTINCT iif(kind = 'lesson' AND json ->> 'status' = 'completed',
         json ->> 'lesson_id', NULL)) AS lessons_completed
     FROM imported_progress WHERE class_id = ? AND claimed = 0 GROUP BY email ORDER BY email`,
  )
    .bind(classId)
    .all()
  return results
}

/** For people who will not come back. Members keep what they already have. */
export const forgetImported = (env: Env, classId: string) =>
  env.DB.prepare('DELETE FROM imported_progress WHERE class_id = ? AND claimed = 0')
    .bind(classId)
    .run()
