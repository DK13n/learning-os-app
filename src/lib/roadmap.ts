import type { LearnerProgress, ProjectManifest, RegistryIndex, WeeklyPlan } from '../schemas'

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
  const done = new Set(
    progress.lesson_logs.filter((l) => l.status === 'completed').map((l) => l.lesson_id),
  )
  const describe = (lessonId: string, plannedStatus?: string) => {
    const lesson = lessons.find((l) => l.lesson_id === lessonId)
    const isOut = lesson?.file_id && !['planned', 'draft'].includes(lesson.status)
    const isDone = done.has(lessonId) || plannedStatus === 'completed'
    const status: SessionCard['status'] = isDone ? 'completed' : isOut ? 'published' : 'planned'
    return { lessonId, status, fileId: isOut ? lesson.file_id : null }
  }
  const planned = (plan?.sessions ?? []).map((s) => ({
    ...describe(s.lesson_id, s.status),
    title: s.title,
    day: s.scheduled_day,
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
