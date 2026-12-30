/*
 * Names for what agents write as codes. Codes, file names and raw task names never reach the
 * screen, except folded away in the details of an error.
 */
import type { PipelineConfig, QaAuditLog, RegistryIndex } from '../schemas'
import { weekdayLabel } from './messages'

const LESSON = 'Bài học'

/** `W01_S02` → `Tuần 1, buổi 2`, for a lesson whose title is not known here. */
export function lessonName(lessonId: string): string {
  const [, week, session] = /^W(\d+)_S(\d+)/i.exec(lessonId) ?? []
  return week ? `Tuần ${Number(week)}, buổi ${Number(session)}` : LESSON
}

export function lessonTitle(registry: RegistryIndex | undefined, lessonId: string): string {
  const lesson = registry?.weeks.flatMap((w) => w.lessons).find((l) => l.lesson_id === lessonId)
  return lesson?.title ?? lessonName(lessonId)
}

/** What a quality check was about. `groups` holds the titles of the exercise groups by slug. */
export function auditTitle(
  { target_type: type, target_id: id }: Pick<QaAuditLog['entries'][number], 'target_type' | 'target_id'>,
  registry: RegistryIndex | undefined,
  groups: ReadonlyMap<string, string>,
): string {
  if (type === 'lesson') return lessonTitle(registry, id)
  if (type === 'exercise_bank') return groups.get(id) ?? 'Bộ bài tập'
  const week = /^W(\d+)/i.exec(id)?.[1]
  return week ? `Kế hoạch tuần ${Number(week)}` : 'Kế hoạch tuần'
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()

type Task = PipelineConfig['scheduled_tasks'][number]

/** `[LearningOS] My class - Ke hoach tuan` → `Lập kế hoạch tuần`. */
export function taskTitle({ name }: Pick<Task, 'name'>, className: string): string {
  let title = name.replace(/^\s*\[[^\]]*\]\s*/, '')
  if (title.startsWith(className)) title = title.slice(className.length).replace(/^[\s:–—-]+/, '')
  const words = plain(title)
  if (/ke hoach tuan|weekly plan/.test(words)) return 'Lập kế hoạch tuần'
  if (/(tao|soan) bai/.test(words)) {
    return /thong bao|nhac/.test(words) ? 'Soạn bài và báo lịch học' : 'Soạn bài'
  }
  return title || 'Việc theo lịch'
}

const cadences: Record<string, string> = {
  daily: 'Hằng ngày',
  weekly: 'Hằng tuần',
  study_days: 'Các ngày học',
}
export const taskTime = ({ cadence, days }: Pick<Task, 'cadence' | 'days'>): string =>
  days?.length ? days.map(weekdayLabel).join(', ') : (cadences[cadence] ?? '')

export function fileLabel(filename: string): string {
  if (/_lesson\.json$/i.test(filename)) {
    const place = lessonName(filename)
    return place === LESSON ? LESSON : `${LESSON} ${place.toLowerCase()}`
  }
  const week = /^W(\d+)_plan/i.exec(filename)?.[1]
  if (week) return `Kế hoạch tuần ${Number(week)}`
  if (/_bank\.json$/i.test(filename)) return 'Bộ bài tập'
  if (/course_plan/i.test(filename)) return 'Kế hoạch khóa học'
  if (/progress/i.test(filename)) return 'Tiến độ học'
  if (/manifest/i.test(filename)) return 'Thông tin lớp'
  return 'Dữ liệu của lớp'
}
