import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { learnerProgressSchema, projectManifestSchema, registryIndexSchema, weeklyPlanSchema } from '../schemas'
import { courseCompletion, pickWeek, roadmapWeeks, weekSessions } from './roadmap'

const read = (name: string) =>
  JSON.parse(readFileSync(`fixtures/demo_english/${name}`, 'utf8')) as unknown
const plan = weeklyPlanSchema.parse(read('W01_plan.json'))
const registry = registryIndexSchema.parse(read('00_Registry_Index.json'))
const progress = learnerProgressSchema.parse(read('learner_progress.json'))
const fresh = { ...progress, lesson_logs: [] }

describe('weekSessions', () => {
  const statuses = (...args: Parameters<typeof weekSessions>) =>
    weekSessions(...args).map((s) => [s.lessonId, s.status])

  it('marks sessions from the learner log and the registry', () => {
    expect(statuses(1, plan, registry, progress)).toEqual([
      ['W01_S01', 'completed'],
      ['W01_S02', 'planned'],
    ])
    expect(statuses(1, plan, registry, fresh)[0]).toEqual(['W01_S01', 'published'])
  })

  it('shows a lesson as published although the older plan still says planned', () => {
    const next = structuredClone(registry)
    next.weeks[0]!.lessons.push({
      lesson_id: 'W01_S02', session_number: 2, title: 'x', file_id: 'F2', status: 'published',
    })
    expect(weekSessions(1, plan, next, fresh)[1]).toMatchObject({ status: 'published', fileId: 'F2' })
  })

  it('falls back to registry lessons without a plan', () => {
    expect(statuses(1, undefined, registry, fresh)).toEqual([['W01_S01', 'published']])
  })
})

describe('roadmapWeeks', () => {
  // Monday 28 December to Sunday 3 January; one lesson a day from Monday.
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
  const id = (i: number) => `W01_S0${i + 1}`
  const week = { ...plan, sessions: days.map((scheduled_day, i) => ({
    ...plan.sessions[0]!, lesson_id: id(i), session_number: i + 1, scheduled_day, status: 'published' as const,
  })) }
  const out = structuredClone(registry)
  out.weeks[0]!.lessons = days.map((_, i) => ({
    lesson_id: id(i), session_number: i + 1, title: 'x', file_id: `F${i}`, status: 'published',
  }))
  const done = (...lessons: number[]) => ({
    ...fresh,
    lesson_logs: lessons.map((i) => ({
      ...progress.lesson_logs[0]!, lesson_id: id(i), status: 'completed' as const, completed_at: '2026-12-29T03:00:00Z',
    })),
  })
  const on = (month: number, day: number) => new Date(2026, month - 1, day, 9).getTime()
  const waits = (learned: typeof progress, now: number, joined?: string, index = out) =>
    roadmapWeeks(index, [week], learned, joined, now)[0]!.sessions.map((s) => s.wait && [s.wait.days, s.wait.level])

  it('waits from the day after the one in the plan', () => {
    expect(waits(fresh, on(12, 28))).toEqual([undefined, undefined, undefined, undefined, undefined])
    expect(waits(fresh, on(12, 30))).toEqual([[2, 1], [1, 1], undefined, undefined, undefined])
    expect(roadmapWeeks(out, [week], fresh, undefined, on(12, 30))[0]!.sessions[2]!.isToday).toBe(true)
  })
  it('grows after 3, 7 and 14 days', () => {
    expect(waits(done(0), on(12, 38))).toEqual([undefined, [9, 3], [8, 3], [7, 3], [6, 2]])
    expect(waits(fresh, on(12, 34))).toEqual([[6, 2], [5, 2], [4, 2], [3, 2], [2, 1]])
    expect(waits(fresh, on(12, 42)).map((w) => w?.[1])).toEqual([4, 3, 3, 3, 3])
  })
  it('shows a lesson that was passed over at once', () => {
    expect(waits(done(1), on(12, 28))).toEqual([[0, 1], undefined, undefined, undefined, undefined])
  })
  it('counts from joining or publishing when that was later', () => {
    expect(waits(fresh, on(12, 38), '2027-01-06T01:00:00Z')[0]).toEqual([1, 1])
    const late = structuredClone(out)
    late.weeks[0]!.lessons[0]!.updated_at = '2027-01-04T05:00:00Z'
    expect(waits(fresh, on(12, 38), undefined, late)[0]).toEqual([3, 2])
  })
  it('makes no claim about lessons without any date', () => {
    const sessions = roadmapWeeks(out, [], fresh, undefined, on(12, 38))[0]!.sessions
    expect(sessions.every((s) => !s.wait)).toBe(true)
  })
})

it('picks the requested, current or latest week', () => {
  const weeks = [1, 2, 3].map((n) => ({ ...registry.weeks[0]!, week_number: n }))
  const many = { ...registry, weeks, current_week: 2 }
  expect(pickWeek(many, 1)).toBe(1)
  expect(pickWeek(many, 9)).toBe(2)
  expect(pickWeek({ ...many, current_week: 0 }, NaN)).toBe(3)
  expect(pickWeek({ ...many, weeks: [] }, 1)).toBeUndefined()
})

it('measures completion against the whole course', () => {
  const manifest = projectManifestSchema.parse(read('00_Project_Manifest.json'))
  expect(courseCompletion(manifest, 8)).toEqual({ total: 32, percent: 25 })
  expect(courseCompletion(undefined, 8)).toEqual({ total: 0, percent: 0 })
})
