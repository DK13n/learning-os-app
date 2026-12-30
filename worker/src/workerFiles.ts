import type { FileIssue, ProjectManifest, WeeklyPlan } from '../../src/schemas'
import { withDrive } from './account'
import { buildManifest, type CreatedFile } from './content/classFiles'
import type { Guidelines } from './content/guidelines'
import { parseWithRepair } from './content/repair'
import { buildWriteMap } from './content/writeMap'
import { sha256 } from './crypto'
import type { Env } from './env'
import { GoogleError, type Drive } from './google'
import type { Writes } from './lock'
import { classInfo } from './provision'
import { nextRunAt, nextRunSql, type ClassRow, type ContentRow, type SlotRow } from './rows'

/** Brings the files only the Worker writes up to date in Drive. */
export async function writeWorkerFiles(
  env: Env,
  row: ClassRow,
  slots: SlotRow[],
  writes: Writes,
  contents: ContentRow[],
) {
  const info = classInfo(env, row)
  const published = <T>(isWanted: (key: string) => boolean): T | undefined => {
    const found = contents.find((content) => isWanted(content.slot_key))
    return found && (JSON.parse(found.json) as T)
  }
  const files = slots.filter((slot): slot is SlotRow & CreatedFile => slot.file_id !== null)
  const input = {
    plan: info.plan,
    coursePlanFileId: row.course_plan_file_id,
    files: files.map((slot) => ({
      ...slot,
      status: slot.in_plan ? slot.status : ('retired' as const),
      errors: JSON.parse(slot.errors) as FileIssue[],
      published: slot.published_at !== null,
    })),
    week: published<WeeklyPlan>((key) => key.startsWith('plan:')),
    guidelines: published<Guidelines>((key) => key === 'log:guidelines'),
    disabledGuidelines: JSON.parse(row.disabled_guidelines) as string[],
    pendingFeedback: row.pending_feedback,
  }
  const hash = await sha256(JSON.stringify(buildWriteMap(input, { revision: 0, updated_at: '' })))
  const isMapNew = hash !== row.map_hash
  const revision = row.map_revision + (isMapNew ? 1 : 0)

  let problem: string | null = null
  if (isMapNew || row.manifest_dirty) {
    const idOf = (key: string) => files.find((file) => file.slot_key === key)!.file_id
    const work = async (drive: Drive) => {
      if (row.manifest_dirty) {
        const saved = JSON.parse(row.notification_config ?? '{}') as object
        const manifest = buildManifest(info, files)
        const isWritten = await updateManifest(drive, idOf('manifest'), manifest, saved)
        problem = isWritten ? null : UNREADABLE_MANIFEST
      }
      if (isMapNew) {
        const map = buildWriteMap(input, { revision, updated_at: info.now })
        await unlessGone(drive.updateDoc(idOf('write_map'), JSON.stringify(map, null, 2)))
      }
    }
    await withDrive(env, row.owner_id, work, row.refresh_token_enc ? row : undefined)
  }
  writes.push(
    env.DB.prepare(
      `UPDATE classes SET map_dirty = 0, manifest_dirty = 0, map_hash = ?, map_revision = ?,
         last_error = ?, next_run_at = ${nextRunSql('false')} WHERE class_id = ?`,
    ).bind(
      hash,
      revision,
      problem,
      nextRunAt(row),
      row.class_id,
    ),
  )
}

const UNREADABLE_MANIFEST =
  'Không đọc được 00_Project_Manifest.json nên app chưa cập nhật file này, để không mất danh sách nhận thông báo'

/** Undefined for a file that is gone. The next scan tells the owner about it. */
export async function unlessGone<T>(work: Promise<T>): Promise<T | undefined> {
  try {
    return await work
  } catch (error) {
    if (error instanceof GoogleError && error.status === 404) return undefined
    throw error
  }
}

/**
 * Keeps the notification settings in the file, apart from those the owner `saved` in the app.
 * Returns false, without writing, when they cannot be read.
 */
async function updateManifest(
  drive: Drive,
  id: string,
  manifest: ProjectManifest,
  saved: object,
) {
  const file = await unlessGone(drive.get(id))
  if (!file || file.trashed) return true
  let current: Partial<ProjectManifest> | null
  try {
    current = parseWithRepair(await drive.readText(file)).data as Partial<ProjectManifest> | null
  } catch (error) {
    if (error instanceof GoogleError) throw error
    return false
  }
  if (!current?.notification_config) return false
  const notification_config = { ...current.notification_config, ...saved }
  await drive.updateDoc(id, JSON.stringify({ ...current, ...manifest, notification_config }, null, 2))
  return true
}
