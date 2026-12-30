import type { RegistryIndex, WeeklyPlan } from '../../src/schemas'
import { buildManifest, listClassFiles } from './content/classFiles'
import type { CoursePlan } from './content/coursePlan'
import type { Env } from './env'
import { ApiError, json, rawJson } from './http'

/** What members read: published versions only, under their slot keys instead of Drive IDs. */

const LEARNER_FILES = /^(plan|lesson|bank):/
/** Whoever owns the class may also look at what Gemini logs. */
const OWNER_FILES = /^log:(ledger|qa|pipeline|guidelines)$/

const MINIMUM_SCORE = `(SELECT c.course_plan ->> '$.knowledge_verification_policy.minimum_qa_score'
  FROM classes c WHERE c.class_id = t.class_id)`
const isGoodEnough = `(item.value ->> 'qa_score') >= ${MINIMUM_SCORE}`

interface RegistrySlot {
  slot_key: string
  title: string
  file_type: string
  published_at: string | null
  item_count: number | null
}

export async function getRegistry(
  request: Request,
  env: Env,
  classId: string,
): Promise<Response> {
  const known = Number(request.headers.get('If-None-Match')?.match(/r(\d+)/)?.[1] ?? 0)
  const [classes, slots] = await env.DB.batch([
    env.DB.prepare(
      `SELECT content_revision, CASE WHEN content_revision != ?2 THEN course_plan END AS course_plan
       FROM classes WHERE class_id = ?1`,
    ).bind(classId, known),
    env.DB.prepare(
      `SELECT s.slot_key, s.title, s.file_type, s.published_at,
         CASE WHEN s.file_type = 'exercise_bank' THEN (
           SELECT count(*) FROM contents t, json_each(t.json, '$.items') item
           WHERE t.class_id = s.class_id AND t.slot_key = s.slot_key AND ${isGoodEnough}
         ) END AS item_count
       FROM classes c JOIN slots s USING (class_id)
       WHERE c.class_id = ?1 AND c.content_revision != ?2
         AND s.file_type IN ('weekly_plan', 'lesson', 'exercise_bank')
         AND (s.in_plan = 1 OR s.published_at IS NOT NULL)
       ORDER BY s.slot_key`,
    ).bind(classId, known),
  ])
  const row = classes!.results[0] as { content_revision: number; course_plan: string | null }
  const headers = { ETag: `"r${row.content_revision}"`, 'Cache-Control': 'private, no-cache' }
  if (row.course_plan === null) return new Response(null, { status: 304, headers })
  const plan = JSON.parse(row.course_plan) as CoursePlan
  const registry = buildRegistry(plan, slots!.results as unknown as RegistrySlot[], row.content_revision)
  return Response.json(registry, { headers })
}

function buildRegistry(plan: CoursePlan, slots: RegistrySlot[], revision: number): RegistryIndex {
  const published = slots.filter((slot) => slot.published_at !== null)
  const sessions = new Map(
    plan.weeks.flatMap((week) => week.sessions.map((session) => [session.lesson_id, session])),
  )
  const lessonsOf = (week: number) =>
    slots.flatMap(({ slot_key, title, file_type, published_at }) => {
      const [, lesson_id = '', w, s] = slot_key.match(/^lesson:(W(\d+)_S(\d+))$/) ?? []
      if (file_type !== 'lesson' || Number(w) !== week) return []
      const session = sessions.get(lesson_id)
      return {
        lesson_id,
        session_number: Number(s),
        title,
        file_id: published_at && slot_key,
        ...(published_at && { updated_at: published_at }),
        status: published_at ? 'published' : 'planned',
        ...(session && {
          difficulty: session.difficulty,
          estimated_minutes: session.estimated_minutes,
        }),
      }
    })
  const weeks = published
    .filter((slot) => slot.file_type === 'weekly_plan')
    .map((slot) => {
      const week_number = Number(slot.slot_key.slice('plan:'.length))
      return {
        week_number,
        plan_file_id: slot.slot_key,
        // Its sessions change status whenever something gets published.
        plan_updated_at: `r${revision}`,
        title: slot.title,
        lessons: lessonsOf(week_number),
      }
    })
    .sort((a, b) => a.week_number - b.week_number)
  const withLessons = weeks.filter((week) => week.lessons.some((lesson) => lesson.file_id))
  return {
    schema_version: '1.0.0',
    file_type: 'registry_index',
    project_id: plan.project_id,
    revision,
    updated_at: published.reduce((last, slot) => (slot.published_at! > last ? slot.published_at! : last), ''),
    manifest_file_id: 'manifest',
    current_week: (withLessons.at(-1) ?? weeks[0])?.week_number ?? 0,
    weeks,
    exercise_banks: published
      .filter((slot) => slot.file_type === 'exercise_bank')
      .map((slot) => ({
        group_slug: slot.slot_key.slice('bank:'.length),
        title: slot.title,
        file_id: slot.slot_key,
        // Which exercises are good enough can change with the course plan alone.
        updated_at: `r${revision}`,
        item_count: slot.item_count ?? 0,
      })),
    logs: {
      content_ledger_file_id: 'log:ledger',
      learner_progress_file_id: 'log:progress',
      qa_audit_log_file_id: 'log:qa',
      pipeline_config_file_id: 'log:pipeline',
    },
  }
}

const notPublished = () => new ApiError(404, 'not_found', 'Nội dung này chưa được đăng.')

export async function getContent(
  env: Env,
  classId: string,
  role: 'owner' | 'learner',
  slotKey: string,
): Promise<Response> {
  if (slotKey === 'manifest') return json(await getManifest(env, classId))
  if (OWNER_FILES.test(slotKey)) {
    if (role !== 'owner') throw new ApiError(403, 'forbidden', 'Chỉ chủ lớp xem được nhật ký.')
  } else if (!LEARNER_FILES.test(slotKey)) throw notPublished()

  if (slotKey.startsWith('plan:')) return json(await getWeek(env, classId, slotKey))
  // Filtered by D1, because parsing a whole bank here would cost the Worker's CPU time.
  const text = await env.DB.prepare(
    `SELECT CASE WHEN t.slot_key LIKE 'bank:%' THEN json_set(t.json, '$.items', json((
         SELECT json_group_array(json(item.value)) FROM json_each(t.json, '$.items') item
         WHERE ${isGoodEnough}
       ))) ELSE t.json END AS json
     FROM contents t WHERE t.class_id = ? AND t.slot_key = ?`,
  )
    .bind(classId, slotKey)
    .first<string>('json')
  if (text === null) throw notPublished()
  return rawJson(text)
}

/** The weekly plan, saying which of its lessons can be opened. */
async function getWeek(env: Env, classId: string, slotKey: string): Promise<WeeklyPlan> {
  const [contents, lessons] = await env.DB.batch([
    env.DB.prepare('SELECT json FROM contents WHERE class_id = ? AND slot_key = ?').bind(
      classId,
      slotKey,
    ),
    env.DB.prepare(
      `SELECT slot_key FROM slots
       WHERE class_id = ? AND file_type = 'lesson' AND published_at IS NOT NULL`,
    ).bind(classId),
  ])
  const row = contents!.results[0] as { json: string } | undefined
  if (!row) throw notPublished()
  const keys = new Set((lessons!.results as { slot_key: string }[]).map((slot) => slot.slot_key))
  const plan = JSON.parse(row.json) as WeeklyPlan
  const sessions = plan.sessions.map((session) => {
    const key = `lesson:${session.lesson_id}`
    const isOpen = keys.has(key)
    return {
      ...session,
      status: isOpen ? ('published' as const) : ('planned' as const),
      lesson_file_id: isOpen ? key : null,
    }
  })
  return { ...plan, sessions }
}

/** Without the addresses that get notifications: they are other people's. */
async function getManifest(env: Env, classId: string) {
  const row = await env.DB.prepare('SELECT course_plan, created_at FROM classes WHERE class_id = ?')
    .bind(classId)
    .first<{ course_plan: string; created_at: string }>()
  const plan = JSON.parse(row!.course_plan) as CoursePlan
  const manifest = buildManifest(
    {
      plan,
      coursePlanFileId: '',
      owner: { email: '', name: null },
      appUrl: env.APP_ORIGIN,
      createdAt: row!.created_at,
      now: row!.created_at,
    },
    listClassFiles(plan).map((file) => ({ ...file, file_id: file.slot_key })),
  )
  const { recipient_email: _, ...config } = manifest.notification_config
  return { ...manifest, notification_config: { ...config, recipient_emails: [] } }
}
