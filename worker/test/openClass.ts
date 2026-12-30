import { readFileSync } from 'node:fs'
import { writeMapSchema } from '../src/content/writeMap'
import { addPlan, connect, create, cron, env, google, provisionAll, send, type Summary } from './harness'

/** A finished class, and what Gemini may write in it. */

export interface Slot {
  slot_key: string
  file_type: string
  title: string
  status: string
  file_id: string
  in_plan: boolean
  published_at: string | null
  auto_repaired: boolean
  errors: { path: string; message: string }[]
}

/** One of the sample files, as Gemini would write it for this class. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests change files freely
export const sample = (name: string, change: (file: any) => void = () => {}) => {
  const file = JSON.parse(
    readFileSync(new URL(`../../docs/gemini/thu-nghiem/${name}`, import.meta.url), 'utf8'),
  )
  file.project_id = 'english-b1'
  change(file)
  return JSON.stringify(file, null, 2)
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
export const lesson = (change: (file: any) => void = () => {}) =>
  sample('ket-qua-lan-1-da-sua.json', (file) => {
    file.status = 'published'
    file.qa_metadata.qa_score = 95
    change(file)
  })
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
export const week = (change: (file: any) => void = () => {}) =>
  sample('W01_plan.json', (file) => {
    file.sessions.length = 2
    change(file)
  })
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
export const bank = (change: (file: any) => void = () => {}) => sample('vocab_flashcards_bank.json', change)

export let id: string
export let planId: string
/** For a class that the test makes itself. */
export const useClass = (classId: string) => {
  id = classId
}
export const slots = async (): Promise<Slot[]> => (await send('GET', `/api/classes/${id}/slots`)).json()
export const slot = async (key: string) => (await slots()).find((s) => s.slot_key === key)!
export const write = async (key: string, text: string, when?: Date) =>
  google.write((await slot(key)).file_id, text, when)
export const scanNow = () => send('POST', `/api/classes/${id}/scan`)
export const readDoc = async (key: string) =>
  JSON.parse(google.state.files.get((await slot(key)).file_id)!.text)
export const map = async () => writeMapSchema.parse(await readDoc('write_map'))
export const published = async (key: string) => {
  const json = await env.DB.prepare('SELECT json FROM contents WHERE slot_key = ?').bind(key).first('json')
  return json === null ? null : JSON.parse(json as string)
}
/** Runs the schedule until there is nothing left to read or to write. */
export const settle = async () => {
  // Look for changes first, even when the write map is due.
  await env.DB.prepare('UPDATE classes SET scan_pending = 1').run()
  for (let i = 0; i < 40; i++) {
    await cron()
    const left = await env.DB.prepare(
      `SELECT scan_pending + map_dirty + manifest_dirty + (feedback_version != feedback_written) + (status = 'provisioning') AS n FROM classes`,
    ).first('n')
    if (left === 0) return
  }
  throw new Error('Never settled')
}

/** A class whose files all exist and have been read once. */
export async function openClass() {
  await connect()
  planId = addPlan()
  id = ((await (await create(planId)).json()) as Summary).class_id
  await provisionAll(id)
  google.write(planId, google.state.files.get(planId)!.text)
  for (const { file_type, file_id } of await slots()) {
    const isLog = !['lesson', 'weekly_plan', 'exercise_bank'].includes(file_type)
    if (isLog) google.write(file_id, google.state.files.get(file_id)!.text)
  }
  await settle()
}
