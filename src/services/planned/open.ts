import { checkCoursePlan } from '../../../worker/src/content/check'
import { listClassFiles } from '../../../worker/src/content/classFiles'
import type { CoursePlan } from '../../../worker/src/content/coursePlan'
import { parseWithRepair } from '../../../worker/src/content/repair'
import { writeMapSchema } from '../../../worker/src/content/writeMap'
import type { FileIssue } from '../../schemas'
import { db, type Classroom } from '../cache/db'
import { DriveError, InvalidFileError } from '../drive/errors'
import { ClassDrive, type DriveFile } from './classDrive'
import { newFile, type PlannedClass, type PlannedFile } from './state'

export const PLAN_FILENAME = 'course_plan.json'

/** A course plan that can be made into a class. */
export interface ChosenPlan {
  fileId: string
  modified: string
  plan: CoursePlan
  /** Files the app will create, without folders. */
  fileCount: number
  /** Folder of a class that was already made from it. */
  existingId?: string
}

export async function readPlan(
  drive: ClassDrive,
  file: DriveFile,
): Promise<{ plan: CoursePlan } | { issues: FileIssue[] }> {
  const result = checkCoursePlan(await drive.readText(file))
  if (result.status === 'empty') return { issues: [{ path: '', message: 'File đang trống' }] }
  return result.status === 'invalid' ? { issues: result.issues } : { plan: result.data }
}

async function requirePlan(drive: ClassDrive, fileId: string) {
  const file = await drive.get(fileId)
  const result = await readPlan(drive, file)
  if ('issues' in result) {
    throw new InvalidFileError({ filename: PLAN_FILENAME, issues: result.issues })
  }
  return { file, plan: result.plan }
}

/** Reads the plan somebody chose. Throws InvalidFileError saying what Gemini has to correct. */
export async function previewPlan(fileId: string): Promise<ChosenPlan> {
  const drive = new ClassDrive()
  const [{ file, plan }, folders] = await Promise.all([
    requirePlan(drive, fileId),
    drive.listFolders(),
  ])
  return {
    fileId,
    modified: file.modifiedTime,
    plan,
    fileCount: listClassFiles(plan).filter((f) => f.file_type !== 'folder').length,
    existingId: folders.find((folder) => folder.appProperties?.losPlan === fileId)?.id,
  }
}

/** Shows the class on this device. Its files follow with the next sync. */
async function save(folderId: string, planned: PlannedClass): Promise<Classroom> {
  const { plan } = planned
  const existing = await db.classrooms.get(folderId)
  const classroom: Classroom = {
    id: folderId,
    mode: 'google',
    planned,
    readOnly: false,
    ...titleFields(plan),
    registryFileId: 'registry',
    progressFileId: '',
    revision: 0,
    learnerEmail: existing?.learnerEmail,
    addedAt: existing?.addedAt ?? new Date().toISOString(),
    lastSyncedAt: null,
    problems: [],
  }
  await db.classrooms.put(classroom)
  void globalThis.navigator?.storage?.persist?.()
  return classroom
}

export const titleFields = (plan: CoursePlan) => ({
  projectId: plan.project_id,
  title: plan.title,
  subtitle: plan.subtitle,
  subjectDomain: plan.subject_domain,
  icon: plan.icon,
  themeColor: plan.theme_color,
})

const emptyState = (
  classId: string,
  folderId: string,
  { fileId, modified, plan }: Pick<ChosenPlan, 'fileId' | 'modified' | 'plan'>,
): PlannedClass => ({
  classId,
  coursePlanFileId: fileId,
  plan,
  planModified: modified,
  planIssues: [],
  createdAt: new Date().toISOString(),
  files: listClassFiles(plan).map((file) => ({
    ...newFile(file),
    file_id: file.parent_key === null ? folderId : null,
  })),
  manifestDirty: false,
})

/** Creates the class folder. `syncClassroom` creates the rest, also after an interruption. */
export async function createPlannedClass(chosen: ChosenPlan): Promise<Classroom> {
  const classId = crypto.randomUUID()
  const root = listClassFiles(chosen.plan)[0]!
  const folder = await new ClassDrive().createFolder(root.title, {
    losKind: 'private',
    losClass: classId,
    losSlot: root.slot_key,
    losPlan: chosen.fileId,
  })
  return save(folder.id, emptyState(classId, folder.id, chosen))
}

export interface FoundClass {
  folderId: string
  title: string
}

/** Private classes in this account's Drive that are not on this device. */
export async function findPlannedClasses(): Promise<FoundClass[]> {
  const folders = await new ClassDrive().listFolders()
  const known = await db.classrooms.bulkGet(folders.map((folder) => folder.id))
  return folders
    .filter((_, i) => !known[i])
    .map(({ id, name }) => ({ folderId: id, title: name.replace(/ - Learning OS$/, '') }))
}

/** Opens a class this app made earlier; undefined if the folder is not one of those. */
export async function openPlannedClass(folderId: string): Promise<Classroom | undefined> {
  const drive = new ClassDrive()
  const folder = await drive.get(folderId).catch((error: unknown) => {
    if (error instanceof DriveError && ['not_found', 'forbidden'].includes(error.code)) return
    throw error
  })
  const { losKind, losClass, losPlan } = folder?.appProperties ?? {}
  if (losKind !== 'private' || !losClass || !losPlan) return undefined

  const { file, plan } = await requirePlan(drive, losPlan).catch((error: unknown) => {
    if (error instanceof DriveError && error.code === 'not_found') {
      throw new DriveError('not_found', 'The course plan is gone', 'plan_not_found')
    }
    throw error
  })
  const state = emptyState(losClass, folderId, {
    fileId: losPlan,
    modified: file.modifiedTime,
    plan,
  })
  state.files.push(...(await retiredFiles(drive, state)))
  return save(folderId, state)
}

/** Files the course plan dropped, which only the write map still lists. */
async function retiredFiles(drive: ClassDrive, state: PlannedClass): Promise<PlannedFile[]> {
  const listed = await drive.listClass(state.classId)
  const file = listed.find((f) => f.appProperties?.losSlot === 'write_map' && !f.trashed)
  if (!file) return []
  let map
  try {
    map = writeMapSchema.safeParse(parseWithRepair(await drive.readText(file)).data)
  } catch (error) {
    if (error instanceof DriveError) throw error
    // It is written anew with the first sync.
    return []
  }
  const planned = new Set(state.files.map((f) => f.slot_key))
  return (map.data?.slots ?? [])
    .filter((slot) => !planned.has(slot.slot_key))
    .map(({ slot_key, file_type, path, title, file_id }) => ({
      ...newFile({ slot_key, file_type, path, title, parent_key: '', status: 'retired' }),
      file_id,
      in_plan: false,
    }))
}
