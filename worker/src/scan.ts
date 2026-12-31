import type { FileIssue } from '../../src/schemas'
import { withDrive } from './account'
import { checkCoursePlan, checkFile, type FileCheck } from './content/check'
import { listClassFiles } from './content/classFiles'
import type { CoursePlan } from './content/coursePlan'
import type { Guidelines } from './content/guidelines'
import { isWorkerOnly, type SlotStatus } from './content/writeMap'
import { sha256 } from './crypto'
import type { Env } from './env'
import { saveDecisions } from './feedback'
import { GoogleError, type Drive, type DriveFile } from './google'
import type { Writes } from './lock'
import { announceLesson } from './notices'
import { iso, isFile, nextRunSql, SOON_MS, type ClassRow, type SlotRow } from './rows'

/** Finds what Gemini changed, and publishes it if it is good. One file is read in each run. */

const SCAN_EVERY_MS = 15 * 60_000
/** Gemini may still be writing a file that changed this recently. */
const QUIET_MS = 2 * 60_000
/** Before trying a file again that Drive did not hand over. */
const FAILED_MS = 3 * 60_000
/** A file that stopped this many runs is too much for the CPU time a run has. */
const MAX_UNFINISHED_RUNS = 3
/** How many files a run tries when Drive does not hand over the first. */
const MAX_TRIES = 2
const MAX_MESSAGE = 300

/** What Gemini needs first is read first. */
const READ_ORDER = ['weekly_plan', 'lesson', 'exercise_bank']
const rank = (slot: SlotRow) => {
  const index = READ_ORDER.indexOf(slot.file_type)
  return index < 0 ? READ_ORDER.length : index
}

const EMPTIED = 'File đã bị xóa trắng hoặc trả về đoạn giữ chỗ. Bản đã đăng vẫn được giữ'
const TOO_HEAVY = 'File quá lớn hoặc quá phức tạp để kiểm tra. Hãy rút gọn nội dung'
const PLAN_MISSING = 'Không tìm thấy course_plan.json trên Drive. Lớp vẫn dùng kế hoạch cũ'

const problem = (message: string): { status: 'invalid'; issues: FileIssue[] } => ({
  status: 'invalid',
  issues: [{ path: '', message }],
})

export async function scanFiles(env: Env, row: ClassRow, slots: SlotRow[], writes: Writes) {
  // Collected apart, because `scanOnce` starts again when Google refuses the saved token.
  const work = (drive: Drive) => scanOnce(env, drive, row, slots)
  writes.push(...(await withDrive(env, row.owner_id, work, row.refresh_token_enc ? row : undefined)))
}

async function scanOnce(env: Env, drive: Drive, row: ClassRow, slots: SlotRow[]): Promise<Writes> {
  const [listed, planFile] = await Promise.all([
    drive.listClass(row.class_id),
    drive.get(row.course_plan_file_id).catch((error: unknown) => {
      if (error instanceof GoogleError && error.status === 404) return undefined
      throw error
    }),
  ])
  const inDrive = new Map(listed.map((file) => [file.id, file]))
  const run = new Scan(env, row)
  const ready: { file: DriveFile; slot?: SlotRow }[] = []
  let waiting = false
  const queue = (file: DriveFile, slot?: SlotRow) => {
    if (Date.now() - Date.parse(file.modifiedTime) < QUIET_MS) waiting = true
    else ready.push({ file, slot })
  }

  if (!planFile || planFile.trashed) run.refusePlan(problem(PLAN_MISSING).issues, '')
  else if (planFile.modifiedTime !== row.plan_modified_time) queue(planFile)

  for (const slot of [...slots].sort((a, b) => rank(a) - rank(b))) {
    if (!isFile(slot) || !slot.in_plan || !slot.file_id) continue
    const file = inDrive.get(slot.file_id)
    if (!file || file.trashed) {
      if (slot.status !== 'missing') run.setStatus(slot, 'missing')
    } else if (isWorkerOnly(slot.slot_key)) {
      if (slot.status === 'missing') run.setStatus(slot, 'published')
    } else if (file.modifiedTime !== slot.drive_modified_time) {
      queue(file, slot)
    }
  }

  // An update of the app may accept what it refused before. Everything else goes first.
  if (planFile && !planFile.trashed && row.plan_issues !== '[]' && !ready.length && !waiting) {
    queue(planFile)
  }

  // Files that Drive keeps refusing must not hold up those after them.
  if (row.last_error && ready.length) {
    const turn = Math.floor(Date.now() / 60_000) % ready.length
    ready.push(...ready.splice(0, turn))
  }

  let error: string | null = null
  let done = 0
  for (const { file, slot } of ready.slice(0, MAX_TRIES)) {
    done++
    try {
      const isTooHeavy = row.unfinished_runs > MAX_UNFINISHED_RUNS
      const text = isTooHeavy ? undefined : await readText(drive, file)
      if (slot) await run.saveFile(slot, file, text, await approvedFeedback(env, row, slot))
      else run.savePlan(slots, file, text)
      break
    } catch (failure) {
      if (!(failure instanceof GoogleError) || failure.status === 401) throw failure
      error = failure.message
    }
  }

  const pending = ready.length > done
  const delay = pending || waiting ? SOON_MS : error ? FAILED_MS : SCAN_EVERY_MS
  run.finish(pending, error, iso(Date.now() + delay))
  return run.writes
}

/** Read only when needed: the guidelines alone refer to feedback. */
async function approvedFeedback(env: Env, { class_id }: ClassRow, { slot_key }: SlotRow) {
  if (slot_key !== 'log:guidelines') return new Set<string>()
  const { results } = await env.DB.prepare(
    'SELECT feedback_id FROM feedback_decisions WHERE class_id = ?',
  )
    .bind(class_id)
    .all<{ feedback_id: string }>()
  return new Set(results.map((row) => row.feedback_id))
}

/** Undefined for a file so large that Google does not export it. */
async function readText(drive: Drive, file: DriveFile): Promise<string | undefined> {
  try {
    return await drive.readText(file)
  } catch (error) {
    if (error instanceof GoogleError && error.reason === 'exportSizeLimitExceeded') return undefined
    throw error
  }
}

/** Collects what one scan has to write down. */
class Scan {
  readonly writes: Writes = []
  private isDirty = false

  constructor(
    private readonly env: Env,
    private readonly row: ClassRow,
  ) {}

  setStatus(slot: SlotRow, status: SlotStatus) {
    this.isDirty = true
    this.writes.push(
      this.env.DB.prepare(
        `UPDATE slots SET status = ?, errors = '[]', drive_modified_time = ''
         WHERE class_id = ? AND slot_key = ?`,
      ).bind(status, this.row.class_id, slot.slot_key),
    )
  }

  async saveFile(
    slot: SlotRow,
    file: DriveFile,
    text: string | undefined,
    feedbackIds: ReadonlySet<string>,
  ) {
    const isPublished = slot.published_at !== null
    let result: FileCheck =
      text === undefined
        ? problem(TOO_HEAVY)
        : checkFile(text, {
            slot_key: slot.slot_key,
            file_type: slot.file_type,
            plan: JSON.parse(this.row.course_plan) as CoursePlan,
            knownIds: JSON.parse(slot.known_ids) as string[],
            feedbackIds,
          })
    if (result.status === 'empty' && isPublished) result = problem(EMPTIED)

    const errors = JSON.stringify(
      'issues' in result
        ? result.issues.map(({ path, message }) => ({ path, message: message.slice(0, MAX_MESSAGE) }))
        : [],
    )
    if (result.status !== slot.status || errors !== slot.errors) this.isDirty = true
    this.writes.push(
      this.env.DB.prepare(
        `UPDATE slots SET status = ?, errors = ?, auto_repaired = ?, drive_modified_time = ?
         WHERE class_id = ? AND slot_key = ?`,
      ).bind(
        result.status,
        errors,
        'repaired' in result && result.repaired ? 1 : 0,
        file.modifiedTime,
        this.row.class_id,
        slot.slot_key,
      ),
    )
    if (result.status === 'published') await this.publish(slot, result.data, result.ids ?? [])
  }

  private async publish(slot: SlotRow, data: object, ids: string[]) {
    const json = JSON.stringify(data)
    const hash = await sha256(json)
    if (hash === slot.content_hash) return
    this.isDirty = true
    const { DB } = this.env
    this.writes.push(
      DB.prepare(
        `INSERT INTO contents (class_id, slot_key, json) VALUES (?, ?, ?)
         ON CONFLICT (class_id, slot_key) DO UPDATE SET json = excluded.json`,
      ).bind(this.row.class_id, slot.slot_key, json),
      DB.prepare(
        `UPDATE slots SET published_at = ?, content_hash = ?, known_ids = ?
         WHERE class_id = ? AND slot_key = ?`,
      ).bind(iso(Date.now()), hash, JSON.stringify(ids), this.row.class_id, slot.slot_key),
    )
    if (slot.file_type === 'lesson' && slot.published_at === null) {
      this.writes.push(announceLesson(this.env, this.row.class_id, slot.slot_key, slot.title))
    }
    if (slot.slot_key === 'log:guidelines') {
      const { decisions } = data as Guidelines
      this.writes.push(...saveDecisions(this.env, this.row.class_id, decisions))
    } else {
      this.writes.push(
        DB.prepare(
          'UPDATE classes SET content_revision = content_revision + 1 WHERE class_id = ?',
        ).bind(this.row.class_id),
      )
    }
  }

  /** The class keeps the plan it has. */
  refusePlan(issues: FileIssue[], modifiedTime: string) {
    const text = JSON.stringify(issues)
    if (text === this.row.plan_issues && modifiedTime === this.row.plan_modified_time) return
    this.writes.push(
      this.env.DB.prepare(
        'UPDATE classes SET plan_issues = ?, plan_modified_time = ? WHERE class_id = ?',
      ).bind(text, modifiedTime, this.row.class_id),
    )
  }

  savePlan(slots: SlotRow[], file: DriveFile, text: string | undefined) {
    const result = text === undefined ? problem(TOO_HEAVY) : checkCoursePlan(text)
    if (result.status === 'empty') {
      return this.refusePlan(problem('File đang trống').issues, file.modifiedTime)
    }
    if (result.status === 'invalid') return this.refusePlan(result.issues, file.modifiedTime)
    const plan = result.data
    const { project_id } = JSON.parse(this.row.course_plan) as CoursePlan
    if (plan.project_id !== project_id) {
      const message = `Không được đổi mã lớp: cần ${project_id}, đang là ${plan.project_id}`
      return this.refusePlan([{ path: 'project_id', message }], file.modifiedTime)
    }
    this.refusePlan([], file.modifiedTime)
    if (JSON.stringify(plan) !== this.row.course_plan) this.applyPlan(plan, slots)
  }

  /** Files are only ever added. What the plan dropped keeps its file, and its published version. */
  private applyPlan(plan: CoursePlan, slots: SlotRow[]) {
    const { DB } = this.env
    const { class_id } = this.row
    const files = listClassFiles(plan)
    const list = JSON.stringify(files)
    const existing = new Set(slots.map((slot) => slot.slot_key))
    const hasNew = files.some((file) => !existing.has(file.slot_key))
    this.isDirty = true
    this.writes.push(
      DB.prepare(
        `UPDATE classes SET title = ?, plan_revision = ?, course_plan = ?, manifest_dirty = 1,
           content_revision = content_revision + 1, status = ? WHERE class_id = ?`,
      ).bind(
        plan.title,
        plan.plan_revision,
        JSON.stringify(plan),
        hasNew ? 'provisioning' : 'active',
        class_id,
      ),
      insertSlots(this.env, class_id, list),
      DB.prepare(
        `UPDATE slots SET in_plan = 0,
           status = CASE WHEN published_at IS NULL THEN 'retired' ELSE status END
         WHERE class_id = ?1 AND file_type != 'folder'
           AND slot_key NOT IN (SELECT value ->> 'slot_key' FROM json_each(?2))`,
      ).bind(class_id, list),
    )
  }

  finish(pending: boolean, error: string | null, nextScanAt: string) {
    this.writes.push(
      this.env.DB.prepare(
        `UPDATE classes SET last_scan_at = ?, scan_pending = ?, last_error = ?, next_scan_at = ?,
           next_run_at = ${nextRunSql()}, map_dirty = max(map_dirty, ?) WHERE class_id = ?`,
      ).bind(
        iso(Date.now()),
        pending ? 1 : 0,
        error,
        nextScanAt,
        // The new files, or the write map, should not wait for the next scan.
        this.isDirty ? iso(Date.now() + SOON_MS) : nextScanAt,
        this.isDirty ? 1 : 0,
        this.row.class_id,
      ),
    )
  }
}

/** Adds the files of a plan, given as JSON, and brings back those it once dropped. */
export const insertSlots = (env: Env, classId: string, files: string) =>
  env.DB.prepare(
    `INSERT INTO slots (class_id, slot_key, position, file_type, path, title, parent_key, status)
     SELECT ?1, value ->> 'slot_key', key, value ->> 'file_type', value ->> 'path',
       value ->> 'title', value ->> 'parent_key', value ->> 'status'
     FROM json_each(?2) WHERE EXISTS (SELECT 1 FROM classes WHERE class_id = ?1)
     ON CONFLICT (class_id, slot_key) DO UPDATE SET
       position = excluded.position, title = excluded.title, in_plan = 1,
       status = CASE WHEN slots.in_plan THEN slots.status
         WHEN slots.published_at IS NULL THEN 'empty' ELSE slots.status END,
       drive_modified_time = CASE WHEN slots.in_plan THEN slots.drive_modified_time ELSE '' END`,
  ).bind(classId, files)
