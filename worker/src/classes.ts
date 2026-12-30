import type { FileIssue } from '../../src/schemas'
import { withDrive, type User } from './account'
import { checkCoursePlan } from './content/check'
import { listClassFiles } from './content/classFiles'
import { isPlanName, ROOT_SLOT, stateOfFolder } from './content/classFolder'
import type { Env } from './env'
import { FOLDER, GoogleError, type Drive, type DriveFile } from './google'
import { ApiError } from './http'
import { busy } from './lock'
import { iso, isFile, SOON_MS } from './rows'
import { insertSlots } from './scan'

const MAX_CLASSES = 10

// ------ Course plan

/** A file or folder the owner chose in Google Picker. */
async function openPicked(drive: Drive, fileId: unknown): Promise<DriveFile> {
  if (typeof fileId !== 'string' || !/^[\w-]{10,100}$/.test(fileId)) {
    throw new ApiError(400, 'invalid_choice', 'Mục được chọn không hợp lệ.')
  }
  try {
    const file = await drive.get(fileId)
    if (!file.trashed) return file
  } catch (error) {
    if (!(error instanceof GoogleError) || error.status !== 404) throw error
  }
  throw new ApiError(404, 'not_found', 'App không mở được mục này. Hãy chọn lại.')
}

type OpenedFolder = { existingId: string } | { folder: DriveFile; items: DriveFile[] }

/** Refuses a folder with files of another class, so that the files of two classes never mix. */
async function openFolder(
  env: Env,
  ownerId: string,
  drive: Drive,
  folderId: unknown,
): Promise<OpenedFolder> {
  const folder = await openPicked(drive, folderId)
  if (folder.mimeType !== FOLDER) {
    throw new ApiError(400, 'not_a_folder', 'Mục vừa chọn không phải thư mục. Hãy chọn thư mục lớp.')
  }
  const items = await drive.listFolder(folder.id)
  const state = stateOfFolder(folder, items)
  if (state.kind === 'free') return { folder, items }
  if (state.kind === 'inside') {
    throw new ApiError(409, 'folder_occupied', 'Đây là thư mục con của một lớp. Hãy chọn đúng thư mục lớp.')
  }
  if (state.kind === 'class' && state.isPrivate) {
    throw new ApiError(
      409,
      'folder_occupied',
      'Thư mục này là của một lớp riêng tư. Hãy chọn thư mục khác cho lớp online.',
    )
  }
  const existing =
    state.kind === 'class' &&
    (await env.DB.prepare('SELECT class_id FROM classes WHERE class_id = ? AND owner_id = ?')
      .bind(state.classId, ownerId)
      .first<string>('class_id'))
  if (existing) return { existingId: existing }
  throw new ApiError(
    409,
    'folder_occupied',
    'Thư mục này còn file của một lớp khác. App không ghi đè lên các file đó. Hãy tạo thư mục mới có course_plan.json rồi chọn lại.',
  )
}

/** What is in the folder the owner chose, before they choose the plan. */
export const inspectFolder = (env: Env, user: User, folderId: unknown) =>
  withDrive(env, user.user_id, async (drive) => {
    const opened = await openFolder(env, user.user_id, drive, folderId)
    if ('existingId' in opened) return { existing_class_id: opened.existingId }
    const { folder, items } = opened
    return {
      folder: {
        id: folder.id,
        name: folder.name,
        is_shared: folder.shared === true,
        /** Course plans the app can already see. */
        plan_ids: items.filter((file) => isPlanName(file.name)).map((file) => file.id),
      },
    }
  })

async function readPlan(
  drive: Drive,
  { folder, items }: { folder: DriveFile; items: DriveFile[] },
  fileId: unknown,
) {
  const file = await openPicked(drive, fileId)
  const isInside = file.parents
    ? file.parents.includes(folder.id)
    : items.some((item) => item.id === file.id)
  if (!isInside) {
    throw new ApiError(
      400,
      'plan_outside_folder',
      'File vừa chọn không nằm trong thư mục lớp. Hãy chọn course_plan.json ở ngay trong thư mục đó.',
    )
  }
  return { file, result: checkCoursePlan(await drive.readText(file)) }
}

const findByProject = (env: Env, ownerId: string, projectId: string) =>
  env.DB.prepare(
    'SELECT class_id, course_plan_file_id FROM classes WHERE owner_id = ? AND project_id = ?',
  )
    .bind(ownerId, projectId)
    .first<{ class_id: string; course_plan_file_id: string }>()

/** What the owner confirms before anything is created. */
export async function previewClass(
  env: Env,
  user: User,
  { folderId, fileId }: Record<string, unknown>,
) {
  const read = await withDrive(env, user.user_id, async (drive) => {
    const opened = await openFolder(env, user.user_id, drive, folderId)
    return 'existingId' in opened ? opened : readPlan(drive, opened, fileId)
  })
  if ('existingId' in read) return { ok: true, existing_class_id: read.existingId }
  const { file, result } = read
  if (result.status === 'empty') {
    return { ok: false, issues: [{ path: '', message: 'File đang trống' }] }
  }
  if (result.status === 'invalid') return { ok: false, issues: result.issues }
  const plan = result.data
  const count = (type: string) => files.filter((f) => f.file_type === type).length
  const files = listClassFiles(plan)
  return {
    ok: true,
    // Sent back when creating, so that nobody confirms one plan and gets another.
    modified_time: file.modifiedTime,
    title: plan.title,
    subtitle: plan.subtitle,
    weeks: plan.weeks.length,
    lessons: count('lesson'),
    exercise_banks: count('exercise_bank'),
    files: files.filter(isFile).length,
    existing_class_id: (await findByProject(env, user.user_id, plan.project_id))?.class_id,
  }
}

/** Records the class and its list of files. In Drive, only the folder is marked yet. */
export const createClass = (
  env: Env,
  user: User,
  { folderId, fileId, modifiedTime }: Record<string, unknown>,
): Promise<string> =>
  withDrive(env, user.user_id, async (drive) => {
    const opened = await openFolder(env, user.user_id, drive, folderId)
    // Also when the same request is sent twice.
    if ('existingId' in opened) return opened.existingId
    const { file, result } = await readPlan(drive, opened, fileId)
    const { classId, isNew } = await insertClass(env, user, opened.folder.id, file, result, modifiedTime)
    if (!isNew) return classId
    try {
      await drive.markFolder(opened.folder.id, { losClass: classId, losSlot: ROOT_SLOT })
    } catch (error) {
      await env.DB.prepare('DELETE FROM classes WHERE class_id = ?').bind(classId).run()
      throw error
    }
    return classId
  })

async function insertClass(
  env: Env,
  user: User,
  folderId: string,
  file: DriveFile,
  result: ReturnType<typeof checkCoursePlan>,
  modifiedTime: unknown,
): Promise<{ classId: string; isNew: boolean }> {
  if (!('data' in result)) {
    throw new ApiError(422, 'invalid_plan', 'Kế hoạch có lỗi. Hãy xem lại trước khi tạo lớp.')
  }
  if (file.modifiedTime !== modifiedTime) {
    throw new ApiError(409, 'plan_changed', 'Kế hoạch vừa được sửa. Hãy xem lại trước khi tạo lớp.')
  }
  const plan = result.data
  const classId = crypto.randomUUID()
  const now = Date.now()
  const [inserted] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO classes (class_id, owner_id, project_id, title, course_plan_file_id,
         plan_revision, course_plan, plan_modified_time, status, next_run_at, created_at)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'provisioning', ?9, ?10
       WHERE (SELECT count(*) FROM classes WHERE owner_id = ?2) < ${MAX_CLASSES}
       ON CONFLICT DO NOTHING`,
    ).bind(
      classId,
      user.user_id,
      plan.project_id,
      plan.title,
      file.id,
      plan.plan_revision,
      JSON.stringify(plan),
      file.modifiedTime,
      iso(now + SOON_MS),
      iso(now),
    ),
    insertSlots(env, classId, JSON.stringify(listClassFiles(plan))),
    env.DB.prepare('UPDATE slots SET file_id = ? WHERE class_id = ? AND slot_key = ?').bind(
      folderId,
      classId,
      ROOT_SLOT,
    ),
    env.DB.prepare(
      `INSERT INTO members (class_id, user_id, role, joined_at, last_active_at)
       SELECT class_id, owner_id, 'owner', created_at, created_at FROM classes WHERE class_id = ?`,
    ).bind(classId),
  ])
  if (inserted!.meta.changes) return { classId, isNew: true }

  const existing = await findByProject(env, user.user_id, plan.project_id)
  // The same plan sent twice, such as by a double click or after a lost answer.
  if (existing?.course_plan_file_id === file.id) {
    return { classId: existing.class_id, isNew: false }
  }
  throw existing
    ? new ApiError(409, 'class_exists', `Bạn đã có lớp dùng mã "${plan.project_id}".`)
    : new ApiError(409, 'too_many_classes', `Mỗi tài khoản có tối đa ${MAX_CLASSES} lớp.`)
}

// ------ For the owner

const SUMMARY = `
  SELECT c.class_id, c.project_id, c.title, c.status, c.last_error, c.last_scan_at, c.next_run_at,
    c.plan_issues, c.map_revision, c.next_scan_at,
    c.scan_pending OR c.map_dirty OR c.manifest_dirty OR c.feedback_version != c.feedback_written
      AS is_syncing,
    (SELECT count(*) FROM feedback WHERE class_id = c.class_id AND review_status = 'pending')
      AS feedback_to_review,
    count(s.slot_key) AS files, count(s.file_id) AS created,
    (SELECT file_id FROM slots WHERE class_id = c.class_id AND slot_key = 'folder:') AS folder_id,
    (SELECT file_id FROM slots WHERE class_id = c.class_id AND slot_key = 'write_map')
      AS write_map_id
  FROM classes c LEFT JOIN slots s ON s.class_id = c.class_id AND s.file_type != 'folder'`

const WAITING_MS = 5 * 60_000

const toSummary = (row: Record<string, unknown>) => ({
  ...row,
  plan_issues: JSON.parse(row.plan_issues as string) as FileIssue[],
  /** Whether the write map in Drive is still behind what this answer says. */
  is_syncing: row.is_syncing === 1,
  /** A changed file was too fresh to read, or could not be: the next look is minutes away. */
  is_waiting:
    Date.parse(row.next_scan_at as string) - Date.parse(row.last_scan_at as string) < WAITING_MS,
})

export async function listClasses(env: Env, ownerId: string) {
  const { results } = await env.DB.prepare(
    `${SUMMARY} WHERE c.owner_id = ? GROUP BY c.class_id ORDER BY c.created_at`,
  )
    .bind(ownerId)
    .all()
  return results.map(toSummary)
}

export async function classSummary(env: Env, classId: string) {
  const row = await env.DB.prepare(`${SUMMARY} WHERE c.class_id = ? GROUP BY c.class_id`)
    .bind(classId)
    .first()
  return row && toSummary(row)
}

export async function classSlots(env: Env, classId: string) {
  const { results } = await env.DB.prepare(
    `SELECT slot_key, file_type, path, title, status, file_id, errors, auto_repaired, in_plan,
       published_at
     FROM slots WHERE class_id = ? AND file_type != 'folder' ORDER BY position`,
  )
    .bind(classId)
    .all()
  return results.map((slot) => ({
    ...slot,
    errors: JSON.parse(slot.errors as string) as FileIssue[],
    auto_repaired: slot.auto_repaired === 1,
    in_plan: slot.in_plan === 1,
  }))
}

/** Forgets the class online. Its files stay in Drive. */
export async function deleteClass(env: Env, classId: string): Promise<void> {
  const { meta } = await env.DB.prepare('DELETE FROM classes WHERE class_id = ? AND lock_until < ?')
    .bind(classId, new Date().toISOString())
    .run()
  if (!meta.changes) throw busy()
}
