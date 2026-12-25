import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { learnerProgressSchema, projectManifestSchema, registryIndexSchema, weeklyPlanSchema } from '../schemas'
import { courseCompletion, pickWeek, weekSessions } from './roadmap'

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
