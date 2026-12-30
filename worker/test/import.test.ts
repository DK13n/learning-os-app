import { readFileSync } from 'node:fs'
import { beforeEach, expect, it } from 'vitest'
import { moveClass } from '../public/oldClass.js'
import { actAs, connect, cookies, countD1Calls, create, env, google, provisionAll, send, signInAs, type Summary } from './harness'
import { published, settle, slot, slots, useClass } from './openClass'

/** Moves the demo class, as it was before the online store, into a new one. */

const DOC = 'application/vnd.google-apps.document'
const PROJECT = 'demo-english-b1'
const OWNER = 'owner@example.com'
const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../fixtures/demo_english/${name}`, import.meta.url), 'utf8'))

const attempt = (id: string, learner_email?: string, change = {}) => ({
  attempt_id: id,
  exercise_id: 'ex1',
  source_type: 'inline_lesson',
  source_id: 'W01_S01',
  block_type: 'mcq',
  concept_tags: ['polite_requests'],
  is_correct: true,
  score_pct: 100,
  time_spent_seconds: 5,
  attempted_at: '2026-12-20T00:00:00Z',
  ...(learner_email && { learner_email }),
  ...change,
})
const log = (lesson_id: string, learner_email?: string, status = 'completed') => ({
  lesson_id,
  week_number: 1,
  status,
  started_at: '2026-12-20T00:00:00Z',
  completed_at: status === 'completed' ? '2026-12-20T00:10:00Z' : null,
  time_spent_seconds: 600,
  ...(learner_email && { learner_email }),
})

const oldProgress = () => ({
  ...fixture('learner_progress.json'),
  registered_learners: [
    { email: OWNER, notify: true, role: 'owner' },
    { email: 'Lan@Example.com ', notify: false, role: 'learner' },
    { email: 'minh@example.com', notify: true, role: 'learner' },
  ],
  lesson_logs: [
    log('W01_S01', OWNER),
    log('W01_S01', 'lan@example.com'),
    log('W01_S02', 'lan@example.com'),
    log('W02_S01', 'lan@example.com', 'in_progress'),
    log('connection-test', OWNER),
  ],
  exercise_attempts: [
    ...Array.from({ length: 130 }, (_, i) => attempt(`lan-${i}`, 'LAN@example.com')),
    ...Array.from({ length: 3 }, (_, i) => attempt(`own-${i}`, OWNER)),
    attempt('minh-1', 'minh@example.com'),
    attempt('test-1', OWNER),
    attempt('x', OWNER, { exercise_id: 'connection-test' }),
  ],
})

let id: string
let owner: Map<string, string>
/** File IDs of the old class, by name. */
let old: Record<string, string>
let asked: string[]
let answer: boolean

const api = async (method: string, path: string, body?: object) => {
  const response = await send(method, path, { body })
  if (response.status === 204) return null
  if (!response.headers.get('Content-Type')?.includes('json')) return response.text()
  const data = await response.json()
  if (!response.ok) throw Object.assign(new Error(data.error.message), { code: data.error.code })
  return data
}
const move = (picked?: string) =>
  moveClass({
    item: { class_id: id, project_id: PROJECT },
    api,
    pickNamed: async () => picked ?? old['00_Registry_Index.json'],
    pickThese: async (ids) => ids,
    say: () => {},
    ask: (text) => (asked.push(text), answer),
  })
const addOld = (name: string, data: object) => {
  old[name] = google.add({ name, mimeType: DOC }, JSON.stringify(data, null, 2)).id
  return old[name]
}
const invite = async () => {
  actAs(owner)
  const { url } = await api('POST', `/api/classes/${id}/invites`)
  return new URL(url).searchParams.get('join')!
}
const join = async (name: string) => {
  const code = await invite()
  const theirs = await signInAs(name, code)
  await api('POST', `/api/invites/${code}/join`)
  return theirs
}

beforeEach(async () => {
  asked = []
  answer = true
  old = {}
  await connect()
  owner = cookies
  const registry = fixture('00_Registry_Index.json')
  const [week] = registry.weeks
  week.plan_file_id = addOld('W01_plan.json', fixture('W01_plan.json'))
  week.lessons[0].file_id = addOld('W01_S01_lesson.json', fixture('W01_S01_lesson.json'))
  for (const bank of registry.exercise_banks) {
    const name = `${bank.group_slug}_bank.json`
    bank.file_id = addOld(name, fixture(name))
  }
  registry.logs.content_ledger_file_id = addOld('content_ledger.json', fixture('content_ledger.json'))
  registry.logs.qa_audit_log_file_id = addOld('qa_audit_log.json', fixture('qa_audit_log.json'))
  registry.logs.learner_progress_file_id = addOld('learner_progress.json', oldProgress())
  const manifest = fixture('00_Project_Manifest.json')
  Object.assign(manifest.notification_config, {
    recipient_emails: [OWNER, 'Minh@example.com'],
    excluded_emails: ['lan@example.com'],
  })
  registry.manifest_file_id = addOld('00_Project_Manifest.json', manifest)
  addOld('00_Registry_Index.json', registry)

  const plan = readFileSync(new URL('../../docs/gemini/thu-nghiem/course_plan.json', import.meta.url), 'utf8')
  const planId = google.add({ name: 'course_plan.json', mimeType: DOC }, plan.replace('"english-b1"', `"${PROJECT}"`)).id
  id = ((await (await create(planId)).json()) as Summary).class_id
  await provisionAll(id)
  useClass(id)
  // The first version of the logs has been read, as some minutes after creating.
  const past = new Date(Date.now() - 600_000)
  for (const { slot_key, file_id } of await slots()) {
    if (slot_key.startsWith('log:')) google.write(file_id, google.state.files.get(file_id)!.text, past)
  }
  await settle()
})

const readyToRead = async () => {
  const past = new Date(Date.now() - 300_000)
  for (const { file_id } of await slots()) {
    const file = google.state.files.get(file_id)!
    if (Date.parse(file.modifiedTime) > past.getTime()) google.write(file_id, file.text, past)
  }
}

it('publishes the old lessons in the new class and leaves the old files as they were', async () => {
  const before = Object.values(old).map((file) => ({ ...google.state.files.get(file)! }))
  const report = await move()
  expect(report!.files.map(({ result }) => result)).toEqual(Array(6).fill('copied'))
  expect(report!.isComplete).toBe(true)
  await readyToRead()
  await settle()
  for (const key of ['plan:1', 'lesson:W01_S01', 'bank:vocab_flashcards', 'bank:speaking_roleplay']) {
    expect(await slot(key)).toMatchObject({ status: 'published', errors: [] })
  }
  expect((await published('log:ledger')).lessons_index).toHaveLength(1)
  expect(Object.values(old).map((file) => google.state.files.get(file))).toEqual(before)

  // Again: nothing that was written since is lost.
  const again = await move()
  expect(new Set(again!.files.map(({ result }) => result))).toEqual(new Set(['kept']))
}, 20_000)

it('copies the logs of a class that was only just made, once', async () => {
  // Not read yet, as in the first minutes.
  await env.DB.prepare(`UPDATE slots SET drive_modified_time = '' WHERE slot_key LIKE 'log:%'`).run()
  await env.DB.prepare(`DELETE FROM contents`).run()
  expect((await move())!.isComplete).toBe(true)
  const again = await move()
  expect(new Set(again!.files.map(({ result }) => result))).toEqual(new Set(['waiting']))
  expect(again!.isComplete).toBe(false)
})

it('does not write over a file that changed and was not read yet', async () => {
  const target = (await slot('lesson:W01_S01')).file_id
  google.write(target, '{"by":"Gemini"}', new Date())
  const report = await move()
  expect(report!.files.find(({ name }) => name === 'Bài W01_S01')!.result).toBe('waiting')
  expect(google.state.files.get(target)!.text).toBe('{"by":"Gemini"}')
})

it('gives everyone as many answers and finished lessons as they had', async () => {
  const report = await move()
  const people = Object.fromEntries(report!.people.map(({ email, ...rest }) => [email, rest]))
  expect(people).toMatchObject({
    [OWNER]: { before: { attempts: 3, lessons: 1 }, after: { attempts: 3, lessons: 1 }, joined: true, isMatch: true },
    'lan@example.com': { before: { attempts: 130, lessons: 2 }, after: { attempts: 130, lessons: 2 }, joined: false, isMatch: true },
    'minh@example.com': { before: { attempts: 1, lessons: 0 }, joined: false, isMatch: true },
  })

  // Someone else gets nothing of it.
  const other = await join('other')
  actAs(other)
  expect((await api('GET', `/api/classes/${id}/progress`)).summary.total_exercises_attempted).toBe(0)

  const lan = await join('lan')
  actAs(lan)
  const mine = await api('GET', `/api/classes/${id}/progress`)
  expect(mine.exercise_attempts).toHaveLength(130)
  expect(mine.summary).toMatchObject({ total_exercises_attempted: 130, total_sessions_completed: 2 })
  expect(mine.lesson_logs).toHaveLength(3)
  expect(mine.registered_learners).toMatchObject([{ email: 'lan@example.com', notify: false }])

  // Importing again neither doubles anything nor undoes what they chose since.
  await api('PATCH', `/api/classes/${id}/members/me`, { notify: true })
  actAs(owner)
  const again = await move()
  expect(again!.people.every(({ isMatch }) => isMatch)).toBe(true)
  actAs(lan)
  const after = await api('GET', `/api/classes/${id}/progress`)
  expect(after.summary).toEqual(mine.summary)
  expect(after.registered_learners[0].notify).toBe(true)
  actAs(owner)
  expect((await api('GET', `/api/classes/${id}/import/progress`)).map((p: { email: string }) => p.email)).toEqual(['minh@example.com'])
})

it('takes later results of the old class while someone has not joined yet', async () => {
  await move()
  const progress = oldProgress()
  progress.lesson_logs[3] = log('W02_S01', 'lan@example.com')
  progress.exercise_attempts.push(attempt('lan-new', 'lan@example.com'))
  google.write(old['learner_progress.json']!, JSON.stringify(progress))
  const lan = (await move())!.people.find(({ email }) => email === 'lan@example.com')
  expect(lan).toMatchObject({ after: { attempts: 131, lessons: 3 }, isMatch: true })
})

it('asks whose the results without an address are', async () => {
  const progress = { ...oldProgress(), registered_learners: [] as object[], lesson_logs: [log('W01_S01')], exercise_attempts: [attempt('a'), attempt('test-2')] }
  google.write(old['learner_progress.json']!, JSON.stringify(progress))
  answer = false
  expect((await move())!.people).toEqual([])
  expect(asked[0]).toContain('2 kết quả')
  answer = true
  expect((await move())!.people).toMatchObject([{ email: OWNER, after: { attempts: 1, lessons: 1 }, isMatch: true }])
})

it('keeps the notification lists of the old class once the owner agrees', async () => {
  answer = false
  await move()
  const read = async () => (await api('GET', `/api/classes/${id}/settings`)).notification_config
  expect((await read()).recipient_emails).toEqual([OWNER])
  answer = true
  await move()
  expect(await read()).toMatchObject({
    recipient_emails: [OWNER, 'minh@example.com'],
    excluded_emails: ['lan@example.com'],
  })
  asked = []
  await move()
  expect(asked).toEqual([])
})

it('says what was not chosen, and refuses files of another class', async () => {
  google.state.files.delete(old['W01_S01_lesson.json']!)
  google.state.files.delete(old['learner_progress.json']!)
  const report = await move()
  expect(report!.isComplete).toBe(false)
  expect(report!.files.find(({ name }) => name === 'Bài W01_S01')!.result).toBe('not_found')
  expect(report!.notes[0]).toContain('learner_progress.json')

  const other = addOld('other.json', { ...fixture('00_Registry_Index.json'), project_id: 'other' })
  await expect(move(other)).rejects.toThrow('other')
  await expect(move(old['W01_plan.json'])).rejects.toThrow('không phải')
})

it('is only for the owner, and forgets people when asked or when they leave', async () => {
  await move()
  const lan = await join('lan')
  for (const [method, path] of [['POST', 'read'], ['POST', 'file'], ['POST', 'progress'], ['GET', 'progress'], ['DELETE', 'progress']] as const) {
    actAs(lan)
    expect((await send(method, `/api/classes/${id}/import/${path}`, method === 'POST' ? { body: {} } : {})).status).toBe(403)
  }
  await api('DELETE', `/api/classes/${id}/members/me`)
  const again = await join('lan')
  actAs(again)
  expect((await api('GET', `/api/classes/${id}/progress`)).summary.total_exercises_attempted).toBe(0)
  actAs(owner)
  await api('DELETE', `/api/classes/${id}/import/progress`)
  expect(await api('GET', `/api/classes/${id}/import/progress`)).toEqual([])
  expect((await api('GET', `/api/classes/${id}/progress`)).summary.total_exercises_attempted).toBe(3)
})

it('refuses what it cannot store, without losing the rest', async () => {
  const entries = [
    { email: 'no address', kind: 'attempt', attempt: attempt('a') },
    { email: 'lan@example.com', kind: 'attempt', attempt: attempt('test-a') },
    { email: 'lan@example.com', kind: 'attempt', attempt: { attempt_id: 'b' } },
    { email: 'lan@example.com', kind: 'attempt', attempt: attempt('c') },
  ]
  const path = `/api/classes/${id}/import/progress`
  expect(await api('POST', path, { entries })).toEqual({
    accepted: 1,
    rejected: [{ index: 0, reason: 'invalid' }, { index: 1, reason: 'test' }, { index: 2, reason: 'invalid' }],
  })
  expect((await send('POST', path, { body: { entries: Array(101).fill(entries[3]) } })).status).toBe(400)
  expect((await send('POST', `/api/classes/${id}/import/file`, { body: { slot_key: 'manifest', file_id: old['W01_plan.json'] } })).status).toBe(400)
  expect(await countD1Calls(() => send('POST', path, { body: { entries } }))).toBeLessThanOrEqual(3)
  expect(await env.DB.prepare('SELECT count(*) AS n FROM imported_progress').first('n')).toBe(1)
})
