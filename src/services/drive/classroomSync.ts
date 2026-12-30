import type { FileType, ProjectManifest, RegistryIndex } from '../../schemas'
import { db, type Classroom, type ConnectionMode, type FileProblem, type LockedFile } from '../cache/db'
import { adapterFor, type DriveAdapter } from './adapter'
import { hasGoogleApiKey } from './config'
import { DriveError, InvalidFileError } from './errors'
import { parseFolderId } from './folderLink'
import { hasFullAccess, isSignedIn } from './googleAuth'
import { canWrite, hasSession, syncLearnerProgress } from './progressSync'
import { readDriveFile } from './readFile'

const CONCURRENCY = 4
export const REGISTRY_FILENAME = '00_Registry_Index.json'

interface FileRef extends LockedFile {
  fileType: FileType
  version: string
  week?: number
}

/** Every curriculum file the registry points to, with the version it should have. */
function curriculumRefs(registry: RegistryIndex): FileRef[] {
  const version = (updatedAt: unknown) =>
    typeof updatedAt === 'string' ? updatedAt : `rev:${registry.revision}`
  const refs: FileRef[] = [
    {
      fileId: registry.manifest_file_id,
      fileType: 'project_manifest',
      filename: '00_Project_Manifest.json',
      version: version(registry.manifest_updated_at),
    },
  ]
  for (const week of registry.weeks) {
    refs.push({
      fileId: week.plan_file_id,
      fileType: 'weekly_plan',
      filename: `W${String(week.week_number).padStart(2, '0')}_plan.json`,
      version: version(week.plan_updated_at),
    })
    for (const lesson of week.lessons) {
      if (!lesson.file_id) continue
      refs.push({
        fileId: lesson.file_id,
        fileType: 'lesson',
        filename: `${lesson.lesson_id}_lesson.json`,
        version: version(lesson.updated_at),
        week: week.week_number,
      })
    }
  }
  for (const bank of registry.exercise_banks) {
    refs.push({
      fileId: bank.file_id,
      fileType: 'exercise_bank',
      filename: `${bank.group_slug}_bank.json`,
      version: version(bank.updated_at),
    })
  }
  return refs
}

/** The logs written by the agents, which are only fetched to be looked at. */
function agentLogRefs({ logs, revision }: RegistryIndex): FileRef[] {
  const files = [
    [logs.qa_audit_log_file_id, 'qa_audit_log'],
    [logs.content_ledger_file_id, 'content_ledger'],
    [logs.pipeline_config_file_id, 'pipeline_config'],
  ] as const
  return files.map(([fileId, fileType]) => ({
    fileId,
    fileType,
    filename: `${fileType}.json`,
    version: `rev:${revision}`,
  }))
}

const progressRef = (registry: RegistryIndex): FileRef => ({
  fileId: registry.logs.learner_progress_file_id,
  fileType: 'learner_progress',
  filename: 'learner_progress.json',
  version: 'demo',
})

/** Every file of the class except the registry itself. */
export const allFiles = (registry: RegistryIndex): LockedFile[] => [
  ...curriculumRefs(registry),
  progressRef(registry),
  ...agentLogRefs(registry),
]

/** Private folders opened with the shared Client ID, which reaches only files chosen in Picker. */
const opensChosenFiles = (mode: ConnectionMode) => mode === 'google' && !hasFullAccess()

const isMissing = (error: unknown) =>
  error instanceof DriveError && ['not_found', 'forbidden'].includes(error.code)

const manifestFields = (manifest: ProjectManifest) => ({
  projectId: manifest.project_id,
  title: manifest.title,
  subtitle: manifest.subtitle,
  subjectDomain: manifest.subject_domain,
  icon: manifest.icon,
  themeColor: manifest.theme_color,
})

/** Runs `work` over `items`, a few at a time. */
async function forEachLimited<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const remaining = items.values()
  const worker = async () => {
    for (const item of remaining) await work(item)
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
}

interface DownloadResult {
  problems: FileProblem[]
  /** Files Drive hides because the learner has not chosen them yet. */
  locked: LockedFile[]
}

/**
 * Downloads the refs whose cached version is missing or different and returns the files that
 * failed. A failed file keeps its old cached copy and is retried on the next sync. Problems that
 * affect every file (sign-in, network, rate limit) are thrown instead.
 */
async function downloadStale(
  adapter: DriveAdapter,
  classroomId: string,
  refs: FileRef[],
  { force = false, choosable = false } = {},
): Promise<DownloadResult> {
  const keys = refs.map((ref): [string, string] => [classroomId, ref.fileId])
  const cached = await db.cachedFiles.bulkGet(keys)
  const jobs = refs
    .map((ref, i) => ({ ref, cached: cached[i] }))
    .filter((job) => force || job.cached?.version !== job.ref.version)

  const problems: FileProblem[] = []
  const locked: LockedFile[] = []
  await forEachLimited(jobs, async ({ ref, cached }) => {
    const { fileId, fileType, filename, version } = ref
    try {
      const file = await readDriveFile(adapter, { fileId, fileType, filename, raw: cached?.raw })
      await db.cachedFiles.put({ classroomId, fileId, fileType, version, ...file })
    } catch (error) {
      if (error instanceof InvalidFileError) problems.push(error.problem)
      else if (choosable && error instanceof DriveError && error.code === 'not_found') {
        locked.push({ fileId, filename })
      } else if (
        error instanceof DriveError &&
        ['not_found', 'forbidden', 'http'].includes(error.code)
      ) {
        problems.push({ filename, issues: [{ path: '', message: error.message }] })
      } else throw error
    }
  })
  return { problems, locked }
}

/** Adds a classroom from a folder link or ID and downloads its first files. */
export async function addClassroom(link: string, mode?: ConnectionMode): Promise<Classroom> {
  const id = mode === 'demo' ? link : parseFolderId(link)
  const existing = await db.classrooms.get(id)
  if (existing && (!mode || mode === existing.mode)) return syncClassroom(id)
  if (mode === 'google') return connectSignedIn(id, existing)
  if (mode) return connect(id, mode, existing)
  if (isSignedIn() || !hasGoogleApiKey()) {
    try {
      return await connectSignedIn(id)
    } catch (error) {
      const isUnknown = error instanceof DriveError && error.code === 'private_folder'
      if (!isUnknown && !isMissing(error)) throw error
      // Without a registry it may still be a private class that this app made.
      const { openPlannedClass } = await import('../planned/open')
      const planned = isSignedIn() ? await openPlannedClass(id) : undefined
      if (!planned) throw error
      return syncClassroom(id)
    }
  }
  try {
    return await connect(id, 'public')
  } catch (error) {
    // Without sign-in, Drive reports a private folder as empty or missing.
    if (isMissing(error)) {
      throw new DriveError('auth_required', 'This folder is private or does not exist')
    }
    throw error
  }
}

/**
 * For sessions that cannot open whole folders themselves: reads with the API key if the folder is
 * public, otherwise with the files the learner has chosen. `private_folder` means they have to
 * choose first, see `openPrivateFolder`.
 */
async function connectLimited(id: string, existing?: Classroom): Promise<Classroom> {
  for (const mode of hasGoogleApiKey() ? (['public', 'google'] as const) : (['google'] as const)) {
    try {
      return await connect(id, mode, existing)
    } catch (error) {
      if (!isMissing(error)) throw error
    }
  }
  throw new DriveError('private_folder', 'This folder is private or does not exist')
}

/**
 * Signing in only helps those who can write progress. Viewers of a public folder use the API key
 * instead, so their classroom keeps syncing after the Google session ends.
 */
async function connectSignedIn(id: string, existing?: Classroom): Promise<Classroom> {
  if (!hasFullAccess()) return connectLimited(id, existing)
  const classroom = await connect(id, 'google', existing)
  if (!classroom.readOnly || !hasGoogleApiKey()) return classroom
  try {
    return await connect(id, 'public', classroom)
  } catch (error) {
    if (error instanceof DriveError) return classroom
    throw error
  }
}

export async function connect(
  id: string,
  mode: ConnectionMode,
  existing?: Classroom,
  knownRegistryId?: string,
): Promise<Classroom> {
  const adapter = await adapterFor({ mode })
  const registryFileId = knownRegistryId ?? (await adapter.findRegistry(id))
  const registry = await readDriveFile(adapter, {
    fileId: registryFileId,
    fileType: 'registry_index',
    filename: REGISTRY_FILENAME,
  })
  const manifestRef = curriculumRefs(registry.data)[0]!
  const manifest = await readDriveFile(adapter, {
    fileId: manifestRef.fileId,
    fileType: 'project_manifest',
    filename: manifestRef.filename,
  })
  const progressFileId = registry.data.logs.learner_progress_file_id
  const classroom: Classroom = {
    id,
    mode,
    readOnly: mode === 'demo' || !isSignedIn() || !(await canWrite(progressFileId)),
    learnerEmail: existing?.learnerEmail,
    progressSyncedAt: existing?.progressSyncedAt,
    ...manifestFields(manifest.data),
    registryFileId,
    progressFileId,
    revision: registry.data.revision,
    addedAt: existing?.addedAt ?? new Date().toISOString(),
    lastSyncedAt: null,
    problems: [],
  }
  await db.transaction('rw', db.classrooms, db.cachedFiles, async () => {
    await db.classrooms.put(classroom)
    await db.cachedFiles.put({
      classroomId: id,
      fileId: manifestRef.fileId,
      fileType: 'project_manifest',
      version: manifestRef.version,
      ...manifest,
    })
  })
  // Read-only progress exists nowhere else, so ask the browser not to evict it.
  void globalThis.navigator?.storage?.persist?.()
  return applyRegistry(adapter, classroom, registry, false)
}

const running = new Map<string, Promise<Classroom>>()

/**
 * Brings a classroom up to date. When nothing changed this costs one Drive request.
 * `force` downloads everything again and re-checks whether progress can be written.
 */
export function syncClassroom(id: string, { force = false } = {}): Promise<Classroom> {
  const key = `${id}:${force}`
  const current = running.get(key)
  if (current) return current
  const promise = syncOnce(id, force).finally(() => running.delete(key))
  running.set(key, promise)
  return promise
}

async function requireClassroom(id: string): Promise<Classroom> {
  const classroom = await db.classrooms.get(id)
  if (!classroom) throw new Error(`Unknown classroom ${id}`)
  return classroom
}

async function syncOnce(id: string, force: boolean): Promise<Classroom> {
  let classroom = await requireClassroom(id)
  if (classroom.planned) return (await import('../planned/sync')).syncPlanned(id, force)
  const adapter = await adapterFor(classroom)
  const cached = await db.cachedFiles.get([id, classroom.registryFileId])
  const readRegistry = (fileId: string) =>
    readDriveFile(adapter, {
      fileId,
      fileType: 'registry_index',
      filename: REGISTRY_FILENAME,
      raw: cached?.raw,
    })
  let registry
  try {
    registry = await readRegistry(classroom.registryFileId)
  } catch (error) {
    if (error instanceof InvalidFileError) {
      await db.classrooms.update(id, { problems: [error.problem] })
      return requireClassroom(id)
    }
    if (!(error instanceof DriveError) || error.code !== 'not_found') throw error
    if (classroom.mode === 'cloud') throw error
    // Another account, or a classroom added with a Client ID that could open whole folders.
    if (opensChosenFiles(classroom.mode)) return connectLimited(id, classroom)
    // The agent may have recreated the file under a new ID.
    const registryFileId = await adapter.findRegistry(id)
    await db.cachedFiles.delete([id, classroom.registryFileId])
    await db.classrooms.update(id, { registryFileId })
    registry = await readRegistry(registryFileId)
  }
  const progressFileId = registry.data.logs.learner_progress_file_id
  // Every member of a class in the online store may save their progress.
  if (classroom.mode !== 'cloud' && (force || progressFileId !== classroom.progressFileId)) {
    const isNew = progressFileId !== classroom.progressFileId
    const readOnly = isSignedIn()
      ? classroom.mode === 'demo' || !(await canWrite(progressFileId))
      : isNew || classroom.readOnly
    await db.classrooms.update(id, { progressFileId, readOnly })
  }
  classroom = await requireClassroom(id)
  return applyRegistry(adapter, classroom, registry, force)
}

async function applyRegistry(
  adapter: DriveAdapter,
  classroom: Classroom,
  registry: { data: RegistryIndex; raw: boolean; bytes: number },
  force: boolean,
): Promise<Classroom> {
  const { id } = classroom
  const { revision, current_week } = registry.data
  await db.cachedFiles.put({
    classroomId: id,
    fileId: classroom.registryFileId,
    fileType: 'registry_index',
    version: `rev:${revision}`,
    ...registry,
  })

  const refs = curriculumRefs(registry.data)
  const cached = await db.cachedFiles.where({ classroomId: id }).toArray()
  const listed = new Set([...refs, ...agentLogRefs(registry.data)].map((ref) => ref.fileId))
  await db.cachedFiles.bulkDelete(
    cached
      .filter((f) => !listed.has(f.fileId))
      .filter((f) => !['registry_index', 'learner_progress'].includes(f.fileType))
      .map((f): [string, string] => [id, f.fileId]),
  )

  const choosable = opensChosenFiles(classroom.mode)
  // Lessons of other weeks are left for prefetchWeek unless this device already has them. Where
  // files must be chosen, all are fetched: only that shows which ones still need permission.
  const cachedIds = new Set(cached.map((f) => f.fileId))
  const wanted = refs.filter(
    (ref) =>
      choosable || ref.fileType !== 'lesson' || ref.week === current_week || cachedIds.has(ref.fileId),
  )
  const { problems, locked } = await downloadStale(adapter, id, wanted, { force, choosable })
  // Nothing else can become locked while the registry stays the same.
  const mayLock =
    force || !classroom.lastSyncedAt || revision !== classroom.revision || classroom.locked?.length
  if (choosable && mayLock) locked.push(...(await lockedLogs(adapter, classroom, registry.data, cachedIds)))

  const hasProgress = cached.some((f) => f.fileId === classroom.progressFileId)
  if (classroom.mode === 'demo') {
    const progress = await downloadStale(adapter, id, [progressRef(registry.data)], { force })
    problems.push(...progress.problems)
  } else if (!classroom.readOnly && hasSession(classroom) && (force || !hasProgress || revision !== classroom.revision)) {
    try {
      await syncLearnerProgress(id)
    } catch (error) {
      if (!(error instanceof InvalidFileError)) throw error
      problems.push(error.problem)
    }
  }

  const manifest = await db.cachedFiles.get([id, registry.data.manifest_file_id])
  await db.classrooms.update(id, {
    ...(manifest?.data.file_type === 'project_manifest' ? manifestFields(manifest.data) : {}),
    revision,
    lastSyncedAt: new Date().toISOString(),
    problems,
    locked,
  })
  return requireClassroom(id)
}

/** Logs and the progress file are not part of a normal sync, so their access is checked here. */
async function lockedLogs(
  adapter: DriveAdapter,
  classroom: Classroom,
  registry: RegistryIndex,
  cachedIds: Set<string>,
): Promise<LockedFile[]> {
  const files: LockedFile[] = agentLogRefs(registry).filter((ref) => !cachedIds.has(ref.fileId))
  if (classroom.readOnly) files.push(progressRef(registry))
  return findLocked(adapter, files)
}

/** Which of these files the app cannot open with this account yet. */
export async function findLocked(
  adapter: DriveAdapter,
  files: LockedFile[],
): Promise<LockedFile[]> {
  const locked = new Set<LockedFile>()
  await forEachLimited(files, async (file) => {
    try {
      await adapter.info(file.fileId)
    } catch (error) {
      if (!(error instanceof DriveError) || error.code !== 'not_found') throw error
      locked.add(file)
    }
  })
  return files.filter((file) => locked.has(file)).map(({ fileId, filename }) => ({ fileId, filename }))
}

/** Downloads all lessons of a week so it can be studied offline. */
export async function prefetchWeek(classroomId: string, week: number): Promise<void> {
  const classroom = await requireClassroom(classroomId)
  const registry = await db.cachedFiles.get([classroomId, classroom.registryFileId])
  if (registry?.data.file_type !== 'registry_index') return
  // Private classrooms get every week with a sync.
  if (classroom.planned || opensChosenFiles(classroom.mode)) return
  const refs = curriculumRefs(registry.data).filter((ref) => ref.week === week)
  const { problems } = await downloadStale(await adapterFor(classroom), classroomId, refs)
  const checked = new Set(refs.map((ref) => ref.filename))
  await db.classrooms
    .where({ id: classroomId })
    .modify((c) => {
      c.problems = [...c.problems.filter((p) => !checked.has(p.filename)), ...problems]
    })
}

/** Downloads the agents' logs if the classroom changed since; returns files that failed. */
export async function fetchLogs(classroomId: string): Promise<FileProblem[]> {
  const classroom = await requireClassroom(classroomId)
  // A sync reads these too.
  if (classroom.planned) return classroom.problems
  const registry = await db.cachedFiles.get([classroomId, classroom.registryFileId])
  if (registry?.data.file_type !== 'registry_index') return []
  const adapter = await adapterFor(classroom)
  const choosable = opensChosenFiles(classroom.mode)
  return (await downloadStale(adapter, classroomId, agentLogRefs(registry.data), { choosable })).problems
}

export async function addDemoClassrooms(): Promise<void> {
  const { demoFolderIds } = await import('./demoAdapter')
  await Promise.all(demoFolderIds.map((id) => addClassroom(id, 'demo')))
}
