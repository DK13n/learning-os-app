import { beforeEach, describe, expect, it } from 'vitest'
import { validateDriveFile } from '../../src/schemas'
import { classes, cron, env, google, planWith } from './harness'
import { lesson, map, openClass, planId, published, readDoc, settle, slot, slots, write } from './openClass'

beforeEach(openClass)

describe('changing the course plan', () => {
  const session = (lesson_id: string, session_number: number) => ({
    lesson_id,
    session_number,
    title: 'Buổi mới',
    topic_tags: ['new'],
    difficulty: 3,
    estimated_minutes: 25,
  })

  it('creates only the files of a new week, and tells Gemini about them', async () => {
    const before = new Set(google.state.files.keys())
    google.write(planId, planWith((plan) => {
      plan.plan_revision = 2
      plan.curriculum_roadmap.total_weeks = 3
      plan.weeks.push({ week_number: 3, title: 'Tuần 3', goal: 'x', sessions: [session('W03_S01', 1)] })
    }))
    await settle()
    const added = [...google.state.files.values()].filter((file) => !before.has(file.id))
    expect(added.map((file) => file.name).sort()).toEqual(['W03', 'W03_S01_lesson.json', 'W03_plan.json'])
    expect((await map()).slots.map((s) => s.slot_key)).toContain('lesson:W03_S01')
  })

  it('retires what was dropped, keeps what was published, and takes it back', async () => {
    const second = lesson((file) => Object.assign(file, { lesson_id: 'W01_S02', session_number: 2 }))
    await write('lesson:W01_S02', second)
    await settle()
    const files = google.state.files.size
    google.write(planId, planWith((plan) => {
      for (const { sessions } of plan.weeks) sessions.length = 1
    }))
    await settle()
    expect((await classes())[0]!.plan_issues).toEqual([])
    expect(await slot('lesson:W01_S02')).toMatchObject({ in_plan: false, status: 'published' })
    expect(await slot('lesson:W02_S02')).toMatchObject({ in_plan: false, status: 'retired' })
    expect(await published('lesson:W01_S02')).not.toBeNull()
    const statuses = new Map((await map()).slots.map((s) => [s.slot_key, s.status]))
    expect(statuses.get('lesson:W01_S02')).toBe('retired')

    google.write(planId, planWith((plan) => (plan.plan_revision = 3)))
    await settle()
    expect(await slot('lesson:W01_S02')).toMatchObject({ in_plan: true, status: 'published' })
    expect(await slot('lesson:W02_S02')).toMatchObject({ in_plan: true, status: 'empty' })
    expect(google.state.files.size).toBe(files)
  })

  it('renames without losing the notification settings in the manifest', async () => {
    const manifest = await readDoc('manifest')
    manifest.notification_config.recipient_emails.push('learner@example.com')
    manifest.notification_config.excluded_emails = ['no@example.com']
    await write('manifest', JSON.stringify(manifest))
    google.write(planId, planWith((plan) => (plan.title = 'Tên mới')))
    await settle()
    const updated = await readDoc('manifest')
    expect(validateDriveFile('00_Project_Manifest.json', updated)).toMatchObject({ ok: true })
    expect(updated).toMatchObject({ title: 'Tên mới', created_at: manifest.created_at })
    expect(updated.notification_config).toEqual(manifest.notification_config)
    expect((await classes())[0]).toMatchObject({ title: 'Tên mới' })
  })

  it('does not overwrite a manifest it cannot read', async () => {
    await write('manifest', '{"notification_config": broken')
    google.write(planId, planWith((plan) => (plan.title = 'Tên mới')))
    await settle()
    const { file_id } = await slot('manifest')
    expect(google.state.files.get(file_id)!.text).toBe('{"notification_config": broken')
    expect((await classes())[0]!.last_error).toContain('00_Project_Manifest.json')
  })

  it.each<[string, () => string, string]>([
    ['a changed class ID', () => planWith((plan) => (plan.project_id = 'other')), 'project_id'],
    ['a mistake', () => planWith((plan) => delete plan.weeks[1].title), 'weeks[1].title'],
    ['a blank file', () => '', ''],
  ])('keeps the current plan after %s', async (_, text, path) => {
    const before = await slots()
    google.write(planId, text())
    await settle()
    expect((await classes())[0]!.plan_issues.map((issue) => issue.path)).toEqual([path])
    expect(await slots()).toEqual(before)
    google.write(planId, planWith(() => {}))
    await settle()
    expect((await classes())[0]!.plan_issues).toEqual([])
  })

  it('adds a new block type to the manifest', async () => {
    google.write(planId, planWith((plan) => plan.lesson_blueprint.enabled_block_types.push('visual_lab')))
    await settle()
    expect((await readDoc('manifest')).lesson_blueprint.enabled_block_types).toContain('visual_lab')
  })

  it('takes over a plan that only an older version of the app refused', async () => {
    google.write(planId, planWith((plan) => plan.lesson_blueprint.enabled_block_types.push('visual_lab')))
    const { modifiedTime } = google.state.files.get(planId)!
    await env.DB.prepare('UPDATE classes SET plan_issues = ?, plan_modified_time = ?')
      .bind('[{"path":"lesson_blueprint.enabled_block_types[7]","message":"Invalid option"}]', modifiedTime)
      .run()
    // Lessons do not wait for a plan that may be refused again.
    await write('lesson:W01_S01', lesson())
    await cron()
    expect(await published('lesson:W01_S01')).not.toBeNull()
    await settle()
    await settle()
    expect((await classes())[0]!.plan_issues).toEqual([])
    expect((await readDoc('manifest')).lesson_blueprint.enabled_block_types).toContain('visual_lab')
  })

  it('tells the owner when the plan is in the trash', async () => {
    google.state.files.get(planId)!.trashed = true
    await settle()
    expect((await classes())[0]!.plan_issues).toHaveLength(1)
    google.state.files.get(planId)!.trashed = false
    await settle()
    expect((await classes())[0]!.plan_issues).toEqual([])
  })
})
