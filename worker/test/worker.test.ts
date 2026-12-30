import { describe, expect, it } from 'vitest'
import { classes, connect, cookies, cron, env, google, newClass, ORIGIN, provision, provisionAll, send } from './harness'

describe('connecting Drive', () => {
  it('signs the owner in and stores the refresh token encrypted', async () => {
    expect(await connect()).toBe(`${ORIGIN}/owner/`)
    expect(await (await send('GET', '/api/me')).json()).toMatchObject({
      email: 'owner@example.com',
      name: 'Chủ lớp',
    })

    const tables = await Promise.all(
      ['users', 'sessions', 'drive_connections'].map((t) => env.DB.prepare(`SELECT * FROM ${t}`).all()),
    )
    const stored = JSON.stringify(tables.map((t) => t.results))
    expect(stored).not.toContain([...google.state.refreshTokens][0])
    expect(stored).not.toContain('access-')
    expect(stored).not.toContain(cookies.get('los_session'))
  })

  it('asks only for drive.file and for a refresh token', async () => {
    const url = new URL((await send('GET', '/api/drive/connect')).headers.get('Location')!)
    expect(url.searchParams.get('scope')).toBe('openid email profile https://www.googleapis.com/auth/drive.file')
    expect(url.searchParams.get('access_type')).toBe('offline')
  })

  it('refuses accounts outside the list', async () => {
    google.state.email = 'stranger@example.com'
    expect(await connect()).toBe(`${ORIGIN}/owner/?error=not_allowed`)
    expect((await send('GET', '/api/me')).status).toBe(401)
  })

  it('refuses when Drive was unticked', async () => {
    google.state.scope = 'openid'
    expect(await connect()).toBe(`${ORIGIN}/owner/?error=drive_not_granted`)
  })

  it('tells a wrong client secret from other failures', async () => {
    const secret = env.GOOGLE_CLIENT_SECRET
    env.GOOGLE_CLIENT_SECRET = 'old-secret'
    expect(await connect()).toBe(`${ORIGIN}/owner/?error=wrong_secret`)
    env.GOOGLE_CLIENT_SECRET = secret
  })

  it('refuses an answer meant for another browser', async () => {
    const start = await send('GET', '/api/drive/connect')
    const consent = await fetch(start.headers.get('Location')!, { redirect: 'manual' })
    cookies.clear()
    const end = await send('GET', consent.headers.get('Location')!)
    expect(end.headers.get('Location')).toBe(`${ORIGIN}/?error=state_mismatch`)
    expect(google.state.calls).not.toContain('POST /token')
  })

  it('refuses changes that come from another site or without a session', async () => {
    await connect()
    const id = await newClass()
    const path = `/api/classes/${id}/provision`
    expect((await send('POST', path, { origin: 'https://evil.example' })).status).toBe(403)
    cookies.clear()
    expect((await send('POST', path)).status).toBe(401)
    // The plan and its folder.
    expect(google.state.files.size).toBe(2)
  })

  it('forgets everything and tells Google when disconnecting', async () => {
    await connect()
    await provision(await newClass())
    const files = google.state.files.size
    expect(await (await send('DELETE', '/api/drive/connect')).json()).toEqual({ revoked: true })
    expect(google.state.refreshTokens.size).toBe(0)
    expect(await env.DB.prepare('SELECT count(*) AS n FROM drive_connections').first('n')).toBe(0)
    expect(google.state.files.size).toBe(files)
  })

  it('ends the session when logging out, but keeps reading Drive', async () => {
    await connect()
    const session = cookies.get('los_session')!
    await send('POST', '/api/auth/logout')
    cookies.set('los_session', session)
    expect((await send('GET', '/api/me')).status).toBe(401)
    expect(google.state.refreshTokens.size).toBe(1)
  })
})

describe('the saved access token', () => {
  it('is replaced only when it is no longer good', async () => {
    await connect()
    await provisionAll(await newClass())
    const renewals = () => google.state.calls.filter((call) => call === 'POST /token').length
    const before = renewals()
    await cron()
    await cron()
    expect(renewals()).toBe(before)

    await env.DB.prepare('UPDATE drive_connections SET access_expires_at = ?')
      .bind(new Date(Date.now() + 60_000).toISOString())
      .run()
    await cron()
    expect(renewals()).toBe(before + 1)

    google.state.failOnce = { path: '/files', status: 401 }
    await cron()
    expect(renewals()).toBe(before + 2)
    expect((await classes())[0]!.last_error).toBeNull()
  })
})
