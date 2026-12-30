import { checkCoursePlan } from '../../../worker/src/content/check'
import { isPlanName, ROOT_SLOT, stateOfFolder } from '../../../worker/src/content/classFolder'
import { listClassFiles } from '../../../worker/src/content/classFiles'
import type { CoursePlan } from '../../../worker/src/content/coursePlan'
import { parseWithRepair } from '../../../worker/src/content/repair'
import { writeMapSchema } from '../../../worker/src/content/writeMap'
import type { FileIssue } from '../../schemas'
import { db, type Classroom } from '../cache/db'
import { DriveError, InvalidFileError } from '../drive/errors'
import { ClassDrive, FOLDER, type DriveFile } from './classDrive'
import { newFile, type PlannedClass, type PlannedFile } from './state'

export const PLAN_FILENAME = 'course_plan.json'

/** A folder without a class. */
export interface FreeFolder {
  id: string
  name: string
  /** Gemini may stop to ask for approval when it writes to a shared folder. */
  isShared: boolean
  /** Course plans in it that the app can already see. */
  planIds: string[]
}

/** A course plan that can be made into a class. */
export interface ChosenPlan {
  folder: FreeFolder
  fileId: string
  modified: string
  plan: CoursePlan
  /** Files the app will create, without folders. */
  fileCount: number
  /** A class made from this plan earlier, in another folder. */
  existing?: FoundClass
}

const refuse = (reason: string) => new DriveError('forbidden', 'Not a folder for a new class', reason)

/** Says whether the folder already has a private class. Throws if it belongs to anything else. */
export async function inspectFolder(
  folderId: string,
): Promise<{ existingId: string } | { folder: FreeFolder }> {
  const drive = new ClassDrive()
  const [found, items] = await Promise.all([drive.get(folderId), drive.listFolder(folderId)])
  if (found.mimeType !== FOLDER) throw refuse('not_a_folder')
  const state = stateOfFolder(found, items)
  if (state.kind === 'class' && state.isPrivate) return { existingId: folderId }
  if (state.kind === 'class') throw refuse('online_class_folder')
  if (state.kind === 'inside') throw refuse('inside_class_folder')
  if (state.kind === 'occupied') throw refuse('folder_occupied')
  const planIds = items.filter((file) => isPlanName(file.name)).map((file) => file.id)
  return {
    folder: { id: folderId, name: found.name, isShared: found.shared === true, planIds },
  }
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

/** Reads a plan from the folder. Throws InvalidFileError saying what Gemini has to correct. */
export async function previewPlan(folder: FreeFolder, fileId: string): Promise<ChosenPlan> {
  const drive = new ClassDrive()
  const { parents } = await drive.get(fileId)
  const isInside = parents
    ? parents.includes(folder.id)
    : (await drive.listFolder(folder.id)).some((file) => file.id === fileId)
  if (!isInside) throw refuse('plan_outside_folder')
  const { file, plan } = await requirePlan(drive, fileId)
  const used = (await drive.listFolders()).find((f) => f.appProperties?.losPlan === fileId)
  return {
    folder,
    existing: used && foundClass(used),
    fileId,
    modified: file.modifiedTime,
    plan,
    fileCount: listClassFiles(plan).filter((f) => f.file_type !== 'folder').length,
  }
}

/** Shows the class on this device. Its files follow with the next sync. */
async function save(folderId: string, planned: PlannedClass): Promise<void> {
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

/**
 * Makes the chosen folder a class. `syncClassroom` creates the files, also after an interruption.
 * If another device was faster, this opens the class it made.
 */
export async function createPlannedClass(chosen: ChosenPlan): Promise<string> {
  const { folder, fileId } = chosen
  const state = await inspectFolder(folder.id)
  if ('existingId' in state) return openPlannedClass(folder.id)
  const classId = crypto.randomUUID()
  await new ClassDrive().markFolder(folder.id, {
    losKind: 'private',
    losClass: classId,
    losSlot: ROOT_SLOT,
    losPlan: fileId,
  })
  await save(folder.id, emptyState(classId, folder.id, chosen))
  return folder.id
}

export interface FoundClass {
  folderId: string
  title: string
}

const foundClass = ({ id, name }: DriveFile): FoundClass => ({
  folderId: id,
  title: name.replace(/ - Learning OS$/, ''),
})

/** Private classes in this account's Drive that are not on this device. */
export async function findPlannedClasses(): Promise<FoundClass[]> {
  const folders = await new ClassDrive().listFolders()
  const known = await db.classrooms.bulkGet(folders.map((folder) => folder.id))
  return folders
    .filter((_, i) => !known[i]?.planned)
    .map(foundClass)
}

/** Opens a class this app made earlier, by the ID of its folder, and returns that. */
export async function openPlannedClass(folderId: string): Promise<string> {
  if ((await db.classrooms.get(folderId))?.planned) return folderId
  const drive = new ClassDrive()
  const { losClass, losPlan } = (await drive.get(folderId)).appProperties ?? {}
  if (!losClass || !losPlan) {
    throw new DriveError('not_found', 'No private class in this folder', 'class_not_found')
  }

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
  await save(folderId, state)
  return folderId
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
