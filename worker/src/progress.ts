import {
  DAILY_GOAL,
  isSyntheticTestAttempt,
  MAX_FILE_ATTEMPTS,
  MAX_STORED_ATTEMPTS,
  nextDifficultyStep,
  WEAK_CONCEPT_BELOW_PCT,
} from '../../src/services/drive/progressMerge'
import { exerciseAttemptSchema, lessonLogSchema } from '../../src/schemas/logs'
import { withDrive } from './account'
import type { Env } from './env'
import type { Drive } from './google'
import { ApiError } from './http'
import type { Writes } from './lock'
import { progressChanged } from './members'
import { iso, nextRunAt, nextRunSql, type ClassRow, type SlotRow } from './rows'
import { unlessGone } from './workerFiles'

/**
 * Answers and lesson times. D1 holds the only complete copy; the file in Drive is made from it for
 * Gemini. Whose they are comes from the session, never from what the app sends.
 */

const MAX_OPS = 100
/** One record, as JSON. */
const MAX_RECORD = 4_000
/** Far more than anyone answers, even when a long time offline is sent at once. */
const MAX_DAILY = 2_000
const MAX_ID = 200
const MAX_LOGS = 2_000

// ------ Receiving

interface Attempt {
  key: string
  at: string
  score: number
  data: object
}
interface Log {
  key: string
  lesson: string
  completed: string | null
  data: object
}

/** A moment as sorted text. A clock running ahead must not outlast every later answer. */
function moment(text: string): string | undefined {
  const time = Date.parse(text)
  return Number.isNaN(time) ? undefined : iso(Math.min(time, Date.now()))
}

/** Checks one entry of the app's queue. Returns why it can never be stored, if so. */
export function readOp(op: unknown, attempts: Attempt[], logs: Log[]): string | undefined {
  const { kind, attempt, log } = (op ?? {}) as Record<string, unknown>
  // The account is known here, so the app has no need to register it.
  if (kind === 'learner') return undefined
  if (kind === 'attempt') {
    const result = exerciseAttemptSchema.safeParse(attempt)
    if (!result.success) return 'invalid'
    const { learner_email: _, ...data } = result.data
    if (isSyntheticTestAttempt(data)) return 'test'
    const at = moment(data.attempted_at)
    if (!at || data.attempt_id.length > MAX_ID) return 'invalid'
    const record = { ...data, attempted_at: at, concept_tags: [...new Set(data.concept_tags)] }
    if (JSON.stringify(record).length > MAX_RECORD) return 'too_large'
    attempts.push({ key: data.attempt_id, at, score: data.score_pct, data: record })
    return undefined
  }
  if (kind === 'lesson') {
    const result = lessonLogSchema.safeParse(log)
    if (!result.success) return 'invalid'
    const { learner_email: _, ...data } = result.data
    if (data.lesson_id === 'connection-test' || data.log_id?.startsWith('test-')) return 'test'
    const started = moment(data.started_at)
    const completed = data.completed_at ? moment(data.completed_at) : null
    const key = data.session_id ?? data.lesson_id
    if (!started || completed === undefined || key.length > MAX_ID) return 'invalid'
    const record = { ...data, started_at: started, completed_at: completed }
    if (JSON.stringify(record).length > MAX_RECORD) return 'too_large'
    logs.push({ key, lesson: data.lesson_id, completed, data: record })
    return undefined
  }
  return 'invalid'
}

/** The later answer wins. */
const MERGE_ATTEMPT = `
  ON CONFLICT DO UPDATE SET attempted_at = excluded.attempted_at,
    score_pct = excluded.score_pct, json = excluded.json
  WHERE excluded.attempted_at > attempted_at`

/**
 * Merges like mergeLessonLog() in the app: the later completion wins, but a finished lesson stays
 * finished, from its first start and with its longest time.
 */
const MERGE_LOG = `
  ON CONFLICT DO UPDATE SET
    completed_at = nullif(max(ifnull(completed_at, ''), ifnull(excluded.completed_at, '')), ''),
    json = json_set(
      CASE WHEN ifnull(excluded.completed_at, '') >= ifnull(completed_at, '')
        THEN json_patch(json, excluded.json) ELSE json_patch(excluded.json, json) END,
      '$.status', CASE WHEN 'completed' IN (json ->> 'status', excluded.json ->> 'status')
        THEN 'completed' ELSE 'in_progress' END,
      '$.completed_at',
        nullif(max(ifnull(completed_at, ''), ifnull(excluded.completed_at, '')), ''),
      '$.started_at', min(json ->> 'started_at', excluded.json ->> 'started_at'),
      '$.time_spent_seconds',
        max(json ->> 'time_spent_seconds', excluded.json ->> 'time_spent_seconds'))`

/**
 * Stores what the app queued while offline. Sending it again changes nothing. `rejected` lists the
 * entries that will never be accepted, so that they do not hold up the queue.
 */
export async function saveProgress(env: Env, classId: string, userId: string, body: unknown) {
  const { ops } = (body ?? {}) as { ops?: unknown }
  if (!Array.isArray(ops) || ops.length > MAX_OPS) {
    throw new ApiError(400, 'invalid', `Mỗi lần gửi tối đa ${MAX_OPS} mục.`)
  }
  const attempts: Attempt[] = []
  const logs: Log[] = []
  const rejected = ops.flatMap((op, index) => {
    const reason = readOp(op, attempts, logs)
    return reason ? [{ index, reason }] : []
  })
  const count = attempts.length + logs.length
  if (count) {
    const now = iso(Date.now())
    const today = now.slice(0, 10)
    const isAllowed = `(SELECT sent_day != ?4 OR sent_count < ${MAX_DAILY} FROM members
      WHERE class_id = ?1 AND user_id = ?2)`
    const [allowed] = await env.DB.batch([
      env.DB.prepare(`SELECT ${isAllowed} AS ok, ?3 AS items`).bind(classId, userId, count, today),
      env.DB.prepare(
        `INSERT INTO exercise_attempts (class_id, user_id, attempt_id, attempted_at, score_pct, json)
         SELECT ?1, ?2, value ->> 'key', value ->> 'at', value ->> 'score', value -> 'data'
         FROM json_each(?3) WHERE ${isAllowed}
         ${MERGE_ATTEMPT}`,
      ).bind(classId, userId, JSON.stringify(attempts), today),
      env.DB.prepare(
        `INSERT INTO lesson_logs (class_id, user_id, log_key, lesson_id, completed_at, json)
         SELECT ?1, ?2, value ->> 'key', value ->> 'lesson', value ->> 'completed', value -> 'data'
         FROM json_each(?3) WHERE ${isAllowed}
         ${MERGE_LOG}`,
      ).bind(classId, userId, JSON.stringify(logs), today),
      env.DB.prepare(
        `UPDATE members SET last_active_at = ?5, sent_day = ?4,
           sent_count = CASE WHEN sent_day = ?4 THEN sent_count ELSE 0 END + ?3
         WHERE class_id = ?1 AND user_id = ?2`,
      ).bind(classId, userId, count, today, now),
      progressChanged(env).bind(classId),
    ])
    if (!(allowed!.results[0] as { ok: number }).ok) {
      throw new ApiError(429, 'rate_limited', 'Hôm nay bạn đã gửi quá nhiều kết quả. Hãy thử lại ngày mai.')
    }
  }
  return { accepted: ops.length - rejected.length, rejected }
}

// ------ Reading back

/** Days start at midnight in Vietnam, where the learners are. */
const DAY = (column: string) => `date(${column}, '+7 hours')`
const DAY_MS = 86_400_000

/**
 * `learner_progress.json` for the whole class, or for one member. D1 does the counting and puts
 * the records together, because a long history would take more CPU time than a Worker has.
 */
export async function progressText(env: Env, classId: string, userId?: string): Promise<string> {
  const mine = userId ? 'AND r.user_id = ?2' : ''
  const query = (sql: string) => env.DB.prepare(sql).bind(...[classId, userId].filter((v) => v !== undefined))
  const attempts = `exercise_attempts r WHERE r.class_id = ?1 ${mine}`
  const logs = `lesson_logs r WHERE r.class_id = ?1 ${mine}`
  const results = await env.DB.batch([
    query(
      `SELECT c.progress_version AS version, c.course_plan ->> 'project_id' AS project_id,
         c.course_plan ->> '$.weeks[0].sessions[0].difficulty' AS difficulty
       FROM classes c WHERE c.class_id = ?1 ${userId ? 'AND ?2 IS NOT NULL' : ''}`,
    ),
    query(
      `SELECT u.email, u.name, r.role, r.notify, r.joined_at, r.last_active_at
       FROM members r JOIN users u USING (user_id) WHERE r.class_id = ?1 ${mine} ORDER BY r.joined_at`,
    ),
    query(
      `SELECT json_group_array(json(record)) AS text FROM (
         SELECT json_set(r.json, '$.learner_email', u.email) AS record
         FROM (SELECT * FROM ${logs} ORDER BY completed_at DESC LIMIT ${MAX_LOGS}) r
           JOIN users u USING (user_id) ORDER BY r.completed_at)`,
    ),
    // A busy learner cannot push out the others.
    query(
      `SELECT json_group_array(json(record)) AS text FROM (
         SELECT json_set(r.json, '$.learner_email', u.email) AS record FROM (
           SELECT *, row_number() OVER (PARTITION BY user_id ORDER BY attempted_at DESC) AS age
           FROM ${attempts}) r JOIN users u USING (user_id)
         WHERE r.age <= min(${MAX_STORED_ATTEMPTS}, ${MAX_FILE_ATTEMPTS} / max(1, (
           SELECT count(DISTINCT user_id) FROM ${attempts})))
         ORDER BY r.attempted_at)`,
    ),
    query(
      `SELECT (SELECT count(*) FROM ${attempts}) AS attempts,
         (SELECT round(avg(score_pct), 4) FROM ${attempts}) AS average,
         (SELECT count(DISTINCT lesson_id) FROM ${logs} AND r.json ->> 'status' = 'completed')
           AS lessons`,
    ),
    query(
      `SELECT tag.value AS concept, round(avg(r.score_pct), 4) AS score_pct, count(*) AS attempts,
         max(r.attempted_at) AS last_practiced_at
       FROM exercise_attempts r, json_each(r.json, '$.concept_tags') tag
       WHERE r.class_id = ?1 ${mine} GROUP BY tag.value`,
    ),
    query(
      `SELECT ${DAY('attempted_at')} AS day FROM ${attempts}
         AND json ->> '$.solution_viewed' IS NOT 1
       GROUP BY day
       HAVING count(DISTINCT json ->> '$.source_id' || '/' || (json ->> '$.exercise_id')) >= ${DAILY_GOAL}
       ORDER BY day DESC LIMIT 1000`,
    ),
    query(
      `SELECT avg(score_pct) AS mean FROM (
         SELECT score_pct, (row_number() OVER (ORDER BY attempted_at, attempt_id) - 1) / 10 AS part
         FROM ${attempts}) GROUP BY part HAVING count(*) = 10 ORDER BY part`,
    ),
  ])
  const rows = <T>(index: number) => results[index]!.results as T[]
  const [info] = rows<{ version: number; project_id: string; difficulty: number }>(0)
  const [totals] = rows<{ attempts: number; average: number | null; lessons: number }>(4)
  const concepts = rows<{
    concept: string
    score_pct: number
    attempts: number
    last_practiced_at: string
  }>(5)
  const members = rows<{ name: string | null; notify: number }>(1)

  const head = {
    schema_version: '1.0.0',
    file_type: 'learner_progress',
    project_id: info!.project_id,
    revision: info!.version,
    updated_at: iso(Date.now()),
    registered_learners: members.map(({ name, notify, ...member }) => ({
      ...member,
      ...(name && { name }),
      notify: notify === 1,
    })),
    summary: {
      total_sessions_completed: totals!.lessons,
      total_exercises_attempted: totals!.attempts,
      average_accuracy_pct: totals!.average ?? 0,
      current_streak_days: streak(rows<{ day: string }>(6).map((row) => row.day)),
      recommended_difficulty: rows<{ mean: number }>(7).reduce(
        (difficulty, { mean }) => nextDifficultyStep(difficulty, mean),
        info!.difficulty,
      ),
      mastery_by_concept: Object.fromEntries(concepts.map(({ concept, ...rest }) => [concept, rest])),
      weak_concepts: concepts
        .filter((item) => item.score_pct < WEAK_CONCEPT_BELOW_PCT)
        .map((item) => item.concept),
    },
  }
  const [lessonLogs, exerciseAttempts] = [2, 3].map((i) => rows<{ text: string }>(i)[0]!.text)
  return `${JSON.stringify(head).slice(0, -1)},"lesson_logs":${lessonLogs},"exercise_attempts":${exerciseAttempts}}`
}

/** Consecutive days that end at the latest one. `days` holds only those that reached the goal. */
function streak(days: string[]): number {
  let length = days.length ? 1 : 0
  while (
    length > 0 &&
    length < days.length &&
    Date.parse(days[length - 1]!) - Date.parse(days[length]!) === DAY_MS
  ) {
    length++
  }
  return length
}

/** Brings the file Gemini reads up to date. */
export async function writeProgress(env: Env, row: ClassRow, slots: SlotRow[], writes: Writes) {
  const id = slots.find((slot) => slot.slot_key === 'log:progress')?.file_id
  if (id) {
    const text = await progressText(env, row.class_id)
    const work = (drive: Drive) =>
      unlessGone(drive.updateDoc(id, text))
    await withDrive(env, row.owner_id, work, row.refresh_token_enc ? row : undefined)
  }
  writes.push(
    env.DB.prepare(
      `UPDATE classes SET progress_written = ?, progress_written_at = ?, last_error = NULL,
         next_run_at = ${nextRunSql()} WHERE class_id = ?`,
    ).bind(row.progress_version, iso(Date.now()), nextRunAt(row), row.class_id),
  )
}
