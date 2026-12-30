import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { learnerProgressSchema, type ExerciseAttempt } from '../../src/schemas'
import { db, getCachedFiles } from '../../src/services/cache/db'
import { getCloudAccount, refreshAccount, signOutCloud } from '../../src/services/cloud/account'
import { joinClass, leaveClass, listFeedback, sendFeedback } from '../../src/services/cloud/classes'
import { fetchLogs, prefetchWeek, syncClassroom } from '../../src/services/drive/classroomSync'
import {
  flushAllProgress,
  getProgress,
  recordAttempt,
  recordLessonLog,
} from '../../src/services/drive/progressSync'
import { actAs, cookies, env, send, signInAs } from './harness'
import { bank, id as classId, lesson, openClass, settle, week, write } from './openClass'

/** The app's own code against the Worker's: only the network between them is simulated. */

const net = { isOffline: false, losesAnswerTo: '', posts: 0 }
let owner: Map<string, string>
let an: Map<string, string>
let invite: string
let classroomId: string

const attempt = (n: number): ExerciseAttempt => ({
  attempt_id: `attempt-${n}`,
  exercise_id: 'EX_1',
  source_type: 'inline_lesson',
  source_id: 'W01_S01',
  block_type: 'mcq',
  concept_tags: ['present_simple'],
  is_correct: true,
  score_pct: 100,
  time_spent_seconds: 5,
  attempted_at: '2026-12-01T02:00:00.000Z',
})
const answer = async (from: number, to: number) => {
  for (let n = from; n <= to; n++) await recordAttempt(classroomId, attempt(n))
}
const waiting = () => db.pendingProgressOps.count()
const classroom = async () => (await db.classrooms.get(classroomId))!
const shown = async () => getProgress(classroomId)
const stored = async () =>
  learnerProgressSchema.parse(await (await send('GET', `/api/classes/${classId}/progress`)).json())

beforeEach(async () => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => void saved.set(key, value),
    removeItem: (key: string) => void saved.delete(key),
  })
  Object.assign(net, { isOffline: false, losesAnswerTo: '', posts: 0 })
  await Promise.all(db.tables.map((table) => table.clear()))

  actAs()
  await openClass()
  owner = cookies
  await write('plan:1', week())
  await write('lesson:W01_S01', lesson())
  await write('bank:vocab_flashcards', bank())
  await settle()
  const made = await send('POST', `/api/classes/${classId}/invites`)
  invite = new URL(((await made.json()) as { url: string }).url).searchParams.get('join')!

  const realFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (url: RequestInfo | URL, init: RequestInit = {}) => {
    if (typeof url !== 'string' || !url.startsWith('/api')) return realFetch(url, init)
    if (net.isOffline) throw new TypeError('Failed to fetch')
    const method = init.method ?? 'GET'
    if (method === 'POST' && url.endsWith('/progress')) net.posts++
    const response = await send(method, url, {
      headers: init.headers as Record<string, string>,
      body: init.body === undefined ? undefined : JSON.parse(init.body as string),
    })
    if (net.losesAnswerTo && url.endsWith(net.losesAnswerTo)) {
      net.losesAnswerTo = ''
      throw new TypeError('Failed to fetch')
    }
    return response
  })

  an = await signInAs('an', invite)
  classroomId = await joinClass(invite)
  await syncClassroom(classroomId)
}, 60_000)
afterEach(() => vi.unstubAllGlobals())

it('opens a class from an invite and keeps its lessons for studying offline', async () => {
  await prefetchWeek(classroomId, 1)
  expect(await classroom()).toMatchObject({
    title: 'Practical English B1',
    mode: 'cloud',
    learnerEmail: 'an@example.com',
    cloud: { role: 'learner', ownerName: 'Chủ lớp' },
    problems: [],
  })
  net.isOffline = true
  expect((await getCachedFiles(classroomId, 'lesson')).map((l) => l.lesson_id)).toEqual(['W01_S01'])
  expect(await getCachedFiles(classroomId, 'weekly_plan')).toHaveLength(1)
  expect(await getCachedFiles(classroomId, 'exercise_bank')).toHaveLength(1)
})

it('sends what was done offline once there is a connection, in groups the store takes', async () => {
  net.isOffline = true
  await answer(1, 120)
  await recordLessonLog(classroomId, {
    lesson_id: 'W01_S01',
    week_number: 1,
    status: 'completed',
    started_at: '2026-12-01T01:00:00.000Z',
    completed_at: '2026-12-01T02:00:00.000Z',
    time_spent_seconds: 600,
  })
  await flushAllProgress()
  expect(await waiting()).toBe(121)
  expect((await shown()).exercise_attempts).toHaveLength(120)

  net.isOffline = false
  await flushAllProgress()
  expect(net.posts).toBe(2)
  expect(await waiting()).toBe(0)
  for (const progress of [await stored(), await shown()]) {
    expect(progress.exercise_attempts).toHaveLength(120)
    expect(progress.lesson_logs).toHaveLength(1)
  }
})

it.each(['/progress', 'nothing'])('counts results once when the answer to %s is lost', async (lost) => {
  await answer(1, 3)
  net.losesAnswerTo = lost
  await flushAllProgress()
  expect(await waiting()).toBe(lost === 'nothing' ? 0 : 3)
  await answer(4, 4)
  expect((await shown()).exercise_attempts).toHaveLength(4)
  await flushAllProgress()
  expect(await waiting()).toBe(0)
  expect((await stored()).exercise_attempts).toHaveLength(4)
  expect((await shown()).exercise_attempts).toHaveLength(4)
})

it('drops only results the store will never take, such as connection tests', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await recordAttempt(classroomId, { ...attempt(1), attempt_id: 'test-1' })
  await answer(2, 2)
  await flushAllProgress()
  expect(await waiting()).toBe(0)
  expect((await stored()).exercise_attempts.map((a) => a.attempt_id)).toEqual(['attempt-2'])
})

it('keeps results when the session ends, and never sends them as somebody else', async () => {
  await answer(1, 1)
  actAs()
  await flushAllProgress()
  expect(getCloudAccount().isSignedIn).toBe(false)
  expect(await waiting()).toBe(1)

  // Same class, same device, before the app noticed the other person.
  await signInAs('binh', invite)
  await send('POST', `/api/invites/${invite}/join`)
  await flushAllProgress()
  expect(await waiting()).toBe(1)
  expect((await stored()).exercise_attempts).toEqual([])
  await refreshAccount()
  expect((await db.classrooms.toArray()).map((c) => c.learnerEmail).sort()).toEqual([
    'an@example.com',
    'binh@example.com',
  ])
  await flushAllProgress()
  expect((await stored()).exercise_attempts).toEqual([])

  actAs(an)
  await refreshAccount()
  await flushAllProgress()
  expect(await waiting()).toBe(0)
  expect((await stored()).exercise_attempts).toHaveLength(1)
})

it('clears the device when signing out, except for classes with unsent results', async () => {
  await answer(1, 1)
  await signOutCloud()
  expect(await db.classrooms.count()).toBe(1)
  actAs()
  an = await signInAs('an')
  await refreshAccount()
  await flushAllProgress()
  await signOutCloud()
  expect(await db.classrooms.count()).toBe(0)
  expect(await db.cachedFiles.count()).toBe(0)
})

it('removes a class the owner took the learner out of', async () => {
  const learner = getCloudAccount().userId
  actAs(owner)
  await send('DELETE', `/api/classes/${classId}/members/${learner}`)
  actAs(an)
  await answer(1, 1)
  await flushAllProgress()
  await refreshAccount()
  // Their results exist nowhere else, so they decide.
  expect(await db.classrooms.count()).toBe(1)
  await leaveClass(await classroom())
  expect(await db.classrooms.count()).toBe(0)
})

it('sends feedback once, however often it is tried', async () => {
  const draft = { feedback_id: 'feedback-1', lesson_id: 'W01_S01', categories: ['too_hard' as const] }
  net.losesAnswerTo = '/feedback'
  await expect(sendFeedback(await classroom(), draft)).rejects.toMatchObject({ code: 'network' })
  await sendFeedback(await classroom(), draft)
  expect(await listFeedback(await classroom())).toMatchObject([{ state: 'pending', lesson_id: 'W01_S01' }])
})

it('shows the owner the files of the agents as well', async () => {
  actAs(owner)
  await refreshAccount()
  const own = (await db.classrooms.filter((c) => c.cloud?.role === 'owner').first())!
  await syncClassroom(own.id)
  expect(await fetchLogs(own.id)).toEqual([])
  expect(await getCachedFiles(own.id, 'content_ledger')).toHaveLength(1)
  await send('DELETE', `/api/classes/${classId}`)
  await recordAttempt(own.id, attempt(1))
  await refreshAccount()
  expect(await db.classrooms.get(own.id)).toBeUndefined()
  expect(await env.DB.prepare('SELECT count(*) AS n FROM classes').first('n')).toBe(0)
})
