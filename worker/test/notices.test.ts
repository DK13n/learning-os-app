import { beforeEach, expect, it } from 'vitest'
import { id, lesson, openClass, settle, week, write } from './openClass'
import { actAs, cookies, env, send, signInAs } from './harness'

let owner: Map<string, string>
let an: Map<string, string>
let binh: Map<string, string>
let code: string

const api = (method: string, path: string, body?: unknown) =>
  send(method, `/api/classes/${id}${path}`, { body })
interface Bell {
  items: { notice_id: string; kind: string; body: string; lesson_id: string | null; created_at: string }[]
  read_at: string
  muted: string[]
}
const bell = async (): Promise<Bell> => (await send('GET', '/api/notices')).json()
const messages = async () => (await bell()).items.filter((i) => i.kind === 'message').map((i) => i.body)
const members = async (): Promise<{ user_id: string; email: string; bell: boolean }[]> =>
  (await api('GET', '/members')).json()
const idOf = async (name: string) =>
  (await members()).find((m) => m.email === `${name}@example.com`)!.user_id
const joinAs = async (name: string) => {
  const jar = await signInAs(name, code)
  await send('POST', `/api/invites/${code}/join`)
  return jar
}
const message = (n: number, change: object = {}) => ({ notice_id: `message-${n}`, body: `Tin ${n}`, ...change })

beforeEach(async () => {
  actAs()
  await openClass()
  owner = cookies
  const { url } = (await (await api('POST', '/invites')).json()) as { url: string }
  code = new URL(url).searchParams.get('join')!
  an = await joinAs('an')
  binh = await joinAs('binh')
  actAs(owner)
}, 60_000)

it('tells the owner who joined, and nobody else', async () => {
  expect((await bell()).items.map((i) => [i.kind, i.body]).sort()).toEqual([
    ['join', 'an (an@example.com)'],
    ['join', 'binh (binh@example.com)'],
  ])
  actAs(an)
  expect((await bell()).items).toEqual([])
  await api('DELETE', '/members/me')
  actAs(owner)
  expect((await bell()).items).toHaveLength(1)
})

it('sends a message to everyone or to some, once, and takes it back', async () => {
  const sent = await api('POST', '/notices', message(1))
  expect([sent.status, await sent.json()]).toEqual([201, { recipients: 2 }])
  await api('POST', '/notices', message(1))
  await api('POST', '/notices', message(2, { user_ids: [await idOf('an')] }))
  actAs(an)
  expect((await messages()).sort()).toEqual(['Tin 1', 'Tin 2'])
  actAs(binh)
  expect(await messages()).toEqual(['Tin 1'])
  actAs(owner)
  expect(await (await api('GET', '/notices')).json()).toHaveLength(2)
  expect((await api('DELETE', '/notices/message-1')).status).toBe(204)
  actAs(binh)
  expect(await messages()).toEqual([])
})

it('leaves it to the learner whether they get anything', async () => {
  actAs(an)
  expect((await api('PATCH', '/members/me', { bell: false })).status).toBe(204)
  expect((await bell()).muted).toEqual([id])
  actAs(owner)
  expect((await members()).map((m) => m.bell)).toEqual([true, false, true])
  const refused = await api('POST', '/notices', message(1, { user_ids: [await idOf('an')] }))
  expect(refused.status).toBe(409)
  expect(await (await api('POST', '/notices', message(2))).json()).toEqual({ recipients: 1 })
  actAs(an)
  await api('PATCH', '/members/me', { bell: true })
  expect(await messages()).toEqual([])
  expect((await api('PATCH', '/members/me', {})).status).toBe(400)
})

it('announces a lesson once, and only to those who were there', async () => {
  await write('plan:1', week())
  await write('lesson:W01_S01', lesson())
  await settle()
  await write('lesson:W01_S01', lesson((file) => (file.title = 'Tên khác')))
  await settle()
  actAs(an)
  expect((await bell()).items).toMatchObject([{ kind: 'lesson', lesson_id: 'W01_S01' }])
  await joinAs('chi')
  expect((await bell()).items).toEqual([])
}, 60_000)

it('counts waiting feedback for the owner until it is reviewed', async () => {
  actAs(an)
  await api('POST', '/feedback', { feedback_id: 'feedback-1', scope: 'class', categories: ['liked'] })
  actAs(owner)
  expect((await bell()).items.find((i) => i.kind === 'feedback')?.body).toBe('1')
  await api('PATCH', '/feedback', { feedback_ids: ['feedback-1'], review_status: 'approved' })
  expect((await bell()).items.some((i) => i.kind === 'feedback')).toBe(false)
})

it('remembers what was seen, never going back or ahead of now', async () => {
  const [newest] = (await bell()).items
  await send('POST', '/api/notices/read', { body: { until: newest!.created_at } })
  await send('POST', '/api/notices/read', { body: { until: '2020-01-01T00:00:00.000Z' } })
  expect((await bell()).read_at).toBe(newest!.created_at)
  await send('POST', '/api/notices/read', { body: { until: '2999-01-01T00:00:00.000Z' } })
  expect(Date.parse((await bell()).read_at)).toBeLessThanOrEqual(Date.now())
  expect((await send('POST', '/api/notices/read', { body: {} })).status).toBe(400)
})

it('lets nobody but the owner send, and only so many a day', async () => {
  actAs(an)
  for (const [method, path] of [['GET', '/notices'], ['POST', '/notices'], ['DELETE', '/notices/message-1']]) {
    expect((await api(method!, path!, method === 'POST' ? message(1) : undefined)).status).toBe(403)
  }
  actAs()
  expect((await send('GET', '/api/notices')).status).toBe(401)
  actAs(owner)
  expect((await api('POST', '/notices', message(1, { body: '  ' }))).status).toBe(400)
  for (let n = 0; n < 20; n++) await api('POST', '/notices', message(n))
  expect((await api('POST', '/notices', message(20))).status).toBe(429)
  expect(await env.DB.prepare('SELECT count(*) AS n FROM notices').first('n')).toBe(20)
})
