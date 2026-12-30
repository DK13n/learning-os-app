import { beforeEach, describe, expect, it } from 'vitest'
import { classes, connect, countD1Calls, cron, env, google, makeAllDue } from './harness'
import { lesson, map, openClass, planId, published, scanNow, settle, slot, week, write } from './openClass'

beforeEach(openClass)

describe('scanning', () => {
  it('waits while a file may still be being written, then does not wait 15 minutes more', async () => {
    await write('plan:1', week())
    await write('lesson:W01_S01', lesson(), new Date())
    await cron()
    await cron()
    expect((await map()).next.weekly_plan).toBe('plan:2')
    expect((await slot('lesson:W01_S01')).status).toBe('empty')
    const next = (await env.DB.prepare('SELECT next_run_at FROM classes').first('next_run_at')) as string
    expect(Date.parse(next) - Date.now()).toBeLessThan(60_000)
  })

  it('leaves everything alone when nothing changed', async () => {
    google.state.calls.length = 0
    await cron()
    expect(google.state.calls.sort()).toEqual([
      'GET /drive/v3/files',
      `GET /drive/v3/files/${planId}`,
    ])
    const next = (await env.DB.prepare('SELECT next_run_at FROM classes').first('next_run_at')) as string
    expect(Date.parse(next) - Date.now()).toBeGreaterThan(14 * 60_000)
  })

  it('calls the database twice in every kind of run', async () => {
    await write('lesson:W01_S01', lesson())
    for (let i = 0; i < 3; i++) {
      await makeAllDue()
      expect(await countD1Calls(() => cron({ makeDue: false }))).toBe(2)
    }
    expect((await map()).next.lesson).toBe('lesson:W01_S02')
    expect(await countD1Calls(() => cron({ makeDue: false }))).toBe(1)
  })

  it('looks for changes at the next run when the owner asks, once a minute', async () => {
    // A write map that is due must not use up the run.
    await env.DB.prepare(
      `UPDATE classes SET last_scan_at = NULL, map_dirty = 1, next_run_at = '9'`,
    ).run()
    await write('lesson:W01_S01', lesson())
    google.state.calls.length = 0
    const answer = await scanNow()
    expect(answer.status).toBe(200)
    expect(await answer.json()).toMatchObject({ is_syncing: true })
    expect(google.state.calls).toEqual([])
    await cron({ makeDue: false })
    expect((await slot('lesson:W01_S01')).status).toBe('published')
    expect((await scanNow()).status).toBe(429)
    expect((await classes())[0]!.last_error).toBeNull()
  })

  it('runs one scan at a time for a class', async () => {
    await write('lesson:W01_S01', lesson())
    await env.DB.prepare('UPDATE classes SET scan_pending = 1').run()
    await makeAllDue()
    google.state.calls.length = 0
    await Promise.all([cron({ makeDue: false }), cron({ makeDue: false })])
    expect(google.state.calls.filter((call) => call.endsWith('/export'))).toHaveLength(1)
    await env.DB.prepare(`UPDATE classes SET lock_until = '9', last_scan_at = NULL`).run()
    expect((await scanNow()).status).toBe(409)
  })

  it('keeps the published version of a file in the trash', async () => {
    await write('lesson:W01_S01', lesson())
    await settle()
    const file = google.state.files.get((await slot('lesson:W01_S01')).file_id)!
    file.trashed = true
    await settle()
    expect((await slot('lesson:W01_S01')).status).toBe('missing')
    expect(await published('lesson:W01_S01')).not.toBeNull()
    file.trashed = false
    await settle()
    expect((await slot('lesson:W01_S01')).status).toBe('published')
  })

  it('reads another file when Drive does not hand over the first', async () => {
    await write('plan:1', week())
    await write('lesson:W01_S01', lesson())
    google.state.failOnce = { path: '/export', status: 503 }
    await cron()
    expect((await classes())[0]!.last_error).toBe('Google 503 backendError')
    expect((await slot('lesson:W01_S01')).status).toBe('published')
    await cron()
    await settle()
    expect((await slot('plan:1')).status).toBe('published')
    expect((await classes())[0]!.last_error).toBeNull()
  })

  it('gives up on a file that keeps stopping its run', async () => {
    await write('lesson:W01_S01', lesson())
    await env.DB.prepare('UPDATE classes SET unfinished_runs = 3').run()
    await cron()
    expect((await slot('lesson:W01_S01')).errors[0]!.message).toContain('quá lớn')
    await write('lesson:W01_S01', lesson())
    await settle()
    expect((await slot('lesson:W01_S01')).status).toBe('published')
  })

  it('goes on after the owner reconnects Drive', async () => {
    await write('lesson:W01_S01', lesson())
    google.state.refreshTokens.clear()
    await cron()
    expect((await classes())[0]!.last_error).toBe('reconnect_required')
    await connect()
    await settle()
    expect((await slot('lesson:W01_S01')).status).toBe('published')
  })
})
