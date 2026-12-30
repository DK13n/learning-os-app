import {
  normalizeEmail,
  type ExerciseAttempt,
  type LearnerProgress,
  type LessonLog,
  type RegisteredLearner,
} from '../../schemas'
import type { ProgressDelta } from '../cache/db'

/** Per learner. */
export const MAX_STORED_ATTEMPTS = 500
/** Keeps the whole file within what a Google Doc can hold. */
export const MAX_FILE_ATTEMPTS = 1500
export const WEAK_CONCEPT_BELOW_PCT = 70
/** A day counts towards the streak from this many different exercises. */
export const DAILY_GOAL = 5
/** Difficulty is reviewed once per this many attempts, moving at most one level. */
export const DIFFICULTY_WINDOW = 10
const RAISE_FROM_PCT = 90
const LOWER_BELOW_PCT = 60

const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0)
const later = (a: string, b: string) => (time(b) > time(a) ? b : a)
const round = (n: number) => Math.round(n * 1e4) / 1e4

export function emptyProgress(projectId: string, difficulty: number): LearnerProgress {
  return {
    schema_version: '1.0.0',
    file_type: 'learner_progress',
    project_id: projectId,
    revision: 1,
    updated_at: new Date().toISOString(),
    summary: {
      total_sessions_completed: 0,
      total_exercises_attempted: 0,
      average_accuracy_pct: 0,
      current_streak_days: 0,
      recommended_difficulty: Math.min(10, Math.max(1, Math.round(difficulty))),
      mastery_by_concept: {},
      weak_concepts: [],
    },
    registered_learners: [],
    lesson_logs: [],
    exercise_attempts: [],
  }
}

const TEST_ID = 'connection-test'

/** Records left by connection tests. They never count towards anything a learner sees. */
export const isSyntheticTestAttempt = (
  attempt: Pick<ExerciseAttempt, 'attempt_id' | 'exercise_id' | 'source_id'>,
): boolean =>
  attempt.exercise_id === TEST_ID ||
  attempt.source_id === TEST_ID ||
  attempt.attempt_id.startsWith('test-')

const isTestLog = (log: LessonLog) => log.lesson_id === TEST_ID || log.log_id?.startsWith('test-')

const realAttempts = (progress: LearnerProgress) =>
  progress.exercise_attempts.filter((a) => !isSyntheticTestAttempt(a))
const realLogs = (progress: LearnerProgress) => progress.lesson_logs.filter((l) => !isTestLog(l))

/** Whose record this is; `legacy` for records from before learners were told apart. */
const ownerOf = (record: { learner_email?: string }) =>
  normalizeEmail(record.learner_email) ?? 'legacy'

const sessionOf = (log: LessonLog) => log.session_id ?? log.lesson_id

function mergeLessonLog(a: LessonLog, b: LessonLog): LessonLog {
  const [older, newer] = time(b.completed_at) >= time(a.completed_at) ? [a, b] : [b, a]
  return {
    ...older,
    ...newer,
    status: a.status === 'completed' || b.status === 'completed' ? 'completed' : 'in_progress',
    started_at: time(a.started_at) <= time(b.started_at) ? a.started_at : b.started_at,
    time_spent_seconds: Math.max(a.time_spent_seconds, b.time_spent_seconds),
  }
}

/** Attempts and lesson starts or completions per local calendar day, keyed by day number. */
export function activityByDay(progress: LearnerProgress): Map<number, number> {
  const times = [
    ...realAttempts(progress).map((a) => time(a.attempted_at)),
    ...realLogs(progress).flatMap((l) => [time(l.started_at), time(l.completed_at)]),
  ].filter((t) => t > 0)
  const counts = new Map<number, number>()
  for (const day of times.map(dayNumber)) counts.set(day, (counts.get(day) ?? 0) + 1)
  return counts
}

/**
 * Different exercises done per local calendar day. Opening or finishing a lesson takes one tap, and
 * so does repeating an exercise or looking at its answer, so none of those count.
 */
export function exercisesByDay(progress: LearnerProgress): Map<number, number> {
  const days = new Map<number, Set<string>>()
  for (const attempt of realAttempts(progress)) {
    const at = time(attempt.attempted_at)
    if (!at || attempt.solution_viewed === true) continue
    const day = dayNumber(at)
    // Inline exercises are only unique within their lesson.
    const exercise = `${attempt.source_id}/${attempt.exercise_id}`
    days.set(day, (days.get(day) ?? new Set()).add(exercise))
  }
  return new Map([...days].map(([day, exercises]) => [day, exercises.size]))
}

/** Days that reached the goal, newest first. */
const goalDays = (progress: LearnerProgress) =>
  [...exercisesByDay(progress)]
    .filter(([, count]) => count >= DAILY_GOAL)
    .map(([day]) => day)
    .sort((a, b) => b - a)

export function dayNumber(t: number): number {
  const d = new Date(t)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000
}

/** The stored streak dates from the last day that reached the goal; missing a whole day loses it. */
export function currentStreak(progress: LearnerProgress, now = Date.now()): number {
  const lastDay = goalDays(progress)[0]
  if (lastDay === undefined || dayNumber(now) - lastDay > 1) return 0
  return progress.summary.current_streak_days
}

/** Length of the run of consecutive local days that ends at the last one to reach the goal. */
function streak(progress: LearnerProgress): { days: number; reachesOldest: boolean } {
  const days = goalDays(progress)
  let run = days.length ? 1 : 0
  while (run > 0 && run < days.length && days[run] === days[run - 1]! - 1) run++
  return { days: run, reachesOldest: run === days.length }
}

type Summary = LearnerProgress['summary']
type Stats = Pick<
  Summary,
  'total_exercises_attempted' | 'average_accuracy_pct' | 'mastery_by_concept'
>
const NO_STATS: Stats = {
  total_exercises_attempted: 0,
  average_accuracy_pct: 0,
  mastery_by_concept: {},
}

function addAttempts(stats: Stats, attempts: ExerciseAttempt[]): Stats {
  let { total_exercises_attempted: total, average_accuracy_pct: average } = stats
  const mastery = { ...stats.mastery_by_concept }
  for (const attempt of attempts) {
    average = round((average * total + attempt.score_pct) / (total + 1))
    total++
    for (const concept of new Set(attempt.concept_tags)) {
      const old = mastery[concept]
      mastery[concept] = old
        ? {
            ...old,
            score_pct: round((old.score_pct * old.attempts + attempt.score_pct) / (old.attempts + 1)),
            attempts: old.attempts + 1,
            last_practiced_at: later(old.last_practiced_at, attempt.attempted_at),
          }
        : { score_pct: attempt.score_pct, attempts: 1, last_practiced_at: attempt.attempted_at }
    }
  }
  return {
    total_exercises_attempted: total,
    average_accuracy_pct: average,
    mastery_by_concept: mastery,
  }
}

const weakConcepts = (mastery: Summary['mastery_by_concept']) =>
  Object.entries(mastery)
    .filter(([, m]) => m.score_pct < WEAK_CONCEPT_BELOW_PCT)
    .map(([concept]) => concept)

/** Lessons, not logs: learners who share a classroom each log the same lesson. */
const completedLessons = (logs: LessonLog[]) =>
  new Set(logs.filter((l) => l.status === 'completed').map((l) => l.lesson_id)).size

const byTime = (a: ExerciseAttempt, b: ExerciseAttempt) =>
  time(a.attempted_at) - time(b.attempted_at)

/** Drops the oldest attempts of each learner, so a busy one cannot push out the others. */
function capHistory(attempts: ExerciseAttempt[]): ExerciseAttempt[] {
  const owners = new Set(attempts.map(ownerOf)).size
  const limit = Math.min(MAX_STORED_ATTEMPTS, Math.floor(MAX_FILE_ATTEMPTS / Math.max(1, owners)))
  const kept = new Map<string, number>()
  return attempts
    .toReversed()
    .filter((attempt) => {
      const count = (kept.get(ownerOf(attempt)) ?? 0) + 1
      kept.set(ownerOf(attempt), count)
      return count <= limit
    })
    .reverse()
}

/** Adds or changes one learner. Fields missing from the patch keep their value. */
function upsertLearner(
  learners: Map<string, RegisteredLearner>,
  patch: RegisteredLearner,
): void {
  const email = normalizeEmail(patch.email)
  if (!email) return
  const old = learners.get(email)
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
  const now = new Date().toISOString()
  const merged = { notify: true, joined_at: now, last_active_at: now, ...old, ...defined, email }
  learners.set(email, { ...merged, role: old?.role ?? patch.role ?? 'learner' })
}

function mergeLearners(base: RegisteredLearner[], deltas: ProgressDelta[]): RegisteredLearner[] {
  const learners = new Map<string, RegisteredLearner>()
  for (const learner of base) {
    const email = normalizeEmail(learner.email)
    // A repeated record only fills gaps left by the first one.
    if (email) learners.set(email, { ...learner, ...learners.get(email), email })
  }
  for (const delta of deltas) if (delta.kind === 'learner') upsertLearner(learners, delta.learner)
  return [...learners.values()]
}

function mergeLessonLogs(logs: LessonLog[]): LessonLog[] {
  const merged: LessonLog[] = []
  for (const log of logs) {
    const i = merged.findIndex((other) =>
      log.log_id && other.log_id
        ? log.log_id === other.log_id
        : sessionOf(log) === sessionOf(other) && ownerOf(log) === ownerOf(other),
    )
    if (i < 0) merged.push(log)
    else merged[i] = mergeLessonLog(merged[i]!, log)
  }
  return merged
}

/**
 * Union-merges changes into the latest Drive copy without losing anyone's records. Known attempt
 * IDs are not counted twice, so replaying the same changes is harmless. The summary is computed
 * from the history without connection tests; once history was cut, the stored totals are the only
 * record of the older part and new attempts are added to them. Leaves `revision` and `updated_at`
 * to the caller.
 */
export function mergeLearnerProgress(
  base: LearnerProgress,
  deltas: ProgressDelta[],
): LearnerProgress {
  const attempts = new Map(base.exercise_attempts.map((a) => [a.attempt_id, a]))
  const fresh: ExerciseAttempt[] = []
  for (const delta of deltas) {
    if (delta.kind !== 'attempt') continue
    const { attempt } = delta
    const known = attempts.get(attempt.attempt_id)
    if (known && time(attempt.attempted_at) <= time(known.attempted_at)) continue
    attempts.set(attempt.attempt_id, attempt)
    if (!known && !isSyntheticTestAttempt(attempt)) fresh.push(attempt)
  }
  fresh.sort(byTime)

  const newLogs = deltas.flatMap((delta) => (delta.kind === 'lesson' ? [delta.log] : []))
  const merged: LearnerProgress = {
    ...base,
    registered_learners: mergeLearners(base.registered_learners ?? [], deltas),
    lesson_logs: mergeLessonLogs([...base.lesson_logs, ...newLogs]),
    exercise_attempts: [...attempts.values()].sort(byTime),
  }

  const wasCut = base.summary.total_exercises_attempted > base.exercise_attempts.length
  const stats = wasCut
    ? addAttempts(base.summary, fresh)
    : addAttempts(NO_STATS, realAttempts(merged))
  // Agents may rate concepts nobody has practised yet; those have no attempts to compute from.
  const practised = new Set(merged.exercise_attempts.flatMap((a) => a.concept_tags))
  const mastery = {
    ...Object.fromEntries(
      Object.entries(base.summary.mastery_by_concept).filter(([c]) => !practised.has(c)),
    ),
    ...stats.mastery_by_concept,
  }
  const flagged = base.summary.weak_concepts.filter((c) => !practised.has(c) && !mastery[c])
  const { days, reachesOldest } = streak(merged)
  const summary: Summary = {
    ...base.summary,
    ...stats,
    mastery_by_concept: mastery,
    weak_concepts: [...weakConcepts(mastery), ...flagged],
    total_sessions_completed: completedLessons(realLogs(merged)),
    current_streak_days:
      wasCut && reachesOldest ? Math.max(days, base.summary.current_streak_days) : days,
    recommended_difficulty: nextDifficulty(
      base.summary.recommended_difficulty,
      stats.total_exercises_attempted - fresh.length,
      realAttempts(base),
      fresh,
    ),
  }
  return { ...merged, summary, exercise_attempts: capHistory(merged.exercise_attempts) }
}

/** After a review of `DIFFICULTY_WINDOW` attempts with this mean score. */
export function nextDifficultyStep(current: number, mean: number): number {
  const step = mean >= RAISE_FROM_PCT ? 1 : mean < LOWER_BELOW_PCT ? -1 : 0
  return Math.min(10, Math.max(1, current + step))
}

function nextDifficulty(
  current: number,
  totalBefore: number,
  before: ExerciseAttempt[],
  fresh: ExerciseAttempt[],
): number {
  const history = [...before, ...fresh]
  let difficulty = current
  for (let i = 1; i <= fresh.length; i++) {
    if ((totalBefore + i) % DIFFICULTY_WINDOW !== 0) continue
    const recent = history.slice(0, before.length + i).slice(-DIFFICULTY_WINDOW)
    const mean = recent.reduce((sum, a) => sum + a.score_pct, 0) / recent.length
    difficulty = nextDifficultyStep(difficulty, mean)
  }
  return difficulty
}

/**
 * One learner's part of a merged progress file, for display only. Records without an email predate
 * registration: they are the owner's, or anyone's while nobody has registered. Without an email
 * the whole file is shown. Connection tests are left out.
 */
export function learnerView(progress: LearnerProgress, email: string | undefined): LearnerProgress {
  const learners = progress.registered_learners ?? []
  const seesLegacy =
    learners.length === 0 || learners.find((l) => l.email === email)?.role === 'owner'
  const isMine = (record: { learner_email?: string }) => {
    const owner = ownerOf(record)
    return !email || owner === email || (owner === 'legacy' && seesLegacy)
  }
  const attempts = realAttempts(progress)
  const logs = realLogs(progress)
  const mine = attempts.filter(isMine)
  const myLogs = logs.filter(isMine)

  // Pages look lessons up by ID, so each gets one log.
  const byLesson = new Map<string, LessonLog>()
  for (const log of myLogs) {
    const other = byLesson.get(log.lesson_id)
    byLesson.set(log.lesson_id, other ? mergeLessonLog(other, log) : log)
  }
  const view = {
    ...progress,
    exercise_attempts: mine,
    lesson_logs: [...byLesson.values()],
  }
  // Alone in the file, the stored summary also covers history that was cut.
  if (mine.length === attempts.length && myLogs.length === logs.length) return view
  const stats = addAttempts(NO_STATS, mine)
  return {
    ...view,
    summary: {
      ...progress.summary,
      ...stats,
      weak_concepts: weakConcepts(stats.mastery_by_concept),
      total_sessions_completed: completedLessons(view.lesson_logs),
      current_streak_days: streak(view).days,
    },
  }
}
