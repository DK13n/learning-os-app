import type { LearnerProgress, ProjectManifest, RegistryIndex, WeeklyPlan } from '../schemas'
import { dayNumber } from '../services/drive/progressMerge'

export interface SessionCard {
  lessonId: string
  title: string
  status: 'planned' | 'published' | 'completed'
  /** Set once there is a lesson file to open. */
  fileId: string | null
  day?: string
  minutes?: number
  objectives: string[]
  tags: string[]
  isRemedial: boolean
  /** Opened, but not finished. */
  isStarted: boolean
  completedAt?: string
  /** Calendar days as day numbers: when the plan has it, and when it could first be opened. */
  dueDay?: number
  publishedDay?: number
}

/**
 * Sessions of one week. The plan describes them, but the registry decides whether a lesson exists
 * and the learner's log whether it is done, because the plan is not rewritten when those change.
 */
export function weekSessions(
  weekNumber: number,
  plan: WeeklyPlan | undefined,
  registry: RegistryIndex,
  progress: LearnerProgress,
): SessionCard[] {
  const lessons = registry.weeks.find((w) => w.week_number === weekNumber)?.lessons ?? []
  const logOf = (lessonId: string) => {
    const logs = progress.lesson_logs.filter((l) => l.lesson_id === lessonId)
    return logs.find((l) => l.status === 'completed') ?? logs[0]
  }
  const describe = (lessonId: string, plannedStatus?: string) => {
    const lesson = lessons.find((l) => l.lesson_id === lessonId)
    const isOut = lesson?.file_id && !['planned', 'draft'].includes(lesson.status)
    const log = logOf(lessonId)
    const isDone = log?.status === 'completed' || plannedStatus === 'completed'
    const status: SessionCard['status'] = isDone ? 'completed' : isOut ? 'published' : 'planned'
    return {
      lessonId,
      status,
      fileId: isOut ? lesson.file_id : null,
      isStarted: !isDone && log !== undefined,
      completedAt: (isDone && log?.completed_at) || undefined,
      publishedDay: dayOf(lesson?.updated_at),
    }
  }
  const planned = (plan?.sessions ?? []).map((s) => ({
    ...describe(s.lesson_id, s.status),
    title: s.title,
    day: s.scheduled_day,
    dueDay: scheduledDay(plan?.date_range, s.scheduled_day),
    minutes: s.estimated_minutes,
    objectives: s.objectives,
    tags: s.topic_tags,
    isRemedial: s.is_remedial,
  }))
  const extra = lessons
    .filter((l) => !planned.some((p) => p.lessonId === l.lesson_id))
    .map((l) => ({
      ...describe(l.lesson_id),
      title: l.title,
      minutes: l.estimated_minutes,
      objectives: [],
      tags: [],
      isRemedial: false,
    }))
  return [...planned, ...extra]
}

/** A calendar day is read as local time, not UTC. Some registries hold a revision such as `r12`. */
function dayOf(iso: string | undefined): number | undefined {
  if (!iso || !/^\d{4}-\d\d-\d\d/.test(iso)) return undefined
  const t = new Date(iso.length === 10 ? `${iso}T00:00` : iso).getTime()
  return Number.isNaN(t) ? undefined : dayNumber(t)
}

const weekdays = ['thu', 'fri', 'sat', 'sun', 'mon', 'tue', 'wed']

/** The first such weekday of the plan's dates, or their end when the day is not a weekday. */
function scheduledDay(range: WeeklyPlan['date_range'], day: string): number | undefined {
  const start = dayOf(range?.start?.slice(0, 10))
  // Day number 0 was a Thursday.
  const weekday = weekdays.indexOf(day.slice(0, 3).toLowerCase())
  if (start === undefined || weekday < 0) return dayOf(range?.end?.slice(0, 10))
  return start + ((weekday - (start % 7) + 7) % 7)
}

/** How long a lesson that can be opened has been left. Stops growing at 3. */
export interface Wait {
  days: number
  level: 1 | 2 | 3
}
export interface RoadmapSession extends SessionCard {
  wait?: Wait
  isToday: boolean
  /** Finished a moment ago. */
  isFresh: boolean
}

/** Only so many lessons get more noticeable, or a late start would make the whole page shout. */
const GROWING = 3
const FRESH_MS = 3 * 60_000

/**
 * Every week with what is still to be learned. A lesson waits from the latest of its day in the
 * plan, its publishing and the day the learner joined. One that was passed over for a later lesson
 * waits at once.
 */
export function roadmapWeeks(
  registry: RegistryIndex,
  plans: WeeklyPlan[],
  progress: LearnerProgress,
  joinedAt: string | undefined,
  now = Date.now(),
): { week: number; sessions: RoadmapSession[] }[] {
  const today = dayNumber(now)
  const joined = dayOf(joinedAt) ?? 0
  const weeks = registry.weeks
    .map(({ week_number: week }) => {
      const plan = plans.find((p) => p.week_number === week)
      return { week, sessions: weekSessions(week, plan, registry, progress) }
    })
    .sort((a, b) => a.week - b.week)
  const all = weeks.flatMap((w) => w.sessions)
  const lastDone = all.findLastIndex((s) => s.status === 'completed')
  let waiting = 0
  const waits = new Map<SessionCard, Wait>()
  all.forEach((s, i) => {
    if (s.status !== 'published') return
    const hasDate = s.dueDay !== undefined || s.publishedDay !== undefined
    const from = Math.max(s.dueDay ?? 0, s.publishedDay ?? 0, joined)
    const days = hasDate ? Math.max(0, today - from) : 0
    if (days === 0 && i > lastDone) return
    waiting += 1
    const level = waiting > GROWING || days < 3 ? 1 : days < 7 ? 2 : 3
    waits.set(s, { days, level })
  })
  return weeks.map(({ week, sessions }) => ({
    week,
    sessions: sessions.map((s) => ({
      ...s,
      wait: waits.get(s),
      isToday: s.status === 'published' && s.dueDay === today,
      isFresh: s.completedAt !== undefined && Math.abs(now - Date.parse(s.completedAt)) < FRESH_MS,
    })),
  }))
}

/** The requested week if it exists, else the current one, else the latest. */
export function pickWeek(registry: RegistryIndex, requested: number): number | undefined {
  const weeks = registry.weeks.map((w) => w.week_number)
  return [requested, registry.current_week].find((w) => weeks.includes(w)) ?? weeks.at(-1)
}

export function courseCompletion(manifest: ProjectManifest | undefined, completed: number) {
  const total = manifest
    ? manifest.curriculum_roadmap.total_weeks * manifest.learner_profile.sessions_per_week
    : 0
  return { total, percent: total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0 }
}
