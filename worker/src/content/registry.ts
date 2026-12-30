import type { RegistryIndex, WeeklyPlan } from '../../../src/schemas'
import type { CoursePlan } from './coursePlan'

/** What the app shows of a class: its published files, listed like an old `00_Registry_Index.json`. */

export interface RegistrySlot {
  slot_key: string
  title: string
  file_type: string
  published_at: string | null
  item_count: number | null
}

export function buildRegistry(
  plan: CoursePlan,
  slots: RegistrySlot[],
  revision: number,
  /** What readers know a file by. */
  idOf: (slotKey: string) => string = (slotKey) => slotKey,
): RegistryIndex {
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
        file_id: published_at && idOf(slot_key),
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
        plan_file_id: idOf(slot.slot_key),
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
    manifest_file_id: idOf('manifest'),
    current_week: (withLessons.at(-1) ?? weeks[0])?.week_number ?? 0,
    weeks,
    exercise_banks: published
      .filter((slot) => slot.file_type === 'exercise_bank')
      .map((slot) => ({
        group_slug: slot.slot_key.slice('bank:'.length),
        title: slot.title,
        file_id: idOf(slot.slot_key),
        // Which exercises are good enough can change with the course plan alone.
        updated_at: `r${revision}`,
        item_count: slot.item_count ?? 0,
      })),
    logs: {
      content_ledger_file_id: idOf('log:ledger'),
      learner_progress_file_id: idOf('log:progress'),
      qa_audit_log_file_id: idOf('log:qa'),
      pipeline_config_file_id: idOf('log:pipeline'),
    },
  }
}

/** The weekly plan, saying which of its lessons can be opened. */
export function openSessions(
  plan: WeeklyPlan,
  /** By slot key; null for a lesson that is not published. */
  idOf: (slotKey: string) => string | null,
): WeeklyPlan {
  const sessions = plan.sessions.map((session) => {
    const lesson_file_id = idOf(`lesson:${session.lesson_id}`)
    const status = lesson_file_id ? ('published' as const) : ('planned' as const)
    return { ...session, status, lesson_file_id }
  })
  return { ...plan, sessions }
}
