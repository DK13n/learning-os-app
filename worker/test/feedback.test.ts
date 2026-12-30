import { beforeEach, describe, expect, it } from 'vitest'
import { id, lesson, map, openClass, readDoc, scanNow, settle, write } from './openClass'
import { cookies, cron, env, send, signInAs, actAs } from './harness'

let owner: Map<string, string>
let an: Map<string, string>

const api = (method: string, path: string, body?: unknown) =>
  send(method, `/api/classes/${id}${path}`, { body })
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each route answers differently
const read = async (path: string): Promise<any> => (await api('GET', path)).json()
const say = (feedback_id: string, change: object = {}) =>
  api('POST', '/feedback', {
    feedback_id,
    scope: 'lesson',
    lesson_id: 'W01_S01',
    categories: ['too_hard'],
    ...change,
  })
const review = (review_status: string, ...feedback_ids: string[]) =>
  api('PATCH', '/feedback', { feedback_ids, review_status })
const inbox = async () => {
  actAs(owner)
  await settle()
  return readDoc('log:feedback')
}
const idsIn = (file: { items: { feedback_id: string }[] }) => file.items.map((item) => item.feedback_id)

const NOW = '2026-12-30T00:00:00Z'
const guideline = (guideline_id: string, feedbackId: string) => ({
  guideline_id,
  rule: `Quy tắc ${guideline_id}`,
  applies_to: 'lesson',
  rationale: 'Học viên thấy khó',
  source_feedback_ids: [feedbackId],
  priority: 'normal',
  status: 'active',
  created_at: NOW,
  updated_at: NOW,
})
const writeGuidelines = (guidelines: object[], decisions: object[]) =>
  write(
    'log:guidelines',
    JSON.stringify({
      schema_version: '1.0.0',
      file_type: 'teaching_guidelines',
      project_id: 'english-b1',
      revision: 2,
      updated_at: NOW,
      guidelines,
      decisions: decisions.map((d) => ({ reason: 'Lý do', decided_at: NOW, ...d })),
    }),
  )

beforeEach(async () => {
  actAs()
  await openClass()
  owner = cookies
  const { url } = (await (await api('POST', '/invites')).json()) as { url: string }
  const code = new URL(url).searchParams.get('join')!
  await write('lesson:W01_S01', lesson())
  await settle()
  an = await signInAs('an')
  await send('POST', `/api/invites/${code}/join`)
}, 60_000)

describe('sending feedback', () => {
  it('waits for the owner before it reaches Drive, and never says who sent it', async () => {
    actAs(an)
    // Claiming to be the owner changes nothing.
    expect((await say('learner-1', { role: 'owner', review_status: 'approved' })).status).toBe(204)
    await say('learner-2', { comment: 'Chưa duyệt' })
    expect(idsIn(await inbox())).toEqual([])
    expect((await map()).pending_feedback).toBe(0)

    await review('approved', 'learner-1')
    const file = await inbox()
    expect(file.items).toMatchObject([{ feedback_id: 'learner-1', from: 'learner', lesson_id: 'W01_S01' }])
    expect(JSON.stringify(file)).not.toMatch(/an@example|"an"|Chưa duyệt/)
    expect((await map()).pending_feedback).toBe(1)
  })

  it('passes on what the owner says at once', async () => {
    actAs(owner)
    await say('owner-01', { scope: 'class', lesson_id: undefined, categories: ['want_more'] })
    expect((await inbox()).items).toMatchObject([{ feedback_id: 'owner-01', from: 'owner', scope: 'class' }])
  })

  it('does not wait for the next scan when the owner also asked for one', async () => {
    actAs(owner)
    await env.DB.prepare('UPDATE classes SET last_scan_at = NULL').run()
    await scanNow()
    await say('owner-01')
    // Runs only what the schedule would run within a few minutes.
    for (let i = 0; i < 4; i++) {
      await cron({ makeDue: false })
      const soon = new Date(Date.now() + 60_000).toISOString()
      await env.DB.prepare(`UPDATE classes SET next_run_at = '' WHERE next_run_at < ?`).bind(soon).run()
    }
    expect(idsIn(await readDoc('log:feedback'))).toEqual(['owner-01'])
    expect((await map()).pending_feedback).toBe(1)
  })

  it('lets nobody approve but the owner, and nothing be approved after a refusal', async () => {
    actAs(an)
    await say('learner-1')
    expect((await review('approved', 'learner-1')).status).toBe(403)
    actAs(owner)
    await review('rejected', 'learner-1')
    expect(await (await review('approved', 'learner-1')).json()).toEqual({ changed: 0 })
    expect(idsIn(await inbox())).toEqual([])
    actAs(an)
    expect((await read('/feedback'))[0]).toMatchObject({ state: 'not_selected' })
  })

  it('is stored once however often it is sent, and shown to its sender and the owner only', async () => {
    actAs(an)
    await say('learner-1')
    expect((await say('learner-1')).status).toBe(204)
    expect(await read('/feedback')).toHaveLength(1)
    actAs(owner)
    await say('owner-01')
    expect((await say('learner-1')).status).toBe(409)
    expect(await read('/feedback')).toHaveLength(2)
    actAs(an)
    const mine = await read('/feedback')
    expect(mine).toHaveLength(1)
    expect(mine[0]).not.toHaveProperty('sender')
  })

  it('refuses feedback without a label, a needed comment or a published lesson', async () => {
    actAs(an)
    expect((await say('learner-1', { categories: [] })).status).toBe(400)
    expect((await say('learner-1', { categories: ['error'] })).status).toBe(400)
    expect((await say('learner-1', { comment: 'x'.repeat(1001) })).status).toBe(400)
    expect((await say('learner-1', { lesson_id: 'W01_S02' })).status).toBe(404)
  })

  it('takes ten a day from a learner', async () => {
    actAs(an)
    for (let i = 0; i < 10; i++) expect((await say(`learner-${i}`)).status).toBe(204)
    expect((await say('one-too-many')).status).toBe(429)
    expect((await say('learner-3')).status).toBe(204)
  })
})

describe('what Gemini decides', () => {
  beforeEach(async () => {
    actAs(an)
    await say('learner-1')
    await say('learner-2')
    await say('learner-3')
    actAs(owner)
    await review('approved', 'learner-1', 'learner-2', 'learner-3')
    await settle()
  })

  it('leaves the inbox, and tells the sender', async () => {
    await writeGuidelines(
      [guideline('GL_001', 'learner-1')],
      [
        { feedback_id: 'learner-1', decision: 'adopted', guideline_id: 'GL_001' },
        { feedback_id: 'learner-2', decision: 'fix_lesson', lesson_id: 'W01_S01', fix_status: 'pending' },
      ],
    )
    expect(idsIn(await inbox())).toEqual(['learner-3'])
    // One to decide about and one lesson to repair.
    expect(await map()).toMatchObject({ pending_feedback: 2 })
    expect((await read('/feedback'))[0]).toHaveProperty('reason')
    actAs(an)
    const mine = await read('/feedback')
    const state = (feedbackId: string) =>
      mine.find((f: { feedback_id: string }) => f.feedback_id === feedbackId).state
    expect(['learner-1', 'learner-2', 'learner-3'].map(state)).toEqual(['applied', 'fixing', 'approved'])
    expect(mine[0]).not.toHaveProperty('reason')
  })

  it('is refused when it names feedback nobody approved', async () => {
    actAs(an)
    await say('learner-4')
    actAs(owner)
    await writeGuidelines([guideline('GL_001', 'learner-4')], [{ feedback_id: 'learner-4', decision: 'adopted', guideline_id: 'GL_001' }])
    await settle()
    expect(await read('/guidelines')).toEqual([])
    expect(idsIn(await inbox())).toHaveLength(3)
  })

  it('stops applying a guideline the owner turned off', async () => {
    await writeGuidelines(
      [guideline('GL_001', 'learner-1'), guideline('GL_002', 'learner-2')],
      [
        { feedback_id: 'learner-1', decision: 'adopted', guideline_id: 'GL_001' },
        { feedback_id: 'learner-2', decision: 'adopted', guideline_id: 'GL_002' },
      ],
    )
    await settle()
    const applied = async () => JSON.stringify((await map()).next_lesson_brief)
    expect(await applied()).toContain('GL_001')
    expect((await api('PUT', '/guidelines/GL_001', { enabled: false })).status).toBe(204)
    expect((await api('PUT', '/guidelines/GL_999', { enabled: false })).status).toBe(404)
    expect((await inbox()).disabled_guideline_ids).toEqual(['GL_001'])
    expect(await applied()).not.toContain('GL_001')
    expect(await applied()).toContain('GL_002')
    await api('PUT', '/guidelines/GL_001', { enabled: true })
    await settle()
    expect(await applied()).toContain('GL_001')
  })

  it('stays valid after the sender left', async () => {
    actAs(an)
    await api('DELETE', '/members/me')
    actAs(owner)
    expect(idsIn(await inbox())).toEqual([])
    expect((await map()).pending_feedback).toBe(0)
    await writeGuidelines([guideline('GL_001', 'learner-1')], [{ feedback_id: 'learner-1', decision: 'adopted', guideline_id: 'GL_001' }])
    await settle()
    expect(await read('/guidelines')).toHaveLength(1)
    expect(await env.DB.prepare('SELECT count(*) AS n FROM feedback').first('n')).toBe(0)
  })
})
