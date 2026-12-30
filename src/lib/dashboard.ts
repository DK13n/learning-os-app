import type { LearnerProgress } from '../schemas'
import { DAILY_GOAL, activityByDay, dayNumber, exercisesByDay } from '../services/drive/progressMerge'

export interface ConceptMastery {
  concept: string
  score: number
  attempts: number
  lastPracticed: string
  isWeak: boolean
}

/** Weakest first. */
export function conceptMastery({ summary }: LearnerProgress): ConceptMastery[] {
  const { mastery_by_concept: mastery, weak_concepts: weak } = summary
  return Object.entries(mastery)
    .map(([concept, m]) => ({
      concept,
      score: Math.round(m.score_pct),
      attempts: m.attempts,
      lastPracticed: m.last_practiced_at,
      isWeak: weak.includes(concept),
    }))
    .sort((a, b) => a.score - b.score || a.concept.localeCompare(b.concept))
}

export interface CalendarDay {
  date: Date
  /** Anything done in the app. */
  count: number
  /** Different exercises done, which is what the streak counts. */
  exercises: number
  metGoal: boolean
  isToday: boolean
  isFuture: boolean
}

/** Whole weeks, Monday first, ending with the current one. */
export function calendarWeeks(progress: LearnerProgress, weeks: number, now = new Date()) {
  const activity = activityByDay(progress)
  const exercises = exercisesByDay(progress)
  const today = dayNumber(now.getTime())
  const mondayOffset = (now.getDay() + 6) % 7
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday): CalendarDay => {
      const offset = (week - weeks + 1) * 7 + weekday - mondayOffset
      const done = exercises.get(today + offset) ?? 0
      return {
        // Built from calendar parts so that daylight saving changes do not shift the day.
        date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset),
        count: activity.get(today + offset) ?? 0,
        exercises: done,
        metGoal: done >= DAILY_GOAL,
        isToday: offset === 0,
        isFuture: offset > 0,
      }
    }),
  )
}
