import 'fake-indexeddb/auto'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  ExerciseAttempt,
  LearnerProgress,
  ProjectManifest,
  RegistryIndex,
} from '../../schemas'
import { cacheBytes, clearCachedContent, db, getCachedFiles, removeClassroom } from '../cache/db'
import { addClassroom, addDemoClassrooms, fetchLogs, prefetchWeek, syncClassroom } from './classroomSync'
import { getGoogleClientId, setGoogleClientIdOverride } from './config'
import { parseFolderId } from './folderLink'
import { forgetAccessToken, getAccountEmail, getAuthState, isSignedIn, signIn, signOut } from './googleAuth'
import {
  flushAllProgress,
  syncLearnerProgress,
  getProgress,
  recordAttempt,
  registerLearner,
  scheduleFlush,
} from './progressSync'
import { allowNewFiles, linkManifest, linkProgress, openPrivateFolder } from './linkFiles'
import { openNotificationSettings, updateNotificationConfig } from './manifestSync'
import { pickFile, pickFiles, pickRegistry } from './picker'
import { learnerView } from './progressMerge'
import { parseDriveJson } from './readFile'
import { RestDriveAdapter } from './restAdapter'

vi.mock('./picker', () => ({ pickFile: vi.fn(), pickFiles: vi.fn(), pickRegistry: vi.fn() }))

const FOLDER = 'folder_id_0123456789abcdef'
const PROGRESS = 'DEMO_PROGRESS_EN'
const LESSON = 'DEMO_W01_S01_EN'
const MANIFEST = 'DEMO_MANIFEST_EN'
const ME = 'learner@example.com'

/** In-memory Google Drive behind `fetch`, holding the English fixture classroom. */
class FakeDrive {
  files = new Map<string, string>()
  registryId = 'REGISTRY'
  raw = false
  canEdit = true
  ownedByMe = true
  account = { email: 'Learner@Example.com', name: 'Lan' }
  parents?: string[]
  private changes = 0
  isPublic = false
  offline = false
  /** What a `drive.file` session may open: the files chosen in Google Picker. */
  picked = new Set<string>()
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
    if (!headers.Authorization && !this.isPublic) return fail(404, 'notFound')
    if (!headers.Authorization && method !== 'GET') return fail(401, 'required')

    const [, id = '', action] = url.pathname.split('/files')[1]!.split('/')
    const limited = headers.Authorization === 'Bearer FILE'
    if (!id) return Response.json({ files: limited ? [] : [{ id: this.registryId }] })
    if (limited && !this.picked.has(id)) return fail(404, 'notFound')
    const text = this.files.get(id)
    if (text === undefined) return fail(404, 'notFound')
    if (method === 'PATCH') {
      if (!this.canEdit) return fail(403, 'insufficientFilePermissions')
      this.files.set(id, init.body as string)
      this.changes++
      return Response.json({ id })
    }
    if (action === 'export') return this.raw ? fail(403, 'fileNotExportable') : new Response(text)
    if (url.searchParams.get('alt') === 'media') {
      return this.raw ? new Response(text) : fail(403, 'fileNotDownloadable')
    }
    return Response.json({
      capabilities: { canEdit: this.canEdit },
      ownedByMe: this.ownedByMe,
      modifiedTime: String(this.changes),
      parents: this.parents,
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
  type Config = { scope: string; callback: (r: unknown) => void }
  vi.stubGlobal('google', {
    accounts: {
      oauth2: {
        initTokenClient: ({ scope, callback }: Config) => ({
          requestAccessToken: () =>
            callback({
              access_token: scope.split(' ')[0]!.endsWith('/drive') ? 'TOKEN' : 'FILE',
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
  // Most tests use a learner's own Client ID, which can open private folders.
  setGoogleClientIdOverride('own-client')
  stubGoogle()
  drive = new FakeDrive()
  vi.stubGlobal('fetch', drive.fetch)
  await Promise.all(db.tables.map((table) => table.clear()))
})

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
    await expect(addClassroom(FOLDER)).rejects.toMatchObject({ code: 'auth_required' })
    expect(getAuthState()).toBe('expired')
  })
})

describe('REST adapter', () => {
  const adapter = new RestDriveAdapter(() => ({ token: 'T' }), 1)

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

  it('adds the classroom with all current files', async () => {
    const classroom = await addClassroom(`https://drive.google.com/drive/folders/${FOLDER}`)
    expect(classroom).toMatchObject({
      id: FOLDER,
      mode: 'google',
      readOnly: false,
      title: 'Practical English B1',
      problems: [],
    })
    expect(await db.cachedFiles.count()).toBe(7)
    expect(await cacheBytes(FOLDER)).toBeGreaterThan(10_000)
    expect(drive.requests[0]!.headers.Authorization).toBe('Bearer TOKEN')
  })

  it('needs one request when nothing changed', async () => {
    await addClassroom(FOLDER)
    expect(await drive.during(() => syncClassroom(FOLDER))).toEqual(['GET /REGISTRY/export'])
  })

  it('needs one request for raw .json files too', async () => {
    drive.raw = true
    await addClassroom(FOLDER)
    expect(await drive.during(() => syncClassroom(FOLDER))).toEqual(['GET /REGISTRY'])
  })

  it('downloads only changed files after a new revision', async () => {
    await addClassroom(FOLDER)
    drive.edit<RegistryIndex>('REGISTRY', (r) => {
      r.revision++
      r.weeks[0]!.lessons[0]!.updated_at = '2027-01-01T00:00:00Z'
      r.exercise_banks.pop()
    })
    drive.edit<{ title: string }>(LESSON, (l) => (l.title = 'New title'))
    const requests = await drive.during(() => syncClassroom(FOLDER))
    // The manifest has no timestamp in the registry, so it follows the revision.
    expect(requests.sort()).toEqual([
      'GET /DEMO_MANIFEST_EN/export',
      `GET /${PROGRESS}`,
      `GET /${PROGRESS}/export`,
      `GET /${LESSON}/export`,
      'GET /REGISTRY/export',
    ].sort())
    expect((await getCachedFiles(FOLDER, 'lesson'))[0]!.title).toBe('New title')
    expect(await getCachedFiles(FOLDER, 'exercise_bank')).toHaveLength(1)
  })

  it('leaves other weeks for prefetchWeek', async () => {
    drive.edit<RegistryIndex>('REGISTRY', (r) => (r.current_week = 2))
    await addClassroom(FOLDER)
    expect(await getCachedFiles(FOLDER, 'lesson')).toHaveLength(0)
    await prefetchWeek(FOLDER, 1)
    expect(await getCachedFiles(FOLDER, 'lesson')).toHaveLength(1)
    expect(await drive.during(() => prefetchWeek(FOLDER, 1))).toEqual([])
  })

  it('reports a malformed file, keeps the old copy and retries it', async () => {
    await addClassroom(FOLDER)
    const good = drive.files.get(LESSON)!
    drive.edit<{ sections: unknown }>(LESSON, (l) => (l.sections = []))
    const broken = await syncClassroom(FOLDER, { force: true })
    expect(broken.problems).toMatchObject([
      { filename: 'W01_S01_lesson.json', issues: [{ path: 'sections' }] },
    ])
    expect(await getCachedFiles(FOLDER, 'lesson')).toHaveLength(1)

    drive.files.set(LESSON, good)
    expect((await syncClassroom(FOLDER, { force: true })).problems).toEqual([])
  })

  it('finds a registry that was recreated under a new ID', async () => {
    await addClassroom(FOLDER)
    drive.files.set('REGISTRY_2', drive.files.get('REGISTRY')!)
    drive.files.delete('REGISTRY')
    drive.registryId = 'REGISTRY_2'
    expect((await syncClassroom(FOLDER)).registryFileId).toBe('REGISTRY_2')
    expect(await getCachedFiles(FOLDER, 'registry_index')).toHaveLength(1)
  })

  it('keeps cached content when offline', async () => {
    await addClassroom(FOLDER)
    drive.offline = true
    await expect(syncClassroom(FOLDER)).rejects.toMatchObject({ code: 'network' })
    expect(await db.cachedFiles.count()).toBe(7)
  })

  it('merges queued attempts with changes made on another device', async () => {
    await addClassroom(FOLDER)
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

  it('fetches the agent logs only on request and once per revision', async () => {
    await addClassroom(FOLDER)
    const requested = await drive.during(() => fetchLogs(FOLDER))
    expect(requested).toHaveLength(3)
    // The fake folder has no pipeline_config.json: the others still arrive.
    expect(await getCachedFiles(FOLDER, 'qa_audit_log')).toHaveLength(1)
    await syncClassroom(FOLDER)
    expect(await drive.during(() => fetchLogs(FOLDER))).toEqual(['GET /DEMO_PIPE_EN/export'])
    expect((await db.classrooms.get(FOLDER))!.problems).toEqual([])
  })

  it('records when progress was last exchanged with Drive', async () => {
    await addClassroom(FOLDER)
    await db.classrooms.update(FOLDER, { progressSyncedAt: undefined })
    await syncLearnerProgress(FOLDER)
    expect((await db.classrooms.get(FOLDER))!.progressSyncedAt).toBeTruthy()
  })

  it('uploads a run of answers once', async () => {
    await addClassroom(FOLDER)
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
    await addClassroom(FOLDER)
    await recordAttempt(FOLDER, attempt('a'))
    await syncClassroom(FOLDER, { force: true })
    const writes = drive.requests.filter((r) => r.method !== 'GET')
    // One for joining the class, one for the attempt.
    expect(writes.map((r) => r.url.pathname)).toEqual(
      Array(2).fill(`/upload/drive/v3/files/${PROGRESS}`),
    )
    expect(writes[0]!.headers['Content-Type']).toBe('text/plain; charset=UTF-8')
  })

  it('never overwrites a progress ID that points at another file', async () => {
    drive.edit<RegistryIndex>('REGISTRY', (r) => (r.logs.learner_progress_file_id = LESSON))
    const before = drive.files.get(LESSON)
    const classroom = await addClassroom(FOLDER)
    await recordAttempt(FOLDER, attempt('a'))
    await expect(syncLearnerProgress(FOLDER)).rejects.toThrow('learner_progress.json is not valid')
    expect(classroom.problems[0]!.issues[0]!.path).toBe('file_type')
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
    await addClassroom(FOLDER)
    expect(learner(ME)).toMatchObject({ name: 'Lan', notify: true, role: 'owner' })
  })

  it('registers once, then only refreshes a stale record', async () => {
    await signIn()
    await addClassroom(FOLDER)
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
    await addClassroom(FOLDER)
    await syncLearnerProgress(FOLDER, [{ kind: 'attempt', attempt: attempt('an-1') }])
    await newDevice()
    drive.ownedByMe = false
    await signInAs('binh@example.com', 'Bình')
    await addClassroom(FOLDER)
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
    await addClassroom(FOLDER)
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
    await addClassroom(FOLDER)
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
    await addClassroom(FOLDER)
    await syncLearnerProgress(FOLDER, [{ kind: 'learner', learner: { email: ME, notify: false } }])
    expect(learner(ME)).toMatchObject({ notify: false, name: 'Lan' })
    await syncLearnerProgress(FOLDER, [{ kind: 'attempt', attempt: attempt('a') }])
    await newDevice()
    drive.edit<LearnerProgress>(PROGRESS, (p) => {
      p.registered_learners!.find((l) => l.email === ME)!.last_active_at = '2020-01-01T00:00:00Z'
    })
    await signInAs(ME, 'New name')
    await addClassroom(FOLDER)
    expect(learner(ME)).toMatchObject({ notify: false, name: 'New name' })
  })

  it('stores a switch made offline and sends it later', async () => {
    await signIn()
    await addClassroom(FOLDER)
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
    await addClassroom(FOLDER)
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
    expect((await addClassroom(FOLDER)).readOnly).toBe(true)
    await recordAttempt(FOLDER, attempt('a'))
    expect(await drive.during(() => syncLearnerProgress(FOLDER))).toEqual([])
    const { summary } = await getProgress(FOLDER)
    expect(summary).toMatchObject({ total_sessions_completed: 0, total_exercises_attempted: 1 })
  })

  it('switches on a denied write, then uploads once access is granted', async () => {
    await addClassroom(FOLDER)
    await recordAttempt(FOLDER, attempt('a'))
    drive.canEdit = false
    expect(await syncLearnerProgress(FOLDER)).toBe('local_only')
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ readOnly: true })
    expect((await getProgress(FOLDER)).summary.total_exercises_attempted).toBe(2)

    drive.canEdit = true
    expect((await syncClassroom(FOLDER, { force: true })).readOnly).toBe(false)
    expect(drive.json<LearnerProgress>(PROGRESS).exercise_attempts).toHaveLength(2)
  })

  it('does not switch on a 403 unrelated to file permissions', async () => {
    await addClassroom(FOLDER)
    await recordAttempt(FOLDER, attempt('a'))
    drive.intercept = (_, method) => (method === 'PATCH' ? fail(403, 'accessNotConfigured') : undefined)
    await expect(syncLearnerProgress(FOLDER)).rejects.toMatchObject({ code: 'forbidden' })
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ readOnly: false })
  })
})

describe('public folder', () => {
  beforeEach(() => vi.stubEnv('VITE_GOOGLE_API_KEY', 'KEY'))

  it('works without sign-in and never touches the owner progress file', async () => {
    drive.isPublic = true
    const classroom = await addClassroom(FOLDER)
    expect(classroom).toMatchObject({ mode: 'public', readOnly: true, problems: [] })
    expect(drive.requests.every((r) => r.url.searchParams.get('key') === 'KEY')).toBe(true)
    expect(drive.requests.some((r) => r.url.pathname.includes(PROGRESS))).toBe(false)
    expect((await getProgress(FOLDER)).summary.total_sessions_completed).toBe(0)
  })

  it('stays independent of sign-in for viewers', async () => {
    drive.isPublic = true
    drive.canEdit = false
    await signIn()
    expect((await addClassroom(FOLDER)).mode).toBe('public')
  })

  it('uploads local progress once an editor connects Google', async () => {
    drive.isPublic = true
    await addClassroom(FOLDER)
    await recordAttempt(FOLDER, attempt('a'))
    await signIn()
    const upgraded = await addClassroom(FOLDER, 'google')
    expect(upgraded).toMatchObject({ mode: 'google', readOnly: false })
    expect(drive.json<LearnerProgress>(PROGRESS).exercise_attempts).toHaveLength(2)
    expect(await db.pendingProgressOps.count()).toBe(0)
  })

  it('asks for sign-in when the folder is private', async () => {
    await expect(addClassroom(FOLDER)).rejects.toMatchObject({ code: 'auth_required' })
    expect(await db.classrooms.count()).toBe(0)
  })
})

describe('shared Client ID, which reaches only chosen files', () => {
  const recorded = () => drive.json<LearnerProgress>(PROGRESS).exercise_attempts.map((a) => a.attempt_id)
  const choose = () =>
    vi.mocked(pickFile).mockImplementation((id) => {
      drive.picked.add(id)
      return Promise.resolve(true)
    })

  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_API_KEY', 'KEY')
    setGoogleClientIdOverride('')
    drive.isPublic = true
    vi.mocked(pickFile).mockReset().mockResolvedValue(false)
  })

  it('never asks for the whole Drive', async () => {
    const init = vi.spyOn(google.accounts.oauth2, 'initTokenClient')
    await signIn()
    const scopes = init.mock.calls[0]![0].scope.split(' ')
    expect(scopes).toContain('https://www.googleapis.com/auth/drive.file')
    expect(scopes).not.toContain('https://www.googleapis.com/auth/drive')
  })

  it('reads with the key and writes with the account once the file is chosen', async () => {
    await signIn()
    expect(await addClassroom(FOLDER)).toMatchObject({ mode: 'public', readOnly: true })
    await recordAttempt(FOLDER, attempt('early'))
    choose()
    expect(await linkProgress(FOLDER)).toBe(true)
    expect(recorded()).toContain('early')
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ mode: 'public', readOnly: false, learnerEmail: ME })

    drive.requests = []
    await recordAttempt(FOLDER, attempt('later'))
    await syncClassroom(FOLDER, { force: true })
    expect(recorded()).toContain('later')
    for (const { url, headers } of drive.requests) {
      expect(Boolean(headers.Authorization)).toBe(url.pathname.includes(PROGRESS))
    }
  })

  it('does not ask again on another device', async () => {
    drive.picked.add(PROGRESS)
    await signIn()
    expect((await addClassroom(FOLDER)).readOnly).toBe(false)
    expect(pickFile).not.toHaveBeenCalled()
  })

  it('keeps progress here when the window is closed or the file is view-only', async () => {
    await signIn()
    await addClassroom(FOLDER)
    await recordAttempt(FOLDER, attempt('a'))
    await expect(linkProgress(FOLDER)).rejects.toMatchObject({ reason: 'file_not_picked' })
    choose()
    drive.canEdit = false
    expect(await linkProgress(FOLDER)).toBe(false)
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ readOnly: true })
    expect(await db.pendingProgressOps.count()).toBe(1)
  })

  it('keeps reading lessons after the session expired, and the link too', async () => {
    drive.picked.add(PROGRESS)
    await signIn()
    await addClassroom(FOLDER)
    forgetAccessToken()
    await recordAttempt(FOLDER, attempt('a'))
    const synced = await syncClassroom(FOLDER, { force: true })
    expect(synced).toMatchObject({ readOnly: false, problems: [] })
    expect(await db.pendingProgressOps.count()).toBe(1)
    await signIn()
    await flushAllProgress()
    expect(recorded()).toContain('a')
  })

  it('goes back to this device when another account has not linked the file', async () => {
    drive.picked.add(PROGRESS)
    await signIn()
    await addClassroom(FOLDER)
    drive.picked.clear()
    await recordAttempt(FOLDER, attempt('a'))
    expect(await syncLearnerProgress(FOLDER)).toBe('local_only')
    expect(await db.pendingProgressOps.count()).toBe(1)
  })

  it('takes over a classroom added with full access', async () => {
    setGoogleClientIdOverride('own-client')
    await signIn()
    await addClassroom(FOLDER)
    setGoogleClientIdOverride('')
    await signIn()
    expect(await syncClassroom(FOLDER)).toMatchObject({ mode: 'public', learnerEmail: ME })
    drive.isPublic = false
    await expect(addClassroom('another_folder_0123456789')).rejects.toMatchObject({ code: 'private_folder' })
  })

  it('lets the owner choose the manifest to manage notifications', async () => {
    await signIn()
    await addClassroom(FOLDER)
    expect(await openNotificationSettings(FOLDER)).toBe(false)
    choose()
    expect(await linkManifest(FOLDER)).toBe(true)
    await updateNotificationConfig(FOLDER, (c) => ({ ...c, app_url: 'https://app.test' }))
    expect(drive.json<ProjectManifest>(MANIFEST).notification_config.app_url).toBe('https://app.test')
  })
})

describe('private classroom with the shared Client ID', () => {
  const LINK = `https://drive.google.com/drive/folders/${FOLDER}`
  /** Chooses the offered files, except those listed. */
  const chooseAllBut = (...skipped: string[]) =>
    vi.mocked(pickFiles).mockImplementation((ids) => {
      const chosen = ids.filter((id) => !skipped.includes(id))
      chosen.forEach((id) => drive.picked.add(id))
      return Promise.resolve(chosen)
    })

  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_API_KEY', 'KEY')
    setGoogleClientIdOverride('')
    // The fixture folder has no pipeline_config.json, which would stay locked.
    drive.files.set('DEMO_PIPE_EN', readFileSync('fixtures/demo_english/pipeline_config.json', 'utf8'))
    vi.mocked(pickFiles).mockReset()
    vi.mocked(pickRegistry).mockReset().mockImplementation(() => {
      drive.picked.add('REGISTRY')
      return Promise.resolve('REGISTRY')
    })
    chooseAllBut()
  })

  it('asks to sign in first, then to choose files', async () => {
    await expect(addClassroom(LINK)).rejects.toMatchObject({ code: 'auth_required' })
    await signIn()
    await expect(addClassroom(LINK)).rejects.toMatchObject({ code: 'private_folder' })
    expect(await db.classrooms.count()).toBe(0)
  })

  it('opens the chosen files and syncs progress both ways without the API key', async () => {
    await signIn()
    drive.requests = []
    expect(await openPrivateFolder(LINK)).toMatchObject({
      id: FOLDER,
      mode: 'google',
      readOnly: false,
      problems: [],
      locked: [],
    })
    expect(vi.mocked(pickFiles).mock.calls).toHaveLength(1)
    expect(vi.mocked(pickFiles).mock.calls[0]![0]).toHaveLength(9)
    expect(drive.requests.every((r) => r.headers.Authorization === 'Bearer FILE')).toBe(true)
    await recordAttempt(FOLDER, attempt('mine'))
    expect(await syncLearnerProgress(FOLDER)).toBe('synced')
    const saved = drive.json<LearnerProgress>(PROGRESS)
    expect(saved.exercise_attempts.map((a) => a.attempt_id)).toContain('mine')
    expect(saved.registered_learners!.map((l) => l.email)).toContain('demo.learner@example.com')
    expect(await drive.during(() => syncClassroom(FOLDER))).toEqual(['GET /REGISTRY/export'])
  })

  it('asks once for a new lesson, also one of another week', async () => {
    await signIn()
    await openPrivateFolder(LINK)
    drive.files.set('NEW_LESSON', drive.files.get(LESSON)!)
    drive.edit<{ lesson_id: string }>('NEW_LESSON', (l) => (l.lesson_id = 'W01_S02'))
    drive.edit<RegistryIndex>('REGISTRY', (r) => {
      r.revision++
      r.current_week = 5
      r.weeks[0]!.lessons.push({
        lesson_id: 'W01_S02',
        session_number: 2,
        title: 'New',
        file_id: 'NEW_LESSON',
        status: 'published',
      })
    })
    const locked = [{ fileId: 'NEW_LESSON', filename: 'W01_S02_lesson.json' }]
    expect(await syncClassroom(FOLDER)).toMatchObject({ problems: [], locked })
    // Closing the window changes nothing.
    vi.mocked(pickFiles).mockResolvedValueOnce([])
    await allowNewFiles(FOLDER)
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ locked })

    await allowNewFiles(FOLDER)
    expect(vi.mocked(pickFiles).mock.lastCall).toEqual([['NEW_LESSON']])
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ problems: [], locked: [] })
    expect(await getCachedFiles(FOLDER, 'lesson')).toHaveLength(2)
  })

  it('keeps track of skipped files, including progress', async () => {
    await signIn()
    chooseAllBut(PROGRESS, LESSON)
    const classroom = await openPrivateFolder(LINK)
    expect(classroom.readOnly).toBe(true)
    expect(classroom.locked!.map((f) => f.fileId).sort()).toEqual([LESSON, PROGRESS].sort())
    await recordAttempt(FOLDER, attempt('early'))
    chooseAllBut()
    await allowNewFiles(FOLDER)
    expect(await db.classrooms.get(FOLDER)).toMatchObject({ readOnly: false, locked: [] })
    expect(drive.json<LearnerProgress>(PROGRESS).exercise_attempts).toHaveLength(2)
  })

  it('needs the manifest, and does not ask for the registry twice', async () => {
    await signIn()
    chooseAllBut(MANIFEST)
    await expect(openPrivateFolder(LINK)).rejects.toMatchObject({ reason: 'files_not_picked' })
    expect(await db.classrooms.count()).toBe(0)
    chooseAllBut()
    await openPrivateFolder(LINK)
    expect(vi.mocked(pickFiles).mock.lastCall).toEqual([[MANIFEST]])
    expect(pickRegistry).toHaveBeenCalledTimes(1)
  })

  it('refuses a registry from another folder', async () => {
    await signIn()
    drive.parents = ['other_folder']
    await expect(openPrivateFolder(LINK)).rejects.toMatchObject({ reason: 'wrong_folder' })
  })

  it('asks another account to choose again and keeps what is on this device', async () => {
    await signIn()
    await openPrivateFolder(LINK)
    drive.picked.clear()
    await expect(syncClassroom(FOLDER)).rejects.toMatchObject({ code: 'private_folder' })
    expect(await getCachedFiles(FOLDER, 'lesson')).toHaveLength(1)
    expect(await openPrivateFolder(FOLDER)).toMatchObject({ readOnly: false, locked: [] })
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
