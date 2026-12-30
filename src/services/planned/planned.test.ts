import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
// @ts-expect-error -- plain JavaScript, without types here
import { startFakeGoogle } from '../../../worker/dev/fakeGoogle.mjs'
import { writeMapSchema } from '../../../worker/src/content/writeMap'
import type { ExerciseAttempt, LearnerProgress, ProjectManifest } from '../../schemas'
import { clearCachedContent, db, getCachedFiles, removeClassroom } from '../cache/db'
import { addClassroom, syncClassroom } from '../drive/classroomSync'
import { updateNotificationConfig } from '../drive/manifestSync'
import { recordAttempt } from '../drive/progressSync'
import { listFeedback, listGuidelines, sendFeedback, switchGuideline } from './feedback'
import { createPlannedClass, findPlannedClasses, inspectFolder, previewPlan } from './open'
import { nextTask } from './prompts'
import { creationOf, fileOf } from './state'

const DOC = 'application/vnd.google-apps.document'
const FOLDER = 'application/vnd.google-apps.folder'
const sampleText = (name: string) =>
  readFileSync(new URL(`../../../docs/gemini/thu-nghiem/${name}`, import.meta.url), 'utf8')
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests change files freely
type Change = (file: any) => void
const sample = (name: string, change: Change = () => {}) => {
  const file = JSON.parse(sampleText(name))
  file.project_id = 'english-b1'
  change(file)
  return JSON.stringify(file, null, 2)
}
const lesson = (change: Change = () => {}) =>
  sample('ket-qua-lan-1-da-sua.json', (file) => {
    file.status = 'published'
    file.qa_metadata.qa_score = 95
    change(file)
  })
const week = () => sample('W01_plan.json', (file) => void (file.sessions.length = 2))
const attempt = (id: string): ExerciseAttempt => ({
  attempt_id: id,
  exercise_id: 'ex1',
  source_type: 'inline_lesson',
  source_id: 'W01_S01',
  block_type: 'mcq',
  concept_tags: ['polite_requests'],
  is_correct: true,
  score_pct: 100,
  time_spent_seconds: 5,
  attempted_at: '2026-12-26T09:00:00Z',
})

interface FakeFile {
  id: string
  name: string
  text: string
  trashed: boolean
  parents?: string[]
  appProperties?: Record<string, string>
}
let google: {
  origin: string
  state: { files: Map<string, FakeFile>; refreshTokens: Set<string>; calls: string[]; failOnce: object | null }
  add: (metadata: object, text: string) => FakeFile
  write: (id: string, text: string) => void
  close: () => Promise<void>
}
const realFetch = globalThis.fetch
const signInAs = (token: string) => {
  google.state.refreshTokens.add(token)
  const account = { email: `${token}@example.com`, name: token }
  const value = { value: `access-${token}`, expiresAt: Date.now() + 3e6, access: 'file', account }
  localStorage.setItem('learning-os.google-token', JSON.stringify(value))
  localStorage.setItem('learning-os.google-account', account.email)
}

beforeAll(async () => {
  google = await startFakeGoogle({ clientId: 'x' })
})
afterAll(() => google.close())
beforeEach(async () => {
  const items = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  })
  vi.stubGlobal('window', { location: { origin: 'https://app.example' } })
  vi.stubGlobal('fetch', (input: URL, init?: RequestInit) =>
    realFetch(String(input).replace('https://www.googleapis.com', google.origin), init),
  )
  vi.stubEnv('VITE_GOOGLE_API_KEY', '')
  google.state.files.clear()
  google.state.calls.length = 0
  google.state.failOnce = null
  await Promise.all(db.tables.map((table) => table.clear()))
  signInAs('owner')
})

const addFolder = (extra: object = {}) =>
  google.add({ name: 'Practical English B1', mimeType: FOLDER, ...extra }, '').id
/** A course plan in a folder of its own, as Gemini or a person leaves it. */
const addPlan = (change?: Change, folderId = addFolder()) =>
  google.add(
    { name: 'course_plan.json', mimeType: DOC, parents: [folderId] },
    sample('course_plan.json', change),
  ).id
const folderOf = (planId: string) => google.state.files.get(planId)!.parents![0]!
const free = async (folderId: string) => {
  const state = await inspectFolder(folderId)
  if ('existingId' in state) throw new Error('There is a class already')
  return state.folder
}
const preview = async (planId: string) => previewPlan(await free(folderOf(planId)), planId)
async function newClass(planId = addPlan()) {
  const id = await createPlannedClass(await preview(planId))
  await syncClassroom(id)
  return id
}
const get = async (id: string) => (await db.classrooms.get(id))!
const fileId = async (id: string, key: string) => fileOf((await get(id)).planned!, key)!.file_id!
const write = async (id: string, key: string, text: string) => google.write(await fileId(id, key), text)
const doc = async <T>(id: string, key: string): Promise<T> =>
  JSON.parse(google.state.files.get(await fileId(id, key))!.text)
const map = async (id: string) => writeMapSchema.parse(await doc(id, 'write_map'))
const registry = async (id: string) => (await getCachedFiles(id, 'registry_index'))[0]!
const linkTo = (id: string) => `https://drive.google.com/drive/folders/${id}`
const writesOf = () => google.state.calls.filter((call: string) => !call.startsWith('GET'))

it('creates every file of the course plan and nothing on a second sync', async () => {
  const id = await newClass()
  const made = [...google.state.files.values()].filter((file) => file.appProperties)
  expect(made.every((file) => file.appProperties!.losKind === 'private')).toBe(true)
  const names = made.map((file) => file.name)
  expect(names).toEqual(expect.arrayContaining(['00_Write_Map.json', '00_Project_Manifest.json', 'W01_S01_lesson.json']))
  expect(names).not.toContain('00_Registry_Index.json')

  const classroom = await get(id)
  expect(classroom).toMatchObject({ mode: 'google', readOnly: false, problems: [], title: 'Practical English B1' })
  expect(creationOf(classroom.planned!)).toBeUndefined()
  expect(nextTask(classroom.planned!)).toBe('week')
  expect(await map(id)).toMatchObject({ revision: 1, next: { weekly_plan: 'plan:1', lesson: 'lesson:W01_S01', fix: [] } })
  expect(await registry(id)).toMatchObject({ weeks: [], exercise_banks: [] })

  await syncClassroom(id)
  google.state.calls.length = 0
  await syncClassroom(id)
  expect(writesOf()).toEqual([])
  expect(google.state.files.size).toBe(made.length + 1)
})

it('goes on after an interruption without creating a file twice', async () => {
  const id = await createPlannedClass(await preview(addPlan()))
  google.state.failOnce = { path: '/upload/', method: 'POST', status: 500, afterCreating: true }
  await expect(syncClassroom(id)).rejects.toThrow()
  expect(creationOf((await get(id)).planned!)).toBeDefined()
  await syncClassroom(id)
  expect(creationOf((await get(id)).planned!)).toBeUndefined()
  const slots = [...google.state.files.values()].flatMap((file) => file.appProperties?.losSlot ?? [])
  expect(new Set(slots).size).toBe(slots.length)
})

it('shows what Gemini wrote and tells Gemini what is next', async () => {
  const id = await newClass()
  await write(id, 'plan:1', week())
  await write(id, 'lesson:W01_S01', lesson())
  await write(id, 'bank:vocab_flashcards', sample('vocab_flashcards_bank.json', (bank) => {
    bank.items[0].qa_score = 95
    bank.items[1].qa_score = 10
  }))
  await syncClassroom(id)

  const lessonFile = await fileId(id, 'lesson:W01_S01')
  const { weeks, exercise_banks, current_week } = await registry(id)
  expect(current_week).toBe(1)
  expect(weeks[0]!.lessons.map((l) => l.file_id)).toEqual([lessonFile, null])
  expect(exercise_banks[0]!.item_count).toBe((await getCachedFiles(id, 'exercise_bank'))[0]!.items.length)
  expect((await getCachedFiles(id, 'exercise_bank'))[0]!.items.every((i) => i.qa_score! >= 90)).toBe(true)
  expect((await getCachedFiles(id, 'weekly_plan'))[0]!.sessions.map((s) => s.lesson_file_id)).toEqual([lessonFile, null])
  expect(await getCachedFiles(id, 'lesson')).toHaveLength(1)
  expect(await map(id)).toMatchObject({
    revision: 2,
    next: { lesson: 'lesson:W01_S02' },
    next_lesson_brief: { weekly_plan_ready: true },
  })
  expect(nextTask((await get(id)).planned!)).toBe('lesson')
})

it('keeps the good version of a lesson that breaks, and has it fixed', async () => {
  const id = await newClass()
  await write(id, 'plan:1', week())
  await write(id, 'lesson:W01_S01', lesson())
  await syncClassroom(id)
  await write(id, 'lesson:W01_S01', lesson((file) => delete file.sections))
  await syncClassroom(id)

  expect(await getCachedFiles(id, 'lesson')).toHaveLength(1)
  expect((await registry(id)).weeks[0]!.lessons[0]!.file_id).toBeTruthy()
  expect((await get(id)).problems.map((p) => p.filename)).toEqual(['W01_S01_lesson.json'])
  const { next, slots } = await map(id)
  expect(next.fix).toEqual(['lesson:W01_S01'])
  expect(slots.find((s) => s.slot_key === 'lesson:W01_S01')).toMatchObject({ status: 'invalid', has_published_version: true })
  expect(nextTask((await get(id)).planned!)).toBe('fix')

  await write(id, 'lesson:W01_S01', lesson())
  await syncClassroom(id)
  expect((await get(id)).problems).toEqual([])
})

it('does not show drafts', async () => {
  const id = await newClass()
  await write(id, 'plan:1', week())
  await write(id, 'lesson:W01_S01', lesson((file) => (file.status = 'draft')))
  await syncClassroom(id)
  expect(await getCachedFiles(id, 'lesson')).toEqual([])
  expect(nextTask((await get(id)).planned!)).toBe('check')
})

it('sends progress to Drive and downloads content again after clearing this device', async () => {
  const id = await newClass()
  await write(id, 'plan:1', week())
  await write(id, 'lesson:W01_S01', lesson())
  await recordAttempt(id, attempt('a1'))
  await syncClassroom(id)
  const { registered_learners, exercise_attempts } = await doc<LearnerProgress>(id, 'log:progress')
  expect(exercise_attempts).toMatchObject([{ attempt_id: 'a1', learner_email: 'owner@example.com' }])
  expect(registered_learners).toMatchObject([{ email: 'owner@example.com', role: 'owner' }])

  await clearCachedContent(id)
  await syncClassroom(id)
  expect(await getCachedFiles(id, 'lesson')).toHaveLength(1)
  expect(await getCachedFiles(id, 'project_manifest')).toHaveLength(1)
  expect((await registry(id)).weeks).toHaveLength(1)
})

it('opens on another device by the folder, without choosing files', async () => {
  const id = await newClass()
  await write(id, 'plan:1', week())
  await write(id, 'lesson:W01_S01', lesson())
  await recordAttempt(id, attempt('a1'))
  await syncClassroom(id)
  await syncClassroom(id)
  expect(await findPlannedClasses()).toEqual([])
  await removeClassroom(id)
  expect(await findPlannedClasses()).toEqual([{ folderId: id, title: 'Practical English B1' }])

  google.state.calls.length = 0
  await addClassroom(linkTo(id))
  expect(await getCachedFiles(id, 'lesson')).toHaveLength(1)
  expect((await getCachedFiles(id, 'learner_progress'))[0]!.exercise_attempts).toHaveLength(1)
  // Both devices see the same class, so there is nothing to write.
  expect(writesOf()).toEqual([])
})

it('makes the chosen folder the class and leaves the files in it alone', async () => {
  const planId = addPlan()
  const folderId = folderOf(planId)
  const notes = google.add({ name: 'W01_S01_lesson.json', mimeType: DOC, parents: [folderId] }, 'của tôi')
  const planText = google.state.files.get(planId)!.text
  expect(await free(folderId)).toMatchObject({ name: 'Practical English B1', planIds: [planId], isShared: false })
  const id = await newClass(planId)
  expect(id).toBe(folderId)
  const map = [...google.state.files.values()].find((file) => file.name === '00_Write_Map.json')!
  expect(map.parents).toEqual([folderId])
  expect(google.state.files.get(notes.id)!.text).toBe('của tôi')
  expect(google.state.files.get(planId)!.text).toBe(planText)
})

it('opens the class a folder already has, and writes nothing', async () => {
  const planId = addPlan()
  const chosen = await preview(planId)
  const id = await newClass(planId)
  await write(id, 'plan:1', week())
  await removeClassroom(id)
  const before = JSON.stringify([...google.state.files])
  expect(await inspectFolder(id)).toEqual({ existingId: id })
  // Chosen before the class was made, such as on another device.
  expect(await createPlannedClass(chosen)).toBe(id)
  expect(JSON.stringify([...google.state.files])).toBe(before)
  await syncClassroom(id)
  expect(await getCachedFiles(id, 'weekly_plan')).toHaveLength(1)
})

it('accepts only a course plan from the folder', async () => {
  const folder = await free(addFolder())
  await expect(previewPlan(folder, addPlan())).rejects.toMatchObject({ reason: 'plan_outside_folder' })
})

it('refuses folders that belong to another class', async () => {
  const online = addFolder({ appProperties: { losClass: 'c1', losSlot: 'folder:' } })
  await expect(inspectFolder(online)).rejects.toMatchObject({ reason: 'online_class_folder' })
  const inner = addFolder({ appProperties: { losKind: 'private', losClass: 'c1', losSlot: 'folder:lessons' } })
  await expect(inspectFolder(inner)).rejects.toMatchObject({ reason: 'inside_class_folder' })
  const old = addFolder()
  google.add({ name: '00_Project_Manifest.json', mimeType: DOC, parents: [old] }, '{}')
  await expect(inspectFolder(old)).rejects.toMatchObject({ reason: 'folder_occupied' })
  await expect(inspectFolder(addPlan())).rejects.toMatchObject({ reason: 'not_a_folder' })
  // The folder of another class next to the plan does not matter.
  const parent = addFolder()
  google.state.files.get(online)!.parents = [parent]
  expect(await free(parent)).toBeTruthy()
})

it('finds a class made from the same plan in another folder', async () => {
  const planId = addPlan()
  const id = await newClass(planId)
  const other = addFolder()
  google.state.files.get(planId)!.parents = [other]
  expect((await preview(planId)).existing).toEqual({ folderId: id, title: 'Practical English B1' })
})

it('says that a class of the old kind is not supported, and keeps it', async () => {
  const planId = addPlan()
  const old = folderOf(planId)
  await db.classrooms.put({ id: old, mode: 'google', title: 'Cũ', problems: [] } as never)
  await expect(syncClassroom(old)).rejects.toMatchObject({ reason: 'old_class' })
  expect((await get(old)).title).toBe('Cũ')
  // Its folder can become a class of the new kind.
  expect((await get(await newClass(planId))).planned).toBeTruthy()
})

it('says what is wrong with a course plan', async () => {
  const planId = addPlan((plan) => (plan.weeks[0].sessions[0].lesson_id = 'L1'))
  await expect(preview(planId)).rejects.toMatchObject({
    problem: { issues: [{ path: 'weeks[0].sessions[0].lesson_id' }] },
  })
})

it('adds files when the course plan grows and keeps notification settings', async () => {
  const planId = addPlan()
  const id = await newClass(planId)
  await updateNotificationConfig(id, (config) => ({ ...config, recipient_emails: ['a@example.com'] }))
  const extended = (change: Change) => google.write(planId, sample('course_plan.json', change))
  extended((plan) => {
    plan.title = 'Tên mới'
    plan.plan_revision = 2
    const session = { ...plan.weeks[1].sessions[0], lesson_id: 'W02_S03', session_number: 3 }
    plan.weeks[1].sessions.length = 2
    plan.weeks[1].sessions.push(session)
  })
  await syncClassroom(id)
  expect((await get(id)).title).toBe('Tên mới')
  expect(await fileId(id, 'lesson:W02_S03')).toBeTruthy()
  expect((await map(id)).slots.some((s) => s.slot_key === 'lesson:W02_S03')).toBe(true)
  const manifest = await doc<ProjectManifest>(id, 'manifest')
  expect(manifest.title).toBe('Tên mới')
  expect(manifest.notification_config.recipient_emails).toEqual(['a@example.com'])

  extended((plan) => (plan.project_id = 'other'))
  await syncClassroom(id)
  expect((await get(id)).problems[0]).toMatchObject({ filename: 'course_plan.json', issues: [{ path: 'project_id' }] })
  expect((await get(id)).title).toBe('Tên mới')
})

it('takes over a course plan that only an older version of the app refused', async () => {
  const planId = addPlan()
  const id = await newClass(planId)
  const refused = sample('course_plan.json', (plan) => plan.lesson_blueprint.enabled_block_types.push('new_block'))
  google.write(planId, refused)
  await syncClassroom(id)
  expect((await get(id)).problems[0]).toMatchObject({ filename: 'course_plan.json' })
  // The file keeps its time, as if this version of the app were the first to know the block.
  google.state.files.get(planId)!.text = refused.replace('new_block', 'visual_lab')
  await syncClassroom(id)
  expect((await get(id)).problems).toEqual([])
  const manifest = await doc<ProjectManifest>(id, 'manifest')
  expect(manifest.lesson_blueprint.enabled_block_types).toContain('visual_lab')
})

it('keeps a published lesson the plan dropped, on other devices too', async () => {
  const planId = addPlan()
  const id = await newClass(planId)
  await write(id, 'plan:2', sample('W01_plan.json', (file) => {
    file.week_number = 2
    file.sessions.length = 1
    file.sessions[0].lesson_id = 'W02_S01'
  }))
  await write(id, 'lesson:W02_S02', lesson((file) => {
    file.lesson_id = 'W02_S02'
    file.week_number = 2
    file.session_number = 2
  }))
  await syncClassroom(id)
  google.write(planId, sample('course_plan.json', (plan) => (plan.weeks[1].sessions.length = 1)))
  const lessons = async () => (await registry(id)).weeks[0]!.lessons.filter((l) => l.file_id).map((l) => l.lesson_id)
  await syncClassroom(id)
  expect(await lessons()).toEqual(['W02_S02'])
  await removeClassroom(id)
  await addClassroom(linkTo(id))
  expect(await lessons()).toEqual(['W02_S02'])
  expect((await map(id)).slots.find((s) => s.slot_key === 'lesson:W02_S02')?.status).toBe('retired')
})

it('hands feedback to Gemini and follows the decisions', async () => {
  const id = await newClass()
  const draft = { feedback_id: 'feedback-1', categories: ['too_hard' as const], comment: 'Chậm lại' }
  await sendFeedback(id, draft)
  await sendFeedback(id, draft)
  expect((await map(id)).pending_feedback).toBe(1)
  expect(await doc(id, 'log:feedback')).toMatchObject({ items: [{ from: 'owner', scope: 'class' }] })
  expect(await listFeedback(id)).toMatchObject([{ state: 'approved' }])

  const now = '2026-12-30T00:00:00Z'
  await write(id, 'log:guidelines', JSON.stringify({
    schema_version: '1.0.0', file_type: 'teaching_guidelines', project_id: 'english-b1', revision: 2, updated_at: now,
    guidelines: [{ guideline_id: 'g1', rule: 'Giảng chậm', applies_to: 'all', rationale: 'Khó', source_feedback_ids: ['feedback-1'], priority: 'owner', status: 'active', created_at: now, updated_at: now }],
    decisions: [{ feedback_id: 'feedback-1', decision: 'adopted', reason: 'Hợp lý', guideline_id: 'g1', decided_at: now }],
  }))
  await syncClassroom(id)
  expect((await get(id)).problems).toEqual([])
  expect(await listFeedback(id)).toMatchObject([{ state: 'applied', reason: 'Hợp lý' }])
  expect(await map(id)).toMatchObject({ pending_feedback: 0, next_lesson_brief: { guidelines: [{ guideline_id: 'g1' }] } })

  await switchGuideline(id, 'g1', false)
  expect(await listGuidelines(id)).toMatchObject([{ guideline_id: 'g1', enabled: false }])
  expect((await map(id)).next_lesson_brief!.guidelines).toEqual([])
})

it('reports a deleted file and reads it again once it is back', async () => {
  const id = await newClass()
  const file = google.state.files.get(await fileId(id, 'lesson:W01_S01'))!
  file.trashed = true
  await syncClassroom(id)
  expect((await get(id)).problems.map((p) => p.filename)).toEqual(['W01_S01_lesson.json'])
  expect((await map(id)).slots.find((s) => s.slot_key === 'lesson:W01_S01')?.status).toBe('missing')
  file.trashed = false
  await syncClassroom(id)
  expect((await get(id)).problems).toEqual([])
  expect(await fileId(id, 'lesson:W01_S01')).toBe(file.id)
})

it('replaces a write map somebody damaged', async () => {
  const id = await newClass()
  await write(id, 'write_map', 'hỏng')
  await syncClassroom(id)
  expect((await map(id)).next.lesson).toBe('lesson:W01_S01')
})

it('says so when another account is connected', async () => {
  const id = await newClass()
  const files = [...google.state.files]
  google.state.files.clear()
  await expect(syncClassroom(id)).rejects.toMatchObject({ reason: 'class_not_found' })
  expect(creationOf((await get(id)).planned!)).toBeUndefined()
  for (const [key, file] of files) google.state.files.set(key, file)
  await syncClassroom(id)
  expect((await get(id)).problems).toEqual([])
})
