import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, vi } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import { startFakeGoogle } from '../dev/fakeGoogle.mjs'
import type { Env } from '../src/env'
import worker from '../src/index'

/** A Worker with an empty local database and a fake Google. Each test file gets its own. */

export const ORIGIN = 'http://localhost:8787'
const CLIENT_ID = '123456-test.apps.googleusercontent.com'

export let google: Awaited<ReturnType<typeof startFakeGoogle>>
let platform: Awaited<ReturnType<typeof getPlatformProxy<Env>>>
export let env: Env
export let cookies: Map<string, string>

beforeAll(async () => {
  google = await startFakeGoogle({ clientId: CLIENT_ID })
  platform = await getPlatformProxy<Env>({
    configPath: fileURLToPath(new URL('../wrangler.jsonc', import.meta.url)),
    persist: false,
  })
  env = {
    DB: platform.env.DB,
    APP_ORIGIN: ORIGIN,
    GOOGLE_CLIENT_ID: CLIENT_ID,
    GOOGLE_API_KEY: 'key',
    GOOGLE_CLIENT_SECRET: 'test-secret',
    TOKEN_ENC_KEY: Buffer.alloc(32, 7).toString('base64'),
    OWNER_EMAILS: 'Owner@example.com, second@example.com',
    GOOGLE_FAKE_ORIGIN: google.origin,
  }
  const folder = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(folder)) {
    const sql = readFileSync(new URL(file, folder), 'utf8').replace(/--.*$/gm, '')
    for (const statement of sql.split(';')) if (statement.trim()) await env.DB.prepare(statement).run()
  }
}, 60_000)

afterAll(async () => {
  await platform.dispose()
  await google.close()
})

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM users').run()
  google.state.files.clear()
  google.state.refreshTokens.clear()
  google.state.calls.length = 0
  Object.assign(google.state, { email: 'owner@example.com', sub: 'sub-owner', name: 'Chủ lớp', failOnce: null })
  google.state.scope = 'openid https://www.googleapis.com/auth/drive.file'
  cookies = new Map()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

/** Goes on as another browser, or as the one that had these cookies. */
export const actAs = (next = new Map<string, string>()) => {
  cookies = next
}

/** How often `work` calls D1. A batch is one call, however many statements it has. */
export async function countD1Calls(work: () => Promise<unknown>): Promise<number> {
  const db = env.DB
  const originals = new WeakMap<object, D1PreparedStatement>()
  let calls = 0
  const watch = (statement: D1PreparedStatement): D1PreparedStatement => {
    const watched = {
      bind: (...values: unknown[]) => watch(statement.bind(...values)),
      run: () => (calls++, statement.run()),
      all: () => (calls++, statement.all()),
      first: () => (calls++, statement.first()),
    } as unknown as D1PreparedStatement
    originals.set(watched, statement)
    return watched
  }
  env.DB = {
    prepare: (sql: string) => watch(db.prepare(sql)),
    batch: (list: D1PreparedStatement[]) => (calls++, db.batch(list.map((s) => originals.get(s)!))),
  } as unknown as D1Database
  try {
    await work()
    return calls
  } finally {
    env.DB = db
  }
}

export async function send(method: string, path: string, { body, origin = ORIGIN, headers }: { body?: unknown; origin?: string; headers?: Record<string, string> } = {}) {
  const request = new Request(new URL(path, ORIGIN), {
    method,
    headers: { ...headers, Origin: origin, Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Node's Request stands in for the Workers one
  const response: Response = (await worker.fetch(request as any, env)) as any
  for (const header of response.headers.getSetCookie()) {
    const [name, value] = header.split(';')[0]!.split('=') as [string, string]
    if (value) cookies.set(name, value)
    else cookies.delete(name)
  }
  return response
}

/** Goes through Google like a browser would and returns where the person ends up. */
export const connect = () => throughGoogle('/api/drive/connect')

/** Signs in as someone else, in their own browser. They need not own classes. */
export async function signInAs(name: string, invite = '') {
  actAs()
  Object.assign(google.state, { email: `${name}@example.com`, sub: `sub-${name}`, name })
  await throughGoogle(`/api/auth/login?join=${invite}`)
  return cookies
}

async function throughGoogle(path: string) {
  const start = await send('GET', path)
  const consent = await fetch(start.headers.get('Location')!, { redirect: 'manual' })
  return (await send('GET', consent.headers.get('Location')!)).headers.get('Location')
}

export const makeAllDue = () =>
  env.DB.prepare(`UPDATE classes SET next_run_at = '', last_scan_at = NULL`).run()

export async function cron({ makeDue = true } = {}) {
  if (makeDue) await makeAllDue()
  const waits: Promise<unknown>[] = []
  const ctx = { waitUntil: (work: Promise<unknown>) => waits.push(work) }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- only waitUntil is used
  worker.scheduled({} as any, env, ctx as any)
  await Promise.all(waits)
}

export const planText = readFileSync(
  new URL('../../docs/gemini/thu-nghiem/course_plan.json', import.meta.url),
  'utf8',
)

export interface Summary {
  class_id: string
  status: string
  files: number
  created: number
  last_error: string | null
  folder_id: string | null
  plan_issues: { path: string; message: string }[]
}
export interface Preview {
  ok: boolean
  modified_time: string
  files: number
  issues: { path: string }[]
}

const DOC = 'application/vnd.google-apps.document'
const FOLDER = 'application/vnd.google-apps.folder'
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests change plans freely
export const planWith = (change: (plan: any) => void) => {
  const plan = JSON.parse(planText)
  change(plan)
  return JSON.stringify(plan)
}
export const addFolder = (extra: object = {}) =>
  google.add({ name: 'Practical English B1 - Learning OS', mimeType: FOLDER, ...extra }).id
/** A course plan in a folder of its own, as Gemini or a person leaves it. */
export const addPlan = (text = planText, folderId = addFolder()) =>
  google.add({ name: 'course_plan.json', mimeType: DOC, parents: [folderId] }, text).id
export const folderOf = (fileId: string): string => google.state.files.get(fileId)!.parents[0]
export const preview = async (fileId: string, folderId = folderOf(fileId)): Promise<Preview> =>
  (await send('POST', '/api/classes/preview', { body: { folderId, fileId } })).json()
export const create = async (fileId: string) => {
  const { modified_time: modifiedTime } = await preview(fileId)
  return send('POST', '/api/classes', { body: { folderId: folderOf(fileId), fileId, modifiedTime } })
}
export const newClass = async (text?: string) =>
  ((await (await create(addPlan(text))).json()) as Summary).class_id
export const provision = async (id: string): Promise<Summary> =>
  (await send('POST', `/api/classes/${id}/provision`)).json()
export const provisionAll = async (id: string) => {
  for (let i = 0; i < 100; i++) {
    const summary = await provision(id)
    if (summary.status !== 'provisioning') return summary
  }
  throw new Error('Never finished')
}
export const classes = async () =>
  ((await (await send('GET', '/api/me')).json()) as { classes: Summary[] }).classes
