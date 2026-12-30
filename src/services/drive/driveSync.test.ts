import 'fake-indexeddb/auto'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ExerciseAttempt,
  LearnerProgress,
  ProjectManifest,
  RegistryIndex,
} from '../../schemas'
import { clearCachedContent, db, getCachedFiles, removeClassroom } from '../cache/db'
import { addDemoClassrooms, syncClassroom } from './classroomSync'
import { getGoogleClientId, setGoogleClientIdOverride } from './config'
import { parseFolderId } from './folderLink'
import { getAccountEmail, getAuthState, isSignedIn, signIn, signOut } from './googleAuth'
import {
  flushAllProgress,
  syncLearnerProgress,
  getProgress,
  recordAttempt,
  registerLearner,
  scheduleFlush,
} from './progressSync'
import { openNotificationSettings, updateNotificationConfig } from './manifestSync'
import { learnerView } from './progressMerge'
import { parseDriveJson } from './readFile'
import { RestDriveAdapter } from './restAdapter'

const FOLDER = 'folder_id_0123456789abcdef'
const PROGRESS = 'DEMO_PROGRESS_EN'
const LESSON = 'DEMO_W01_S01_EN'
const MANIFEST = 'DEMO_MANIFEST_EN'
const ME = 'learner@example.com'

/** In-memory Google Drive behind `fetch`, holding the English fixture classroom. */
class FakeDrive {
  files = new Map<string, string>()
  canEdit = true
  ownedByMe = true
  account = { email: 'Learner@Example.com', name: 'Lan' }
  private changes = 0
  offline = false
  requests: { method: string; url: URL; headers: Record<string, string> }[] = []
  /** Lets a test answer a request itself. */
  intercept: (url: URL, method: string) => Response | undefined = () => undefined

  constructor() {
    const ids: Record<string, string> = {
      '00_Registry_Index.json': 'REGISTRY',
      '00_Project_Manifest.json': 'DEMO_MANIFEST_EN',
      'W01_plan.json': 'DEMO_W01_PLAN_EN',
      'W01_S01_lesson.json': LESSON,
      'vocab_flashcards_bank.json': 'DEMO_BANK_VOCAB_EN',
      'speaking_roleplay_bank.json': 'DEMO_BANK_SPEAKING_EN',
      'learner_progress.json': PROGRESS,
      'qa_audit_log.json': 'DEMO_QA_EN',
      'content_ledger.json': 'DEMO_LEDGER_EN',
    }
    for (const name of readdirSync('fixtures/demo_english')) {
      const id = ids[name]
      // Google Docs exports start with a BOM.
      if (id) this.files.set(id, '\uFEFF' + readFileSync(`fixtures/demo_english/${name}`, 'utf8'))
    }
  }

  json<T>(id: string): T {
    return JSON.parse(this.files.get(id)!.replace('\uFEFF', '')) as T
  }

  edit<T>(id: string, change: (data: T) => void): void {
    const data = this.json<T>(id)
    change(data)
    this.files.set(id, JSON.stringify(data))
    this.changes++
  }

  /** Forgets earlier requests, runs the action and returns what it asked for. */
  async during(action: () => Promise<unknown>): Promise<string[]> {
    this.requests = []
    await action()
    return this.requests.map((r) => `${r.method} ${r.url.pathname.split('/files')[1]}`)
  }

  fetch = async (input: URL, init: RequestInit = {}): Promise<Response> => {
    if (this.offline) throw new TypeError('Failed to fetch')
    const url = new URL(input)
    if (url.pathname.endsWith('/userinfo')) return Response.json(this.account)
    const method = init.method ?? 'GET'
    const headers = init.headers as Record<string, string>
    this.requests.push({ method, url, headers })
    const special = this.intercept(url, method)
    if (special) return special
    if (!headers.Authorization) return fail(404, 'notFound')

    const [, id = '', action] = url.pathname.split('/files')[1]!.split('/')
    const text = this.files.get(id)
    if (text === undefined) return fail(404, 'notFound')
    if (method === 'PATCH') {
      if (!this.canEdit) return fail(403, 'insufficientFilePermissions')
      this.files.set(id, init.body as string)
      this.changes++
      return Response.json({ id })
    }
    if (action === 'export') return new Response(text)
    if (url.searchParams.get('alt') === 'media') return fail(403, 'fileNotDownloadable')
    return Response.json({
      capabilities: { canEdit: this.canEdit },
      ownedByMe: this.ownedByMe,
      modifiedTime: String(this.changes),
    })
  }
}

const fail = (status: number, reason: string) =>
  Response.json({ error: { message: reason, errors: [{ reason }] } }, { status })

const attempt = (id: string, score = 100): ExerciseAttempt => ({
  attempt_id: id,
  exercise_id: 'ex1',
  source_type: 'inline_lesson',
  source_id: 'W01_S01',
  block_type: 'mcq',
  concept_tags: ['polite_requests'],
  is_correct: score === 100,
  score_pct: score,
  time_spent_seconds: 5,
  attempted_at: '2026-12-26T09:00:00Z',
})

const memoryStorage = () => {
  const items = new Map<string, string>()
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  }
}

function stubGoogle(granted = true) {
  type Config = { callback: (r: unknown) => void }
  vi.stubGlobal('google', {
    accounts: {
      oauth2: {
        initTokenClient: ({ callback }: Config) => ({
          requestAccessToken: () =>
            callback({
              access_token: 'TOKEN',
              expires_in: '3600',
            }),
        }),
        hasGrantedAllScopes: () => granted,
        revoke: (_: string, done: () => void) => done(),
      },
    },
  })
}

let drive: FakeDrive

beforeEach(async () => {
  vi.unstubAllEnvs()
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'env-client')
  vi.stubEnv('VITE_GOOGLE_API_KEY', '')
  stubGoogle()
  drive = new FakeDrive()
  vi.stubGlobal('fetch', drive.fetch)
  await Promise.all(db.tables.map((table) => table.clear()))
})

/** A class of the owner on this device, whose files are already in Drive. */
async function openClass(): Promise<void> {
  const files = [
    ['registry', 'registry_index', drive.json<RegistryIndex>('REGISTRY')],
    [MANIFEST, 'project_manifest', drive.json<ProjectManifest>(MANIFEST)],
  ] as const
  await db.classrooms.put({
    id: FOLDER,
    mode: 'google',
    readOnly: !drive.canEdit,
    projectId: files[1][2].project_id,
    title: files[1][2].title,
    subjectDomain: 'language',
    registryFileId: 'registry',
    progressFileId: PROGRESS,
    revision: 1,
    addedAt: '2026-01-01',
    lastSyncedAt: null,
    problems: [],
  })
  for (const [fileId, fileType, data] of files) {
    await db.cachedFiles.put({ classroomId: FOLDER, fileId, fileType, data, version: '', raw: false, bytes: 0 })
  }
  await syncLearnerProgress(FOLDER)
}

describe('parseFolderId', () => {
  it.each([
    FOLDER,
    ` ${FOLDER} `,
    `https://drive.google.com/drive/folders/${FOLDER}?usp=sharing`,
    `https://drive.google.com/drive/u/1/folders/${FOLDER}`,
    `drive.google.com/drive/folders/${FOLDER}`,
    `https://drive.google.com/open?id=${FOLDER}`,
  ])('accepts %s', (link) => expect(parseFolderId(link)).toBe(FOLDER))

  it.each(['', 'hello', `https://evil.example/drive/folders/${FOLDER}`, 'https://docs.google.com/document/d/abc'])(
    'rejects "%s"',
    (link) => expect(() => parseFolderId(link)).toThrow(/Not a Google Drive folder/),
  )
})

describe('parseDriveJson', () => {
  it.each(['{"a":1}', '\uFEFF{"a":1}\r\n', '\u200B{"a":\u200B1}\u2060', '```json\n{"a":1}\n```'])('parses %j', (text) =>
    expect(parseDriveJson(text)).toEqual({ a: 1 }),
  )
  it('keeps joiners inside emoji', () =>
    expect(parseDriveJson('\uFEFF{"a":"👩\u200D🏫"}')).toEqual({ a: '👩\u200D🏫' }))
  it('rejects broken JSON', () => expect(() => parseDriveJson('{"a":')).toThrow(SyntaxError))
})

describe('sign-in', () => {
  it('prefers the client ID from Settings and falls back when it is cleared', () => {
    setGoogleClientIdOverride('mine')
    expect(getGoogleClientId()).toBe('mine')
    setGoogleClientIdOverride('')
    expect(getGoogleClientId()).toBe('env-client')
  })

  it('refuses a session without Drive access', async () => {
    stubGoogle(false)
    await expect(signIn()).rejects.toMatchObject({ code: 'auth_required' })
    expect(isSignedIn()).toBe(false)
  })

  it('remembers the account after the token expires, until sign-out', async () => {
    await signIn()
    expect(getAuthState()).toBe('connected')
    await vi.waitFor(() => expect(getAccountEmail()).toBe('learner@example.com'))
    vi.useFakeTimers({ now: Date.now() + 3_600_000, toFake: ['Date'] })
    try {
      expect(getAuthState()).toBe('expired')
      await signIn()
      expect(getAuthState()).toBe('connected')
    } finally {
      vi.useRealTimers()
    }
    await signOut()
    expect(getAuthState()).toBe('signed_out')
    expect(getAccountEmail()).toBe('')
  })

  it('forgets the token when Drive rejects it', async () => {
    await signIn()
    drive.intercept = () => fail(401, 'authError')
    await expect(openClass()).rejects.toMatchObject({ code: 'auth_required' })
    expect(getAuthState()).toBe('expired')
  })
})

describe('REST adapter', () => {
  const adapter = new RestDriveAdapter(() => 'T', 1)

  it('retries rate limits and then succeeds', async () => {
    let failures = 2
    drive.intercept = () => (failures-- > 0 ? fail(403, 'userRateLimitExceeded') : undefined)
    expect((await adapter.info(PROGRESS)).canEdit).toBe(true)
    expect(drive.requests).toHaveLength(3)
  })

  it('gives up after repeated server errors', async () => {
    drive.intercept = () => fail(500, 'backendError')
    await expect(adapter.info(PROGRESS)).rejects.toMatchObject({ code: 'http' })
    expect(drive.requests).toHaveLength(4)
  })
})

describe('signed-in classroom', () => {
  beforeEach(signIn)

  it('merges queued attempts with changes made on another device', async () => {
    await openClass()
    drive.offline = true
    await recordAttempt(FOLDER, attempt('mine', 0))
    await flushAllProgress()
    expect(await db.pendingProgressOps.count()).toBe(1)
    expect((await getProgress(FOLDER)).summary.total_exercises_attempted).toBe(2)

    drive.offline = false
    drive.edit<LearnerProgress>(PROGRESS, (p) => {
      p.revision = 7
      p.exercise_attempts.push(attempt('other'))
      p.summary.total_exercises_attempted = 2
    })
    await flushAllProgress()
    const saved = drive.json<LearnerProgress>(PROGRESS)
    expect(saved.revision).toBe(8)
    expect(saved.exercise_attempts.find((a) => a.attempt_id === 'mine')!.learner_email).toBe(ME)
    expect(saved.exercise_attempts.map((a) => a.attempt_id).sort()).toEqual(['att_en_001', 'mine', 'other'])
    expect(saved.summary.total_exercises_attempted).toBe(3)
    expect(await db.pendingProgressOps.count()).toBe(0)
    expect(await getProgress(FOLDER)).toEqual(saved)
  })

  it('records when progress was last exchanged with Drive', async () => {
    await openClass()
    await db.classrooms.update(FOLDER, { progressSyncedAt: undefined })
    await syncLearnerProgress(FOLDER)
    expect((await db.classrooms.get(FOLDER))!.progressSyncedAt).toBeTruthy()
  })

  it('uploads a run of answers once', async () => {
    await openClass()
    drive.requests = []
    for (const id of ['a', 'b', 'c']) {
      await recordAttempt(FOLDER, attempt(id))
      scheduleFlush(FOLDER, 30)
    }
    await vi.waitFor(async () => expect(await db.pendingProgressOps.count()).toBe(0))
    expect(drive.requests.filter((r) => r.method !== 'GET')).toHaveLength(1)
    expect(drive.json<LearnerProgress>(PROGRESS).exercise_attempts).toHaveLength(4)
  })

  it('writes to the progress file only', async () => {
    await openClass()
    await recordAttempt(FOLDER, attempt('a'))
    await syncLearnerProgress(FOLDER)
    const writes = drive.requests.filter((r) => r.method !== 'GET')
    // One for joining the class, one for the attempt.
    expect(writes.map((r) => r.url.pathname)).toEqual(
      Array(2).fill(`/upload/drive/v3/files/${PROGRESS}`),
    )
    expect(writes[0]!.headers['Content-Type']).toBe('text/plain; charset=UTF-8')
  })

  it('never overwrites a progress ID that points at another file', async () => {
    await openClass()
    await db.classrooms.update(FOLDER, { progressFileId: LESSON })
    const before = drive.files.get(LESSON)
    await recordAttempt(FOLDER, attempt('a'))
    await expect(syncLearnerProgress(FOLDER)).rejects.toThrow('learner_progress.json is not valid')
    expect(drive.files.get(LESSON)).toBe(before)
    expect(await db.pendingProgressOps.count()).toBe(1)
  })
})

describe('learners sharing a classroom', () => {
  const signInAs = async (email: string, name: string) => {
    drive.account = { email, name }
    await signIn()
  }
  const saved = () => drive.json<LearnerProgress>(PROGRESS)
  const learner = (email: string) => saved().registered_learners!.find((l) => l.email === email)
  /** Another device: nothing cached, same Drive. */
  const newDevice = () => Promise.all(db.tables.map((table) => table.clear()))
  /** A file from before learners were told apart. */
  const makeLegacy = () =>
    drive.edit<LearnerProgress>(PROGRESS, (p) => {
      delete p.registered_learners
      for (const r of [...p.lesson_logs, ...p.exercise_attempts]) delete r.learner_email
    })

  it('registers whoever opens the classroom, under a normalized email', async () => {
    makeLegacy()
    await signIn()
    await openClass()
    expect(learner(ME)).toMatchObject({ name: 'Lan', notify: true, role: 'owner' })
  })

  it('registers once, then only refreshes a stale record', async () => {
    await signIn()
    await openClass()
    expect(await drive.during(() => registerLearner(FOLDER))).toEqual([])
    vi.useFakeTimers({ now: Date.now() + 2 * 3_600_000, toFake: ['Date'] })
    try {
      const before = learner(ME)!
      await signIn()
      await registerLearner(FOLDER)
      expect(learner(ME)).toMatchObject({ joined_at: before.joined_at })
      expect(learner(ME)!.last_active_at).not.toBe(before.last_active_at)
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps both learners when they write one after the other', async () => {
    makeLegacy()
    await signInAs('an@example.com', 'An')
    await openClass()
    await syncLearnerProgress(FOLDER, [{ kind: 'attempt', attempt: attempt('an-1') }])
    await newDevice()
    drive.ownedByMe = false
    await signInAs('binh@example.com', 'Bình')
    await openClass()
    await syncLearnerProgress(FOLDER, [{ kind: 'attempt', attempt: attempt('binh-1', 0) }])

    expect(saved().registered_learners!.map((l) => [l.email, l.role])).toEqual([
      ['an@example.com', 'owner'],
      ['binh@example.com', 'learner'],
    ])
    expect(saved().exercise_attempts.map((a) => [a.attempt_id, a.learner_email]).sort()).toEqual([
      ['an-1', 'an@example.com'],
      ['att_en_001', undefined],
      ['binh-1', 'binh@example.com'],
    ])
    expect(saved().summary.total_exercises_attempted).toBe(3)
    const everyone = await getProgress(FOLDER)
    // The owner also gets the records from before registration.
    expect(learnerView(everyone, 'an@example.com').summary.total_exercises_attempted).toBe(2)
    expect(learnerView(everyone, 'binh@example.com').summary).toMatchObject({
      total_exercises_attempted: 1,
      average_accuracy_pct: 0,
      total_sessions_completed: 0,
    })
  })

  it('merges again when somebody writes between reading and writing', async () => {
    await signIn()
    await openClass()
    let interrupted = false
    drive.intercept = (url) => {
      if (url.pathname.endsWith('/export') && url.pathname.includes(PROGRESS) && !interrupted) {
        interrupted = true
        const old = new Response(drive.files.get(PROGRESS))
        drive.edit<LearnerProgress>(PROGRESS, (p) => {
          p.exercise_attempts.push(attempt('friend'))
        })
        return old
      }
    }
    await syncLearnerProgress(FOLDER, [{ kind: 'attempt', attempt: attempt('mine') }])
    expect(saved().exercise_attempts.map((a) => a.attempt_id).sort()).toEqual(['att_en_001', 'friend', 'mine'])
  })

  it('keeps changes queued when the conflicts do not stop', async () => {
    await signIn()
    await openClass()
    drive.intercept = (url) => {
      if (url.pathname.endsWith('/export')) drive.edit(PROGRESS, () => undefined)
      return undefined
    }
    const sync = syncLearnerProgress(FOLDER, [{ kind: 'attempt', attempt: attempt('mine') }])
    await expect(sync).rejects.toMatchObject({ code: 'conflict' })
    expect(await db.pendingProgressOps.count()).toBe(1)
  })

  it('keeps notify off through later syncs, sign-ins and devices', async () => {
    await signIn()
    await openClass()
    await syncLearnerProgress(FOLDER, [{ kind: 'learner', learner: { email: ME, notify: false } }])
    expect(learner(ME)).toMatchObject({ notify: false, name: 'Lan' })
    await syncLearnerProgress(FOLDER, [{ kind: 'attempt', attempt: attempt('a') }])
    await newDevice()
    drive.edit<LearnerProgress>(PROGRESS, (p) => {
      p.registered_learners!.find((l) => l.email === ME)!.last_active_at = '2020-01-01T00:00:00Z'
    })
    await signInAs(ME, 'New name')
    await openClass()
    expect(learner(ME)).toMatchObject({ notify: false, name: 'New name' })
  })

  it('stores a switch made offline and sends it later', async () => {
    await signIn()
    await openClass()
    drive.offline = true
    const off = syncLearnerProgress(FOLDER, [{ kind: 'learner', learner: { email: ME, notify: false } }])
    await expect(off).rejects.toMatchObject({ code: 'network' })
    const shown = (await getProgress(FOLDER)).registered_learners!.find((l) => l.email === ME)
    expect(shown!.notify).toBe(false)
    drive.offline = false
    await flushAllProgress()
    expect(learner(ME)!.notify).toBe(false)
  })

  it('changes only the notification settings of the manifest', async () => {
    await signIn()
    await openClass()
    expect(await openNotificationSettings(FOLDER)).toBe(true)
    // Written by an agent after this device cached the file.
    drive.edit<ProjectManifest>(MANIFEST, (m) => (m.title = 'Renamed'))
    const before = drive.json<ProjectManifest>(MANIFEST)
    await updateNotificationConfig(FOLDER, (c) => ({ ...c, app_url: 'https://app.test' }))
    const after = drive.json<ProjectManifest>(MANIFEST)
    expect(after).toEqual({
      ...before,
      updated_at: after.updated_at,
      notification_config: { ...before.notification_config, app_url: 'https://app.test' },
    })
    drive.canEdit = false
    expect(await openNotificationSettings(FOLDER)).toBe(false)
  })
})

describe('read-only classroom', () => {
  beforeEach(signIn)

  it('gives a Viewer their own empty progress and never writes', async () => {
    drive.canEdit = false
    await openClass()
    await recordAttempt(FOLDER, attempt('a'))
    expect(await drive.during(() => syncLearnerProgress(FOLDER))).toEqual([])
    const { summary } = await getProgress(FOLDER)
    expect(summary).toMatchObject({ total_sessions_completed: 0, total_exercises_attempted: 1 })
  })

  it('switches on a denied write, then uploads once access is granted', async () => {
    await openClass()
    await recordAttempt(FOLDER, attempt('a'))
    drive.canEdit = false
    expect(await syncLearnerProgress(FOLDER)).toBe('local_only')
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ readOnly: true })
    expect((await getProgress(FOLDER)).summary.total_exercises_attempted).toBe(2)

    drive.canEdit = true
    // As a forced sync does once the file is writable.
    await db.classrooms.update(FOLDER, { readOnly: false })
    expect(await syncLearnerProgress(FOLDER)).toBe('synced')
    expect(drive.json<LearnerProgress>(PROGRESS).exercise_attempts).toHaveLength(2)
  })

  it('does not switch on a 403 unrelated to file permissions', async () => {
    await openClass()
    await recordAttempt(FOLDER, attempt('a'))
    drive.intercept = (_, method) => (method === 'PATCH' ? fail(403, 'accessNotConfigured') : undefined)
    await expect(syncLearnerProgress(FOLDER)).rejects.toMatchObject({ code: 'forbidden' })
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ readOnly: false })
  })
})

describe('demo and cache management', () => {
  it('loads both demo classrooms without network and keeps progress locally', async () => {
    drive.offline = true
    await addDemoClassrooms()
    const classrooms = await db.classrooms.toArray()
    expect(classrooms.map((c) => [c.projectId, c.problems])).toEqual([
      ['demo-english-b1', []],
      ['demo-math-code', []],
    ])
    await recordAttempt('DEMO_FOLDER_EN', attempt('a'))
    expect(await syncLearnerProgress('DEMO_FOLDER_EN')).toBe('local_only')
    await addDemoClassrooms()
    expect((await getProgress('DEMO_FOLDER_EN')).summary.total_exercises_attempted).toBe(2)
  })

  it('clears content but keeps progress, and removes everything on request', async () => {
    await addDemoClassrooms()
    await recordAttempt('DEMO_FOLDER_EN', attempt('a'))
    await clearCachedContent('DEMO_FOLDER_EN')
    expect(await getCachedFiles('DEMO_FOLDER_EN', 'lesson')).toHaveLength(0)
    expect((await getProgress('DEMO_FOLDER_EN')).summary.total_exercises_attempted).toBe(2)
    await syncClassroom('DEMO_FOLDER_EN')
    expect(await getCachedFiles('DEMO_FOLDER_EN', 'lesson')).toHaveLength(1)

    await removeClassroom('DEMO_FOLDER_EN')
    expect(await db.cachedFiles.where({ classroomId: 'DEMO_FOLDER_EN' }).count()).toBe(0)
    expect(await db.pendingProgressOps.count()).toBe(0)
    expect(await db.classrooms.count()).toBe(1)
  })
})
