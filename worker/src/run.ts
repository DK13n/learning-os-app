import { reconnect, TOKEN_COLUMNS } from './account'
import type { Env } from './env'
import { ApiError } from './http'
import { busy, newLock, takeLock, whileLocked } from './lock'
import { writeInbox } from './feedback'
import { createFiles } from './provision'
import { writeProgress } from './progress'
import { iso, SOON_MS, type ClassRow, type ContentRow, type SlotRow } from './rows'
import { scanFiles } from './scan'
import { writeWorkerFiles } from './workerFiles'

/** One run for one class. It does one small job, and the next run goes on from there. */

/** After a failure a file may exist without us knowing: Drive gets this long to list it. */
const PAUSE_MS = 30_000
const MANUAL_SCAN_EVERY_MS = 60_000
/** Gemini needs progress once a week, so its file need not follow every answer. */
const PROGRESS_EVERY_MS = 60 * 60_000

const IS_LOCKED = `c.lock_until = ? AND c.status IN ('provisioning', 'active')`

/** All that a run needs to know about the class locked with `lock`. */
const openClass = (env: Env, lock: string) => [
  env.DB.prepare(
    `SELECT c.class_id, c.status, c.course_plan, c.course_plan_file_id, c.created_at, c.owner_id,
       c.plan_modified_time, c.plan_issues, c.last_error, c.last_scan_at,
       c.next_scan_at, c.scan_pending, c.map_dirty,
       c.manifest_dirty, c.map_revision, c.map_hash, c.unfinished_runs,
       c.feedback_version, c.feedback_written, c.progress_version, c.progress_written,
       c.progress_written_at, c.notification_config,
       (SELECT count(*) FROM feedback_decisions f WHERE f.class_id = c.class_id
          AND (f.fix_status = 'pending' OR (f.decision IS NULL AND EXISTS (
            SELECT 1 FROM feedback b WHERE b.class_id = f.class_id AND b.feedback_id = f.feedback_id
          )))) AS pending_feedback,
       (SELECT json_group_array(guideline_id) FROM disabled_guidelines g
          WHERE g.class_id = c.class_id) AS disabled_guidelines,
       u.email, u.name, ${TOKEN_COLUMNS}
     FROM classes c JOIN users u ON u.user_id = c.owner_id
       LEFT JOIN drive_connections d ON d.user_id = c.owner_id
     WHERE ${IS_LOCKED}`,
  ).bind(lock),
  env.DB.prepare(
    `SELECT s.slot_key, s.file_type, s.path, s.title, s.parent_key, s.status, s.file_id,
       s.drive_modified_time, s.errors, s.in_plan, s.published_at, s.content_hash, s.known_ids
     FROM classes c JOIN slots s ON s.class_id = c.class_id
     WHERE ${IS_LOCKED} ORDER BY s.position`,
  ).bind(lock),
  // For the write map: the guidelines, and the plan of the week of the next lesson.
  env.DB.prepare(
    `SELECT t.slot_key, t.json FROM classes c JOIN contents t ON t.class_id = c.class_id
     WHERE ${IS_LOCKED} AND c.map_dirty = 1 AND t.slot_key IN ('log:guidelines', (
       SELECT 'plan:' || CAST(substr(s.slot_key, 9, 2) AS INTEGER) FROM slots s
       WHERE s.class_id = c.class_id AND s.file_type = 'lesson' AND s.in_plan = 1
         AND s.status IN ('empty', 'draft')
       ORDER BY s.position LIMIT 1
     ))`,
  ).bind(lock),
]

/** Locks the class waiting longest whose owner is connected, if there is one. */
const claimDueClass = (env: Env, lock: string) => {
  const now = Date.now()
  return env.DB.prepare(
    `UPDATE classes SET lock_until = ?1, next_run_at = ?2, unfinished_runs = unfinished_runs + 1
     WHERE class_id = (
       SELECT c.class_id FROM classes c JOIN drive_connections d ON d.user_id = c.owner_id
       WHERE c.status IN ('provisioning', 'active') AND c.next_run_at <= ?3 AND c.lock_until < ?3
         AND d.status = 'active'
       ORDER BY c.next_run_at LIMIT 1
     )`,
  ).bind(lock, iso(now + SOON_MS), iso(now))
}

/** Reads and locks in one call to D1, because each call costs CPU time. */
async function open(env: Env, lock: string, claim: D1PreparedStatement) {
  const [claimed, classes, slots, contents] = await env.DB.batch([claim, ...openClass(env, lock)])
  return {
    claimed: claimed!.meta.changes > 0,
    row: classes!.results[0] as ClassRow | undefined,
    slots: slots!.results as SlotRow[],
    contents: contents!.results as ContentRow[],
  }
}

export async function runNextDue(env: Env): Promise<void> {
  const lock = newLock()
  const opened = await open(env, lock, claimDueClass(env, lock))
  if (opened.claimed) await runOpened(env, lock, opened, true)
}

/** Creates the next files at once, for an owner who is waiting for the class. */
export async function createNow(env: Env, classId: string): Promise<void> {
  const lock = newLock()
  const opened = await open(env, lock, takeLock(env, classId, lock))
  if (!opened.claimed) throw busy()
  // The schedule may have created the last ones just before.
  await runOpened(env, lock, opened, false)
}

/** Lets the next scheduled run look for changes. A request does not have the CPU time to. */
export async function queueScan(env: Env, classId: string): Promise<void> {
  const now = Date.now()
  const { results } = await env.DB.prepare(
    `UPDATE classes SET scan_pending = 1, next_run_at = ?2
     WHERE class_id = ?1 AND status = 'active' AND lock_until < ?2
       AND ifnull(last_scan_at, '') < ?3
       AND owner_id IN (SELECT user_id FROM drive_connections WHERE status = 'active')
     RETURNING class_id`,
  )
    .bind(classId, iso(now), iso(now - MANUAL_SCAN_EVERY_MS))
    .all()
  if (results.length) return
  const row = await env.DB.prepare(
    `SELECT c.status, c.lock_until, d.status AS drive FROM classes c
       LEFT JOIN drive_connections d ON d.user_id = c.owner_id WHERE c.class_id = ?`,
  )
    .bind(classId)
    .first<{ status: string; lock_until: string; drive: string | null }>()
  if (row?.drive !== 'active') throw reconnect()
  if (row.status === 'paused') {
    throw new ApiError(409, 'paused', 'Lớp đang tạm dừng. Hãy cho lớp chạy tiếp trước.')
  }
  if (row.status !== 'active' || row.lock_until >= iso(now)) throw busy()
  throw new ApiError(429, 'rate_limited', 'Vừa cập nhật xong. Hãy thử lại sau một phút.')
}

/** What a run of a finished class does. The rest waits for the runs after it. */
function nextJob(row: ClassRow) {
  if (row.scan_pending) return scanFiles
  // Before the write map, which sends Gemini to it.
  if (row.feedback_version !== row.feedback_written) return writeInbox
  if (row.map_dirty || row.manifest_dirty) return writeWorkerFiles
  const isProgressDue =
    row.progress_version !== row.progress_written &&
    row.progress_written_at < iso(Date.now() - PROGRESS_EVERY_MS)
  return isProgressDue ? writeProgress : scanFiles
}

const runOpened = (
  env: Env,
  lock: string,
  { row, slots, contents }: Awaited<ReturnType<typeof open>>,
  isScheduled: boolean,
) =>
  whileLocked(
    env,
    lock,
    async (writes) => {
      if (!row) return
      try {
        if (row.status === 'provisioning') return await createFiles(env, row, slots, writes)
        if (isScheduled) await nextJob(row)(env, row, slots, writes, contents)
      } catch (error) {
        const problem = error instanceof ApiError ? error.code : (error as Error).message
        writes.push(
          // The next run looks for changes, so that one file nobody can write does not stop that.
          env.DB.prepare(
            'UPDATE classes SET last_error = ?, scan_pending = 1 WHERE class_id = ?',
          ).bind(
            problem,
            row.class_id,
          ),
        )
        throw error
      }
    },
    row?.status === 'provisioning' ? PAUSE_MS : 0,
  )
