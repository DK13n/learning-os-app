import { db } from '../cache/db'
import { DriveError } from './errors'
import { hasFullAccess } from './googleAuth'
import { locateManifest, openNotificationSettings } from './manifestSync'
import { pickFile } from './picker'
import { canWrite, syncLearnerProgress } from './progressSync'

/** Asks the learner to choose the file unless their account can already write it. */
async function gainWriteAccess(fileId: string): Promise<boolean> {
  if (await canWrite(fileId)) return true
  if (hasFullAccess()) return false
  if (!(await pickFile(fileId))) {
    throw new DriveError('forbidden', 'The file was not chosen', 'file_not_picked')
  }
  return canWrite(fileId)
}

/** Starts two-way progress sync. False if this account may only view the progress file. */
export async function linkProgress(classroomId: string): Promise<boolean> {
  const classroom = await db.classrooms.get(classroomId)
  if (!classroom || !(await gainWriteAccess(classroom.progressFileId))) return false
  await db.classrooms.update(classroomId, { readOnly: false })
  return (await syncLearnerProgress(classroomId)) === 'synced'
}

/** Lets an owner manage notifications. False if this account may only view the manifest. */
export async function linkManifest(classroomId: string): Promise<boolean> {
  const target = await locateManifest(classroomId)
  if (!target || !(await gainWriteAccess(target.fileId))) return false
  return openNotificationSettings(classroomId)
}
