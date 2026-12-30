import { db, type Classroom, type LockedFile } from '../cache/db'
import { accountAdapter } from './adapter'
import { allFiles, connect, findLocked, REGISTRY_FILENAME, syncClassroom } from './classroomSync'
import { DriveError } from './errors'
import { parseFolderId } from './folderLink'
import { hasFullAccess } from './googleAuth'
import { locateManifest, openNotificationSettings } from './manifestSync'
import { pickFile, pickFiles, pickRegistry } from './picker'
import { canWrite, syncLearnerProgress } from './progressSync'
import { readDriveFile } from './readFile'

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

/** Keeps the address of each Picker window short. */
const PICKER_LIMIT = 50

/** Shows the files window by window until all were shown or one window was closed. */
async function chooseFiles(files: LockedFile[]): Promise<void> {
  for (let i = 0; i < files.length; i += PICKER_LIMIT) {
    const picked = await pickFiles(files.slice(i, i + PICKER_LIMIT).map((file) => file.fileId))
    if (!picked.length) return
  }
}

/** Chosen registries by folder, so a second try does not start over. */
const chosenRegistries = new Map<string, string>()

/**
 * Opens a private folder with the shared Client ID: the learner chooses the registry, then the
 * files it lists. Only files that are still missing are asked for.
 */
export async function openPrivateFolder(link: string): Promise<Classroom> {
  const id = parseFolderId(link)
  const adapter = accountAdapter()
  const registryId = chosenRegistries.get(id) ?? (await pickRegistry(id, REGISTRY_FILENAME))
  if (!registryId) throw new DriveError('forbidden', 'No file was chosen', 'registry_not_picked')
  const { parents } = await adapter.info(registryId)
  if (parents && !parents.includes(id)) {
    throw new DriveError('forbidden', 'The file is in another folder', 'wrong_folder')
  }
  const registry = await readDriveFile(adapter, {
    fileId: registryId,
    fileType: 'registry_index',
    filename: REGISTRY_FILENAME,
  })
  chosenRegistries.set(id, registryId)

  await chooseFiles(await findLocked(adapter, allFiles(registry.data)))
  const manifestId = registry.data.manifest_file_id
  if ((await findLocked(adapter, [{ fileId: manifestId, filename: '' }])).length) {
    throw new DriveError('forbidden', 'The manifest was not chosen', 'files_not_picked')
  }
  const classroom = await connect(id, 'google', await db.classrooms.get(id), registryId)
  chosenRegistries.delete(id)
  return classroom
}

/** Asks for the files that appeared since the last time, then downloads them. */
export async function allowNewFiles(classroomId: string): Promise<void> {
  const classroom = await db.classrooms.get(classroomId)
  if (!classroom?.locked?.length) return
  await chooseFiles(classroom.locked)
  // Access to the progress file is only looked at again in a forced sync.
  const force = classroom.locked.some((file) => file.fileId === classroom.progressFileId)
  await syncClassroom(classroomId, { force })
}
