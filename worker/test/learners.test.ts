import { beforeEach, describe, expect, it } from 'vitest'
import {
  exerciseBankSchema,
  learnerProgressSchema,
  lessonSchema,
  projectManifestSchema,
  registryIndexSchema,
  weeklyPlanSchema,
  type LearnerProgress,
} from '../../src/schemas'
import { bank, id, lesson, openClass, readDoc, settle, week, write } from './openClass'
import { cookies, countD1Calls, cron, env, google, makeAllDue, ORIGIN, send, signInAs, actAs } from './harness'

let owner: Map<string, string>
let an: Map<string, string>
let binh: Map<string, string>

const api = (method: string, path: string, body?: unknown) =>
  send(method, `/api/classes/${id}${path}`, { body })
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each route answers differently
const read = async (path: string): Promise<any> => (await api('GET', path)).json()
const errorCode = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code
const invite = async () => {
  actAs(owner)
  const { url } = (await (await api('POST', '/invites')).json()) as { url: string }
  return new URL(url).searchParams.get('join')!
}
const joinAs = async (name: string, code: string) => {
  const jar = await signInAs(name, code)
  expect((await send('POST', `/api/invites/${code}/join`)).status).toBe(200)
  return jar
}

const attempt = (attempt_id: string, change: object = {}) => ({
  kind: 'attempt',
  attempt: {
    attempt_id,
    exercise_id: 'EX_1',
    source_type: 'inline_lesson',
    source_id: 'W01_S01',
    block_type: 'mcq',
    concept_tags: ['present_simple'],
    is_correct: true,
    score_pct: 100,
    time_spent_seconds: 5,
    attempted_at: '2026-12-01T02:00:00.000Z',
    ...change,
  },
})
const studied = (change: object = {}) => ({
  kind: 'lesson',
  log: {
    session_id: 'session-1',
    lesson_id: 'W01_S01',
    week_number: 1,
    status: 'completed',
    started_at: '2026-12-01T01:00:00.000Z',
    completed_at: '2026-12-01T02:00:00.000Z',
    time_spent_seconds: 600,
    ...change,
  },
})
const push = (...ops: unknown[]) => api('POST', '/progress', { ops })
const progress = async (): Promise<LearnerProgress> => learnerProgressSchema.parse(await read('/progress'))

beforeEach(async () => {
  actAs()
  await openClass()
  owner = cookies
  const code = await invite()
  an = await joinAs('an', code)
  binh = await joinAs('binh', code)
  actAs(owner)
  await write('plan:1', week())
  await write('lesson:W01_S01', lesson())
  await write('bank:vocab_flashcards', bank())
  await settle()
}, 60_000)

describe('joining a class', () => {
  it('shows the class before signing in, and asks learners for no Drive access', async () => {
    const code = await invite()
    actAs()
    const shown = await (await send('GET', `/api/invites/${code}`)).json()
    expect(shown).toEqual({ title: 'Practical English B1', owner_name: 'Chủ lớp' })
    const consent = (await send('GET', `/api/auth/login?join=${code}`)).headers.get('Location')!
    expect(new URL(consent).searchParams.get('scope')).toBe('openid email profile')
    await signInAs('chi', code)
    expect(await (await send('GET', '/api/me')).json()).toMatchObject({
      has_drive: false,
      can_create: false,
    })
    expect(await env.DB.prepare('SELECT count(*) AS n FROM drive_connections').first('n')).toBe(1)
  })

  it('returns to the invite after signing in', async () => {
    const code = await invite()
    actAs()
    const start = await send('GET', `/api/auth/login?join=${code}`)
    const consent = await fetch(start.headers.get('Location')!, { redirect: 'manual' })
    const end = await send('GET', consent.headers.get('Location')!)
    expect(end.headers.get('Location')).toBe(`${ORIGIN}/?join=${code}`)
  })

  it('ends the old link when there is a new one', async () => {
    const old = await invite()
    const code = await invite()
    await signInAs('chi')
    expect((await send('POST', `/api/invites/${old}/join`)).status).toBe(404)
    expect((await send('POST', `/api/invites/${code}/join`)).status).toBe(200)
  })

  it('keeps the owner the owner, and joins only once', async () => {
    const code = await invite()
    expect(await (await send('POST', `/api/invites/${code}/join`)).json()).toMatchObject({ role: 'owner' })
    actAs(an)
    await send('POST', `/api/invites/${code}/join`)
    actAs(owner)
    expect((await read('/members')).map((m: { role: string }) => m.role)).toEqual(['owner', 'learner', 'learner'])
  })

  it('deletes what a learner did when they leave, and closes the class to them', async () => {
    actAs(an)
    await push(attempt('a'), studied())
    await api('POST', '/feedback', { feedback_id: 'feedback-1', scope: 'class', categories: ['liked'] })
    expect((await api('DELETE', '/members/me')).status).toBe(204)
    for (const table of ['exercise_attempts', 'lesson_logs', 'feedback']) {
      expect(await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first('n')).toBe(0)
    }
    expect(await errorCode(await api('GET', '/registry'))).toBe('forbidden')
    actAs(owner)
    expect((await api('DELETE', '/members/me')).status).toBe(404)
  })
})

describe('who may do what', () => {
  const EVERYONE = [
    ['GET', '/registry'],
    ['GET', '/contents/lesson:W01_S01'],
    ['GET', '/progress'],
    ['POST', '/progress'],
    ['GET', '/feedback'],
    ['POST', '/feedback'],
    ['PATCH', '/members/me'],
    ['DELETE', '/members/me'],
  ] as const
  const OWNER = [
    ['GET', '/slots'],
    ['POST', '/provision'],
    ['POST', '/scan'],
    ['POST', '/invites'],
    ['GET', '/members'],
    ['DELETE', '/members/x'],
    ['PATCH', '/feedback'],
    ['GET', '/guidelines'],
    ['PUT', '/guidelines/GL_001'],
    ['GET', '/contents/log:qa'],
    ['DELETE', ''],
  ] as const
  const bodyFor = (method: string) => (['GET', 'DELETE'].includes(method) ? undefined : {})

  it('keeps outsiders out of everything', async () => {
    await signInAs('chi')
    for (const [method, path] of [...EVERYONE, ...OWNER]) {
      const response = await api(method, path, bodyFor(method))
      expect([method, path, response.status]).toEqual([method, path, 403])
    }
    actAs()
    expect((await api('GET', '/registry')).status).toBe(401)
  })

  it('keeps learners out of what the owner does', async () => {
    actAs(an)
    for (const [method, path] of OWNER) {
      const response = await api(method, path, bodyFor(method))
      expect([method, path, response.status]).toEqual([method, path, 403])
    }
    for (const key of ['log:progress', 'log:feedback', 'write_map', 'course_plan']) {
      expect((await api('GET', `/contents/${key}`)).status).toBe(404)
    }
  })

  it('refuses requests from other websites', async () => {
    actAs(an)
    const response = await send('POST', `/api/classes/${id}/progress`, {
      body: { ops: [attempt('a')] },
      origin: 'https://evil.example',
    })
    expect(response.status).toBe(403)
  })
})

describe('reading a class', () => {
  it('lists published files only, and answers 304 until something changes', async () => {
    actAs(an)
    const response = await api('GET', '/registry')
    const registry = registryIndexSchema.parse(await response.json())
    expect(registry.weeks).toHaveLength(1)
    expect(registry.weeks[0]!.lessons).toMatchObject([
      { lesson_id: 'W01_S01', file_id: 'lesson:W01_S01', status: 'published' },
      { lesson_id: 'W01_S02', file_id: null, status: 'planned' },
    ])
    expect(registry.exercise_banks.map((b) => b.file_id)).toEqual(['bank:vocab_flashcards'])
    expect(JSON.stringify(registry)).not.toContain('fake-file')

    const headers = { 'If-None-Match': response.headers.get('ETag')! }
    const path = `/api/classes/${id}/registry`
    expect((await send('GET', path, { headers })).status).toBe(304)
    actAs(owner)
    await write('lesson:W01_S02', lesson((file) => Object.assign(file, { lesson_id: 'W01_S02', session_number: 2 })))
    await settle()
    actAs(an)
    expect((await send('GET', path, { headers })).status).toBe(200)
  })

  it('returns files the app can read, with no addresses in the manifest', async () => {
    actAs(an)
    lessonSchema.parse(await read('/contents/lesson:W01_S01'))
    const plan = weeklyPlanSchema.parse(await read('/contents/plan:1'))
    expect(plan.sessions.map((s) => [s.status, s.lesson_file_id])).toEqual([
      ['published', 'lesson:W01_S01'],
      ['planned', null],
    ])
    const manifest = await read('/contents/manifest')
    projectManifestSchema.parse(manifest)
    expect(JSON.stringify(manifest)).not.toContain('@example.com')
    expect((await api('GET', '/contents/lesson:W01_S02')).status).toBe(404)
  })

  it('hides exercises below the minimum score or without one', async () => {
    actAs(owner)
    await write('bank:vocab_flashcards', bank((file) => {
      file.items[0].qa_score = 10
      file.items.push({ ...file.items[1], item_id: 'no-score', qa_score: undefined })
    }))
    await settle()
    actAs(an)
    const { items } = exerciseBankSchema.parse(await read('/contents/bank:vocab_flashcards'))
    const [shown] = (await read('/registry')).exercise_banks
    expect(shown.item_count).toBe(items.length)
    expect(items.every((item) => (item as { qa_score?: number }).qa_score! >= 85)).toBe(true)
  })

  it('goes on after the owner withdrew access to Drive', async () => {
    actAs(owner)
    await send('DELETE', '/api/drive/connect')
    google.state.refreshTokens.clear()
    actAs(an)
    expect((await api('GET', '/contents/lesson:W01_S01')).status).toBe(200)
    expect((await push(attempt('a'))).status).toBe(200)
  })
})

describe('progress', () => {
  it('belongs to whoever is signed in, and nobody else sees it', async () => {
    actAs(an)
    await push(attempt('a', { learner_email: 'binh@example.com' }))
    const mine = await progress()
    expect(mine.exercise_attempts.map((a) => a.learner_email)).toEqual(['an@example.com'])
    expect(mine.registered_learners!.map((l) => l.email)).toEqual(['an@example.com'])
    actAs(binh)
    const theirs = await progress()
    expect(theirs.exercise_attempts).toEqual([])
    expect(theirs.summary.total_exercises_attempted).toBe(0)
    expect(JSON.stringify(theirs)).not.toContain('an@example.com')
  })

  it('stores a queue that is sent twice only once, also with the same ID as someone else', async () => {
    const ops = [attempt('a'), attempt('b', { score_pct: 0, is_correct: false }), studied()]
    actAs(binh)
    await push(attempt('a'))
    actAs(an)
    expect(await (await push(...ops)).json()).toEqual({ accepted: 3, rejected: [] })
    await push(...ops)
    const { summary, exercise_attempts, lesson_logs } = await progress()
    expect(exercise_attempts).toHaveLength(2)
    expect(lesson_logs).toHaveLength(1)
    expect(summary).toMatchObject({
      total_sessions_completed: 1,
      total_exercises_attempted: 2,
      average_accuracy_pct: 50,
      current_streak_days: 0,
      mastery_by_concept: { present_simple: { score_pct: 50, attempts: 2 } },
      weak_concepts: ['present_simple'],
    })
  })

  it('counts days with five different exercises towards the streak', async () => {
    const day = (date: string, count: number, change: object = {}) =>
      Array.from({ length: count }, (_, i) =>
        attempt(`${date}-${i}`, { exercise_id: `EX_${i}`, attempted_at: `${date}T02:00:00.000Z`, ...change }),
      )
    const streakAfter = async (...ops: unknown[]) => {
      expect((await push(...ops)).status).toBe(200)
      return (await progress()).summary.current_streak_days
    }
    actAs(an)
    expect(await streakAfter(studied(), ...day('2026-12-01', 5), ...day('2026-12-02', 5))).toBe(2)
    // Too few, the same one again, and one whose answer was only looked at.
    const few = day('2026-12-03', 4)
    expect(await streakAfter(...few, attempt('again', { ...few[0]!.attempt, attempt_id: 'again' }))).toBe(2)
    const seen = { exercise_id: 'EX_9', attempted_at: '2026-12-03T03:00:00.000Z' }
    expect(await streakAfter(attempt('seen', { ...seen, solution_viewed: true }))).toBe(2)
    expect(await streakAfter(attempt('done', seen))).toBe(3)
  })

  it('keeps a finished lesson finished, whatever order devices send in', async () => {
    actAs(an)
    await push(studied())
    const opened = { status: 'in_progress', completed_at: null, started_at: '2026-12-03T00:00:00.000Z', time_spent_seconds: 900 }
    await push(studied(opened))
    expect((await progress()).lesson_logs).toMatchObject([
      {
        status: 'completed',
        started_at: '2026-12-01T01:00:00.000Z',
        completed_at: '2026-12-01T02:00:00.000Z',
        time_spent_seconds: 900,
      },
    ])
    await push(studied({ ...opened, session_id: 'session-2' }), studied({ session_id: 'session-2' }))
    expect((await progress()).lesson_logs).toHaveLength(2)
  })

  it('names entries it can never store, and keeps the rest', async () => {
    actAs(an)
    const test = attempt('test-1', { exercise_id: 'connection-test' })
    const answer = await (await push(test, attempt('a'), { kind: 'attempt' }, attempt('b', { notes: 'x'.repeat(5000) }))).json()
    expect(answer).toEqual({
      accepted: 1,
      rejected: [
        { index: 0, reason: 'test' },
        { index: 2, reason: 'invalid' },
        { index: 3, reason: 'too_large' },
      ],
    })
    expect((await progress()).summary.total_exercises_attempted).toBe(1)
  })

  it('stops an account that sends far too much in a day', async () => {
    actAs(an)
    await push(attempt('a'))
    await env.DB.prepare('UPDATE members SET sent_count = 2000').run()
    expect(await errorCode(await push(attempt('b')))).toBe('rate_limited')
    expect((await progress()).exercise_attempts).toHaveLength(1)
    await env.DB.prepare(`UPDATE members SET sent_day = '2026-01-01'`).run()
    expect((await push(attempt('b'))).status).toBe(200)
  })

  it('writes the file for Gemini once an hour, with everyone in it', async () => {
    actAs(an)
    await push(attempt('a'))
    await api('PATCH', '/members/me', { notify: false })
    actAs(binh)
    await push(attempt('a'), studied())
    actAs(owner)
    await env.DB.prepare(`UPDATE classes SET progress_written_at = ''`).run()
    await makeAllDue()
    expect(await countD1Calls(() => cron({ makeDue: false }))).toBe(3)
    const file = learnerProgressSchema.parse(await readDoc('log:progress'))
    expect(file.registered_learners).toMatchObject([
      { email: 'owner@example.com', role: 'owner', notify: true },
      { email: 'an@example.com', role: 'learner', notify: false },
      { email: 'binh@example.com', role: 'learner', notify: true },
    ])
    expect(file.exercise_attempts.map((a) => a.learner_email).sort()).toEqual(['an@example.com', 'binh@example.com'])

    actAs(an)
    await push(attempt('b'))
    for (let i = 0; i < 3; i++) await cron()
    actAs(owner)
    expect((await readDoc('log:progress')).exercise_attempts).toHaveLength(2)
  })
})
