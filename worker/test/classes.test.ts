import { describe, expect, it } from 'vitest'
import { validateDriveFile } from '../../src/schemas'
import { writeMapSchema } from '../src/content/writeMap'
import {
  addFolder,
  addPlan,
  classes,
  connect,
  cookies,
  countD1Calls,
  create,
  cron,
  env,
  folderOf,
  google,
  makeAllDue,
  newClass,
  planText,
  planWith,
  preview,
  provision,
  provisionAll,
  send,
  actAs,
  type Summary,
} from './harness'

const DOC = 'application/vnd.google-apps.document'

const unlock = () => env.DB.prepare(`UPDATE classes SET lock_until = ''`).run()

/** Everything in the class folder by path, following parents like Drive does. */
function driveTree(): Map<string, { id: string; text: string; mimeType: string }> {
  const files = [...google.state.files.values()].filter((file) => file.appProperties?.losClass)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fake is plain JavaScript
  const pathOf = (file: any): string => {
    const parent = file.parents && google.state.files.get(file.parents[0])
    return parent ? `${pathOf(parent)}/${file.name}` : file.name
  }
  const paths = files.map((file) => [pathOf(file), file] as const)
  expect(new Set(paths.map(([path]) => path)).size).toBe(files.length)
  return new Map(paths)
}

const ROOT = 'Practical English B1 - Learning OS'
const FILES = [
  '00_Project_Manifest.json',
  '00_Write_Map.json',
  '01_Weekly_Plans/W01_plan.json',
  '01_Weekly_Plans/W02_plan.json',
  '02_Lessons/W01/W01_S01_lesson.json',
  '02_Lessons/W01/W01_S02_lesson.json',
  '02_Lessons/W02/W02_S01_lesson.json',
  '02_Lessons/W02/W02_S02_lesson.json',
  '03_Visual_Exercises/speaking_roleplay_bank.json',
  '03_Visual_Exercises/vocab_flashcards_bank.json',
  '04_Logs/content_ledger.json',
  '04_Logs/feedback_inbox.json',
  '04_Logs/learner_progress.json',
  '04_Logs/pipeline_config.json',
  '04_Logs/qa_audit_log.json',
  '04_Logs/teaching_guidelines.json',
].map((path) => `${ROOT}/${path}`)
const docs = () =>
  [...driveTree()].filter(([, file]) => file.mimeType === DOC).map(([path]) => path).sort()

describe('previewing a course plan', () => {
  it('sums up the plan without creating anything', async () => {
    await connect()
    expect(await preview(addPlan())).toMatchObject({
      ok: true,
      title: 'Practical English B1',
      weeks: 2,
      lessons: 4,
      exercise_banks: 2,
      files: 16,
    })
    expect(google.state.calls.every((call) => call.startsWith('GET') || !call.includes('/drive/'))).toBe(true)
    expect(await classes()).toEqual([])
  })

  it.each<[string, string, string]>([
    ['a lesson ID', planWith((p) => (p.weeks[1].sessions[1].lesson_id = 'W02_S01')), 'weeks[1].sessions[1].lesson_id'],
    ['the number of weeks', planWith((p) => (p.curriculum_roadmap.total_weeks = 8)), 'curriculum_roadmap.total_weeks'],
    ['a missing field', planWith((p) => delete p.weeks[0].sessions[0].title), 'weeks[0].sessions[0].title'],
    ['an empty file', '', ''],
  ])('points at %s', async (_, text, path) => {
    await connect()
    const fileId = addPlan(text)
    const result = await preview(fileId)
    expect(result.ok).toBe(false)
    expect(result.issues.map((issue) => issue.path)).toEqual([path])
    const forced = await send('POST', '/api/classes', { body: { folderId: folderOf(fileId), fileId } })
    expect(forced.status).toBe(422)
    expect(await classes()).toEqual([])
  })
})

describe('the folder of a class', () => {
  const inspect = async (folderId: string) => {
    const answer = await send('POST', '/api/classes/folder', { body: { folderId } })
    return (await answer.json()) as Record<string, unknown>
  }

  it('is the one the owner chose, and what is in it stays as it was', async () => {
    await connect()
    const planId = addPlan()
    const folderId = folderOf(planId)
    const notes = google.add({ name: 'W01_S01_lesson.json', mimeType: DOC, parents: [folderId] }, 'của tôi')
    expect(await inspect(folderId)).toMatchObject({ folder: { id: folderId, is_shared: false, plan_ids: [planId] } })
    const id = ((await (await create(planId)).json()) as Summary).class_id
    expect(await provisionAll(id)).toMatchObject({ folder_id: folderId, created: 16 })
    expect(google.state.files.get(notes.id)!.text).toBe('của tôi')
    expect(google.state.files.get(planId)!.text).toBe(planText)
  })

  it('leads to the class it already has', async () => {
    await connect()
    const planId = addPlan()
    const id = ((await (await create(planId)).json()) as Summary).class_id
    await provisionAll(id)
    const before = JSON.stringify([...google.state.files])
    expect(await inspect(folderOf(planId))).toEqual({ existing_class_id: id })
    expect(((await (await create(planId)).json()) as Summary).class_id).toBe(id)
    expect(JSON.stringify([...google.state.files])).toBe(before)
    // Nothing on the server knows the files any more, but they are still somebody's work.
    await send('DELETE', `/api/classes/${id}`)
    expect(await inspect(folderOf(planId))).toMatchObject({ error: { code: 'folder_occupied' } })
    expect(await (await create(planId)).json()).toMatchObject({ error: { code: 'folder_occupied' } })
    expect(JSON.stringify([...google.state.files])).toBe(before)
  })

  it('may not belong to another class', async () => {
    await connect()
    const mine = (losSlot: string) => ({ losKind: 'private', losClass: 'c1', losSlot })
    for (const slot of ['folder:', 'folder:lessons']) {
      const answer = await inspect(addFolder({ appProperties: mine(slot) }))
      expect(answer).toMatchObject({ error: { code: 'folder_occupied' } })
    }
    expect(await inspect(addPlan())).toMatchObject({ error: { code: 'not_a_folder' } })
  })

  it('has to contain the plan', async () => {
    await connect()
    const fileId = addPlan()
    const answer = await send('POST', '/api/classes/preview', { body: { folderId: addFolder(), fileId } })
    expect(await answer.json()).toMatchObject({ error: { code: 'plan_outside_folder' } })
  })

  it('leaves no class behind when Google fails to mark it', async () => {
    await connect()
    const planId = addPlan()
    const { modified_time: modifiedTime } = await preview(planId)
    google.state.failOnce = { path: folderOf(planId), method: 'PATCH', status: 503 }
    const body = { folderId: folderOf(planId), fileId: planId, modifiedTime }
    expect((await send('POST', '/api/classes', { body })).status).toBe(502)
    expect(await classes()).toEqual([])
    expect((await send('POST', '/api/classes', { body })).status).toBe(201)
  })
})

describe('creating a class', () => {
  it('creates the 16 files of the sample plan in a private folder', async () => {
    await connect()
    const id = await newClass()
    expect(await provisionAll(id)).toMatchObject({ status: 'active', files: 16, created: 16 })
    expect(docs()).toEqual(FILES)
    expect(google.state.calls.some((call) => call.includes('permissions'))).toBe(false)
  })

  it('fills every file with what its type needs', async () => {
    await connect()
    await provisionAll(await newClass())
    const tree = driveTree()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- read like Gemini would
    const read = (path: string): any => JSON.parse(tree.get(`${ROOT}/${path}`)!.text)
    for (const path of [
      '00_Project_Manifest.json',
      '04_Logs/content_ledger.json',
      '04_Logs/learner_progress.json',
      '04_Logs/pipeline_config.json',
      '04_Logs/qa_audit_log.json',
    ]) {
      expect(validateDriveFile(path, read(path))).toMatchObject({ ok: true })
    }
    expect(read('02_Lessons/W02/W02_S01_lesson.json')).toMatchObject({
      file_type: 'slot_placeholder',
      project_id: 'english-b1',
      slot_key: 'lesson:W02_S01',
    })
    expect(read('04_Logs/learner_progress.json').registered_learners).toMatchObject([
      { email: 'owner@example.com', role: 'owner' },
    ])
    expect(read('00_Project_Manifest.json')).toMatchObject({
      drive_root_folder_id: tree.get(ROOT)!.id,
      folder_ids: { lessons: tree.get(`${ROOT}/02_Lessons`)!.id },
      notification_config: { recipient_emails: ['owner@example.com'] },
    })
  })

  it('gives Gemini a map with the real ID of every file it writes', async () => {
    await connect()
    const planId = addPlan()
    await provisionAll(((await (await create(planId)).json()) as Summary).class_id)
    const tree = driveTree()
    const map = writeMapSchema.parse(JSON.parse(tree.get(`${ROOT}/00_Write_Map.json`)!.text))
    expect(map).toMatchObject({
      course_plan_file_id: planId,
      manifest_file_id: tree.get(`${ROOT}/00_Project_Manifest.json`)!.id,
      progress_file_id: tree.get(`${ROOT}/04_Logs/learner_progress.json`)!.id,
      feedback_file_id: tree.get(`${ROOT}/04_Logs/feedback_inbox.json`)!.id,
      next: { fix: [], weekly_plan: 'plan:1', lesson: 'lesson:W01_S01' },
      next_lesson_brief: { slot_key: 'lesson:W01_S01', weekly_plan_ready: false },
    })
    expect(map.slots).toHaveLength(12)
    for (const slot of map.slots) expect(slot.file_id).toBe(tree.get(`${ROOT}/${slot.path}`)!.id)
    expect(map.slots.map((slot) => slot.slot_key)).not.toContain('log:progress')
  })

  it.each(['/upload/drive/v3/files', '/drive/v3/files'])(
    'does not create a file twice when the answer from %s gets lost',
    async (path) => {
      await connect()
      const id = await newClass()
      if (path.startsWith('/upload')) for (let i = 0; i < 2; i++) await provision(id)
      const before = google.state.files.size
      // The listing before it goes through the same address, so fail the creation itself.
      google.state.failOnce = { path, method: 'POST', status: 503, afterCreating: true }
      expect((await send('POST', `/api/classes/${id}/provision`)).status).toBe(502)
      expect(google.state.files.size).toBeGreaterThan(before)
      expect((await classes())[0]!.last_error).toBe('Google 503 backendError')
      // Drive gets a moment to list what was created.
      expect((await send('POST', `/api/classes/${id}/provision`)).status).toBe(409)

      await unlock()
      expect(await provisionAll(id)).toMatchObject({ status: 'active', last_error: null })
      expect(docs()).toEqual(FILES)
    },
  )

  it('finds all files again when none of their IDs were saved', async () => {
    await connect()
    const id = await newClass()
    for (let i = 0; i < 3; i++) await provision(id)
    const before = new Set(google.state.files.keys())
    await env.DB.prepare('UPDATE slots SET file_id = NULL').run()
    await provisionAll(id)
    for (const fileId of before) expect(google.state.files.has(fileId)).toBe(true)
    expect(docs()).toEqual(FILES)
  })

  it('finishes on schedule after the owner closed the page', async () => {
    await connect()
    const id = await newClass()
    await provision(id)
    const session = cookies
    actAs()
    for (let i = 0; i < 8; i++) await cron()
    actAs(session)
    expect(await classes()).toMatchObject([{ class_id: id, status: 'active', created: 16 }])
    expect(docs()).toEqual(FILES)
  })

  it('calls the database twice in a scheduled run', async () => {
    await connect()
    await newClass()
    await makeAllDue()
    expect(await countD1Calls(() => cron({ makeDue: false }))).toBe(2)
    expect((await classes())[0]!.folder_id).not.toBeNull()
  })

  it('stays within the requests one run may make', async () => {
    await connect()
    const id = await newClass()
    google.state.calls.length = 0
    for (let i = 0; i < 4; i++) {
      await provision(id)
      expect(google.state.calls.length).toBeLessThan(10)
      google.state.calls.length = 0
    }
  })

  it('handles the largest plan', async () => {
    await connect()
    const text = planWith((plan) => {
      const pad = (n: number) => String(n).padStart(2, '0')
      const { sessions } = plan.weeks[0]
      plan.weeks = Array.from({ length: 52 }, (_, w) => ({
        week_number: w + 1,
        title: `Tuần ${w + 1}`,
        sessions: Array.from({ length: 4 }, (_, s) => ({
          ...sessions[0],
          session_number: s + 1,
          lesson_id: `W${pad(w + 1)}_S${pad(s + 1)}`,
        })),
      }))
      plan.curriculum_roadmap.total_weeks = 52
    })
    expect(await provisionAll(await newClass(text))).toMatchObject({ files: 270, created: 270 })
    expect(docs()).toHaveLength(270)
  }, 60_000)

  it('asks to look again when the plan changed after the preview', async () => {
    await connect()
    const fileId = addPlan()
    const { modified_time: modifiedTime } = await preview(fileId)
    google.write(fileId, planText.replace('Practical English B1', 'Khác'))
    const answer = await send('POST', '/api/classes', { body: { folderId: folderOf(fileId), fileId, modifiedTime } })
    expect(await answer.json()).toMatchObject({ error: { code: 'plan_changed' } })
  })

  it('makes one class out of the same plan sent twice, and refuses its ID in another plan', async () => {
    await connect()
    const fileId = addPlan()
    const [a, b] = await Promise.all([create(fileId), create(fileId)])
    expect(((await a!.json()) as Summary).class_id).toBe(((await b!.json()) as Summary).class_id)
    expect(await (await create(addPlan())).json()).toMatchObject({ error: { code: 'class_exists' } })
    expect(await classes()).toHaveLength(1)
  })

  it('limits the number of classes', async () => {
    await connect()
    for (let i = 0; i < 10; i++) await newClass(planWith((p) => (p.project_id = `lop-${i}`)))
    expect(await (await create(addPlan())).json()).toMatchObject({ error: { code: 'too_many_classes' } })
    expect(await classes()).toHaveLength(10)
  })

  it('waits for the owner to reconnect, then goes on', async () => {
    await connect()
    const id = await newClass()
    await provision(id)
    google.state.refreshTokens.clear()
    expect(await (await send('POST', `/api/classes/${id}/provision`)).json()).toMatchObject({
      error: { code: 'reconnect_required' },
    })
    const calls = google.state.calls.length
    await cron()
    expect(google.state.calls.length).toBe(calls)
    await connect()
    expect(await provisionAll(id)).toMatchObject({ status: 'active', created: 16 })
    expect(docs()).toEqual(FILES)
  })
})

describe('owning a class', () => {
  it('hides it from everyone else', async () => {
    await connect()
    const id = await newClass()
    actAs()
    Object.assign(google.state, { email: 'second@example.com', sub: 'sub-second' })
    await connect()
    expect(await classes()).toEqual([])
    for (const [method, path] of [['GET', '/slots'], ['POST', '/provision'], ['DELETE', '']] as const) {
      expect((await send(method, `/api/classes/${id}${path}`)).status).toBe(403)
    }
  })

  it('deletes it online and keeps its files in Drive', async () => {
    await connect()
    const id = await newClass()
    await provisionAll(id)
    const before = google.state.files.size
    expect((await send('DELETE', `/api/classes/${id}`)).status).toBe(204)
    expect(await classes()).toEqual([])
    expect(await env.DB.prepare('SELECT count(*) AS n FROM slots').first('n')).toBe(0)
    expect(google.state.files.size).toBe(before)
  })
})
