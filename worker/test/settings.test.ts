import { beforeEach, expect, it } from 'vitest'
import { actAs, cookies, cron, env, google, newClass, send, signInAs } from './harness'
import { id, openClass, readDoc, scanNow, settle, slot, week, write } from './openClass'

const patch = (body: unknown, classId = id) => send('PATCH', `/api/classes/${classId}`, { body })
const settings = async () => (await send('GET', `/api/classes/${id}/settings`)).json()
const alerts = {
  enabled: false,
  recipient_emails: ['owner@example.com', 'co-teacher@example.com'],
  excluded_emails: ['an@example.com'],
  app_url: 'https://learn.example.com',
}

beforeEach(async () => {
  actAs()
  await openClass()
}, 60_000)

it('writes notification settings to the manifest and keeps what else is in there', async () => {
  const before = await readDoc('manifest')
  expect(await settings()).toMatchObject({
    paused: false,
    notification_config: { enabled: true, recipient_emails: ['owner@example.com'] },
  })
  expect((await patch({ notification_config: { ...before.notification_config, ...alerts } })).status).toBe(204)
  await settle()
  const after = await readDoc('manifest')
  expect(after.notification_config).toEqual({ ...before.notification_config, ...alerts })
  expect(after.folder_ids).toEqual(before.folder_ids)
  expect(await settings()).toMatchObject({ notification_config: alerts })
})

it('leaves Drive alone while paused, and catches up afterwards', async () => {
  expect((await patch({ paused: true })).status).toBe(204)
  await write('plan:1', week())
  google.state.calls.length = 0
  await cron()
  expect(google.state.calls).toEqual([])
  expect((await scanNow()).status).toBe(409)
  // Learners go on.
  expect((await send('GET', `/api/classes/${id}/registry`)).status).toBe(200)

  await patch({ paused: false })
  await settle()
  expect((await slot('plan:1')).status).not.toBe('empty')
})

it('is not lost to a run that is just ending', async () => {
  await env.DB.prepare(`UPDATE classes SET lock_until = '9999'`).run()
  expect((await patch({ paused: true })).status).toBe(409)
  expect((await patch({ notification_config: alerts })).status).toBe(409)
})

it('cannot pause a class that is still being created', async () => {
  await send('DELETE', `/api/classes/${id}`)
  expect((await patch({ paused: true }, await newClass())).status).toBe(409)
})

it('refuses bad values and everyone but the owner', async () => {
  const bad = [
    { paused: 'yes' },
    { notification_config: { ...alerts, recipient_emails: ['nobody'] } },
    { notification_config: { ...alerts, app_url: 'javascript:alert(1)' } },
  ]
  for (const body of bad) expect((await patch(body)).status).toBe(400)
  const { url } = (await (await send('POST', `/api/classes/${id}/invites`)).json()) as { url: string }
  const code = new URL(url).searchParams.get('join')!
  await signInAs('an', code)
  await send('POST', `/api/invites/${code}/join`)
  expect((await patch({ paused: true })).status).toBe(403)
  expect((await send('GET', `/api/classes/${id}/settings`)).status).toBe(403)
  expect(cookies.size).toBeGreaterThan(0)
})
