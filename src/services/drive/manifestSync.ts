import type { NotificationConfig, ProjectManifest } from '../../schemas'
import { db, type Classroom } from '../cache/db'
import { accountAdapter, type DriveAdapter } from './adapter'
import { DriveError } from './errors'
import { canWrite } from './progressSync'
import { readDriveFile } from './readFile'

const MAX_CONFLICTS = 3

export async function locateManifest(classroomId: string) {
  const classroom = await db.classrooms.get(classroomId)
  const registry = classroom && (await db.cachedFiles.get([classroomId, classroom.registryFileId]))
  if (!classroom || registry?.data.file_type !== 'registry_index') return undefined
  return { classroom, fileId: registry.data.manifest_file_id }
}

async function readManifest(adapter: DriveAdapter, classroom: Classroom, fileId: string) {
  const cached = await db.cachedFiles.get([classroom.id, fileId])
  return readDriveFile(adapter, {
    fileId,
    fileType: 'project_manifest',
    filename: '00_Project_Manifest.json',
    raw: cached?.raw,
  })
}

const cacheManifest = (classroomId: string, fileId: string, data: ProjectManifest) =>
  db.cachedFiles.update([classroomId, fileId], { data })

/**
 * Whether the learner may manage the class's notifications. If so, the cached manifest is brought
 * up to date first: the registry does not say when somebody changed these settings.
 */
export async function openNotificationSettings(classroomId: string): Promise<boolean> {
  const target = await locateManifest(classroomId)
  if (!target || target.classroom.mode === 'demo') return false
  const { classroom, fileId } = target
  if (!(await canWrite(fileId))) return false
  const { data } = await readManifest(accountAdapter(), classroom, fileId)
  await cacheManifest(classroomId, fileId, data)
  return true
}

/**
 * Applies `change` to the notification settings of the latest manifest and writes it back. Every
 * other field stays as the agents wrote it.
 */
export async function updateNotificationConfig(
  classroomId: string,
  change: (config: NotificationConfig) => NotificationConfig,
): Promise<void> {
  const target = await locateManifest(classroomId)
  if (!target) throw new Error(`Unknown classroom ${classroomId}`)
  const { classroom, fileId } = target
  const adapter = accountAdapter()
  for (let i = 0; i < MAX_CONFLICTS; i++) {
    const before = await adapter.info(fileId)
    const { data } = await readManifest(adapter, classroom, fileId)
    const manifest: ProjectManifest = {
      ...data,
      notification_config: change(data.notification_config),
      updated_at: new Date().toISOString(),
    }
    if ((await adapter.info(fileId)).modifiedTime !== before.modifiedTime) continue
    await adapter.writeManifest(fileId, manifest)
    await cacheManifest(classroomId, fileId, manifest)
    return
  }
  throw new DriveError('conflict', 'Other people keep changing the manifest')
}
