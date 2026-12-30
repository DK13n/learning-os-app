import { beforeEach, describe, expect, it } from 'vitest'
import { cron } from './harness'
import { bank, lesson, map, openClass, published, sample, settle, slot, week, write } from './openClass'

beforeEach(openClass)

describe('publishing what Gemini wrote', () => {
  it('publishes a good lesson and points Gemini at the next one', async () => {
    const { revision } = await map()
    await write('lesson:W01_S01', lesson())
    await settle()
    expect(await slot('lesson:W01_S01')).toMatchObject({ status: 'published', errors: [] })
    expect(await published('lesson:W01_S01')).toMatchObject({ lesson_id: 'W01_S01', qa_metadata: { qa_score: 95 } })
    expect(await map()).toMatchObject({
      revision: revision + 1,
      next: { fix: [], weekly_plan: 'plan:1', lesson: 'lesson:W01_S02' },
      next_lesson_brief: { slot_key: 'lesson:W01_S02', weekly_plan_ready: false },
    })
  })

  it('briefs Gemini from the published weekly plan', async () => {
    await write('plan:1', week((file) => (file.remedial_focus = ['modal_verbs'])))
    await settle()
    expect(await map()).toMatchObject({
      next: { weekly_plan: 'plan:2', lesson: 'lesson:W01_S01' },
      next_lesson_brief: {
        weekly_plan_ready: true,
        session: { objectives: ["Dùng đúng 'Would you mind + V-ing'"] },
        remedial_focus: ['modal_verbs'],
      },
    })
  })

  it('keeps the published lesson when a later version is bad, until Gemini repairs it', async () => {
    await write('lesson:W01_S01', lesson())
    await settle()
    await write('lesson:W01_S01', lesson((file) => (file.qa_metadata.qa_score = 40)))
    await settle()
    const bad = await slot('lesson:W01_S01')
    expect(bad).toMatchObject({ status: 'invalid', errors: [{ path: 'qa_metadata.qa_score' }] })
    expect((await published('lesson:W01_S01')).qa_metadata.qa_score).toBe(95)
    const { next, slots: listed } = await map()
    expect(next.fix).toEqual(['lesson:W01_S01'])
    expect(listed.find((s) => s.slot_key === 'lesson:W01_S01')).toMatchObject({
      status: 'invalid',
      has_published_version: true,
      errors: bad.errors,
    })

    await write('lesson:W01_S01', lesson((file) => (file.title = 'Bản đã sửa')))
    await settle()
    expect((await published('lesson:W01_S01')).title).toBe('Bản đã sửa')
    expect((await map()).next.fix).toEqual([])
  })

  it('does not publish a draft, but shows that it is one', async () => {
    await write('lesson:W01_S01', lesson((file) => (file.status = 'draft')))
    await settle()
    expect(await slot('lesson:W01_S01')).toMatchObject({ status: 'draft', published_at: null })
    expect(await published('lesson:W01_S01')).toBeNull()
    expect((await map()).next.lesson).toBe('lesson:W01_S01')
  })

  it.each<[string, string, string, string]>([
    ['a lesson in the slot of another', 'lesson:W01_S02', lesson(), 'lesson_id'],
    ['a plan for another week', 'plan:2', week(), 'week_number'],
    ['a week with an unplanned lesson', 'plan:1', week((f) => (f.sessions[1].lesson_id = 'W09_S01')), 'sessions[1].lesson_id'],
    ['another group’s bank', 'bank:speaking_roleplay', bank(), 'group_slug'],
    ['another class’s file', 'plan:1', week((f) => (f.project_id = 'other')), 'project_id'],
    ['invented feedback', 'log:guidelines', sample('teaching_guidelines.json', (f) => {
      f.decisions = [{ feedback_id: 'FB_x', decision: 'rejected', reason: 'x', decided_at: 'x' }]
    }), 'decisions[0].feedback_id'],
  ])('refuses %s', async (_, key, text, path) => {
    await write(key, text)
    await settle()
    const { status, errors } = await slot(key)
    expect(status).toBe('invalid')
    expect(errors.map((error) => error.path)).toContain(path)
    expect((await map()).next.fix).toEqual([key])
  })

  it('refuses a bank that lost an exercise learners already have', async () => {
    await write('bank:vocab_flashcards', bank())
    await settle()
    const before = await published('bank:vocab_flashcards')
    await write('bank:vocab_flashcards', bank((file) => (file.items[0].exercise_id = 'EX_new')))
    await settle()
    const { status, errors } = await slot('bank:vocab_flashcards')
    expect(status).toBe('invalid')
    expect(errors[0]!.message).toContain(before.items[0].exercise_id)
    expect(await published('bank:vocab_flashcards')).toEqual(before)
  })

  it('refuses a blank file only once it had been published', async () => {
    await write('lesson:W01_S01', '')
    await settle()
    expect((await slot('lesson:W01_S01')).status).toBe('empty')
    await write('lesson:W01_S01', lesson())
    await settle()
    await write('lesson:W01_S01', '')
    await settle()
    expect((await slot('lesson:W01_S01')).status).toBe('invalid')
    expect(await published('lesson:W01_S01')).not.toBeNull()
  })

  it('goes on to the other files when one is bad, one at a time', async () => {
    await write('plan:1', '{"broken"')
    await write('lesson:W01_S01', lesson())
    await cron()
    expect((await slot('plan:1')).status).toBe('invalid')
    expect((await slot('lesson:W01_S01')).status).toBe('empty')
    await cron()
    expect((await slot('lesson:W01_S01')).status).toBe('published')
  })
})
