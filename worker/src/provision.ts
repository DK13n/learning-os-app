import { withDrive } from './account'
import { canCreate, firstContent, type ClassInfo, type CreatedFile } from './content/classFiles'
import type { CoursePlan } from './content/coursePlan'
import type { Env } from './env'
import type { Drive, DriveFile } from './google'
import type { Writes } from './lock'
import { iso, isFile, SOON_MS, type ClassRow, type SlotRow } from './rows'

/** Files and folders created in one request or scheduled run, to stay within its CPU time. */
const BATCH = 5

export const classInfo = (env: Env, row: ClassRow): ClassInfo => ({
  plan: JSON.parse(row.course_plan) as CoursePlan,
  coursePlanFileId: row.course_plan_file_id,
  owner: { email: row.email, name: row.name },
  appUrl: env.APP_ORIGIN,
  createdAt: row.created_at,
  now: iso(Date.now()),
})

/** Creates the next few files. Safe to repeat: files that already exist are found again. */
export async function createFiles(env: Env, row: ClassRow, files: SlotRow[], writes: Writes) {
  const classId = row.class_id
  const info = classInfo(env, row)
  const isCreated = (file: SlotRow): file is SlotRow & CreatedFile => file.file_id !== null
  const missing = () => files.filter((file) => !isCreated(file))
  const found: { slot_key: string; file_id: string; modified: string }[] = []
  const add = (file: SlotRow, { id }: DriveFile, modified: string) => {
    file.file_id = id
    found.push({ slot_key: file.slot_key, file_id: id, modified })
  }

  const createMissing = async (drive: Drive) => {
    // Files an interrupted run created without getting to write down their IDs.
    const inDrive = new Map<string, DriveFile>()
    for (const file of await drive.listClass(classId)) {
      if (!file.trashed && file.appProperties?.losSlot) {
        inDrive.set(file.appProperties.losSlot, file)
      }
    }
    for (const file of missing()) {
      const existing = inDrive.get(file.slot_key)
      // Gemini may have written to it since, so it has to be read.
      if (existing) add(file, existing, '')
    }

    for (let left = BATCH; left > 0; ) {
      const created = files.filter(isCreated)
      const ids = new Map(created.map((file) => [file.slot_key, file.file_id]))
      const next = missing()
        .filter((file) => canCreate(file, ids, files.length))
        .slice(0, left)
      if (!next.length) break
      left -= next.length
      const results = await Promise.allSettled(
        next.map(async (file) => {
          const marks = { losClass: classId, losSlot: file.slot_key }
          const parent = file.parent_key === null ? undefined : ids.get(file.parent_key)
          if (!isFile(file)) return add(file, await drive.createFolder(file.title, marks, parent), '')
          const name = file.path.split('/').at(-1)!
          const text = firstContent(file, info, created)
          const doc = await drive.createDoc(name, text, parent!, marks)
          // A placeholder need not be read; the first version of a log does, to publish it.
          add(file, doc, file.status === 'empty' ? doc.modifiedTime : '')
        }),
      )
      const failed = results.find((result) => result.status === 'rejected')
      if (failed) throw failed.reason
    }
  }

  try {
    // A class can outlive its connection: then there are no tokens to use.
    await withDrive(env, row.owner_id, createMissing, row.refresh_token_enc ? row : undefined)
  } finally {
    if (found.length) {
      writes.push(
        env.DB.prepare(
          `UPDATE slots SET file_id = found.value ->> 'file_id',
             drive_modified_time = found.value ->> 'modified'
           FROM json_each(?2) AS found
           WHERE slots.class_id = ?1 AND slots.slot_key = found.value ->> 'slot_key'`,
        ).bind(classId, JSON.stringify(found)),
      )
    }
  }
  writes.push(
    env.DB.prepare(
      'UPDATE classes SET status = ?, last_error = NULL, next_run_at = ? WHERE class_id = ?',
    ).bind(missing().length ? 'provisioning' : 'active', iso(Date.now() + SOON_MS), classId),
  )
}
