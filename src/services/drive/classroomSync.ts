import type { FileType, ProjectManifest, RegistryIndex } from '../../schemas'
import { db, type Classroom, type FileProblem } from '../cache/db'
import { adapterFor, type DriveAdapter } from './adapter'
import { DriveError, InvalidFileError } from './errors'
import { parseFolderId } from './folderLink'
import { hasSession, syncLearnerProgress } from './progressSync'
import { readDriveFile } from './readFile'

const CONCURRENCY = 4
const REGISTRY_FILENAME = '00_Registry_Index.json'

interface FileRef {
  fileId: string
  filename: string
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

/** Classes that Gemini listed in 00_Registry_Index.json. A device may still have one. */
export const isOldClass = ({ mode, planned }: Classroom) =>
  mode !== 'demo' && mode !== 'cloud' && !planned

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

/**
 * Downloads the refs whose cached version is missing or different and returns the files that
 * failed. A failed file keeps its old cached copy and is retried on the next sync. Problems that
 * affect every file (sign-in, network, rate limit) are thrown instead.
 */
async function downloadStale(
  adapter: DriveAdapter,
  classroomId: string,
  refs: FileRef[],
  { force = false } = {},
): Promise<FileProblem[]> {
  const keys = refs.map((ref): [string, string] => [classroomId, ref.fileId])
  const cached = await db.cachedFiles.bulkGet(keys)
  const jobs = refs
    .map((ref, i) => ({ ref, cached: cached[i] }))
    .filter((job) => force || job.cached?.version !== job.ref.version)

  const problems: FileProblem[] = []
  await forEachLimited(jobs, async ({ ref, cached }) => {
    const { fileId, fileType, filename, version } = ref
    try {
      const file = await readDriveFile(adapter, { fileId, fileType, filename, raw: cached?.raw })
      await db.cachedFiles.put({ classroomId, fileId, fileType, version, ...file })
    } catch (error) {
      if (error instanceof InvalidFileError) problems.push(error.problem)
      else if (
        error instanceof DriveError &&
        ['not_found', 'forbidden', 'http'].includes(error.code)
      ) {
        problems.push({ filename, issues: [{ path: '', message: error.message }] })
      } else throw error
    }
  })
  return problems
}

/** Opens a private class this app made, from a link to its folder or the ID. */
export async function addClassroom(link: string): Promise<Classroom> {
  const { openPlannedClass } = await import('../planned/open')
  return syncClassroom(await openPlannedClass(parseFolderId(link)))
}

async function addDemo(id: string, registryFileId: string): Promise<void> {
  if (await db.classrooms.get(id)) return void (await syncClassroom(id))
  const adapter = await adapterFor({ mode: 'demo' })
  const { data: registry } = await readDriveFile(adapter, {
    fileId: registryFileId,
    fileType: 'registry_index',
    filename: REGISTRY_FILENAME,
  })
  const { data: manifest } = await readDriveFile(adapter, {
    fileId: registry.manifest_file_id,
    fileType: 'project_manifest',
    filename: '00_Project_Manifest.json',
  })
  await db.classrooms.put({
    id,
    mode: 'demo',
    readOnly: true,
    ...manifestFields(manifest),
    registryFileId,
    progressFileId: registry.logs.learner_progress_file_id,
    revision: registry.revision,
    addedAt: new Date().toISOString(),
    lastSyncedAt: null,
    problems: [],
  })
  // Its progress exists nowhere else, so ask the browser not to evict it.
  void globalThis.navigator?.storage?.persist?.()
  await syncClassroom(id)
}

const running = new Map<string, Promise<Classroom>>()

/**
 * Brings a classroom up to date. When nothing changed this costs one request.
 * `force` downloads everything again.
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
  const classroom = await requireClassroom(id)
  if (classroom.planned) return (await import('../planned/sync')).syncPlanned(id, force)
  if (isOldClass(classroom)) {
    throw new DriveError('not_found', 'Classes with a registry are not supported', 'old_class')
  }
  const adapter = await adapterFor(classroom)
  const cached = await db.cachedFiles.get([id, classroom.registryFileId])
  let registry
  try {
    registry = await readDriveFile(adapter, {
      fileId: classroom.registryFileId,
      fileType: 'registry_index',
      filename: REGISTRY_FILENAME,
      raw: cached?.raw,
    })
  } catch (error) {
    if (!(error instanceof InvalidFileError)) throw error
    await db.classrooms.update(id, { problems: [error.problem] })
    return requireClassroom(id)
  }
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

  // Lessons of other weeks are left for prefetchWeek unless this device already has them.
  const cachedIds = new Set(cached.map((f) => f.fileId))
  const wanted = refs.filter(
    (ref) =>
      ref.fileType !== 'lesson' || ref.week === current_week || cachedIds.has(ref.fileId),
  )
  const problems = await downloadStale(adapter, id, wanted, { force })
  const hasProgress = cached.some((f) => f.fileId === classroom.progressFileId)
  if (classroom.mode === 'demo') {
    const progress = await downloadStale(adapter, id, [progressRef(registry.data)], { force })
    problems.push(...progress)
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
  })
  return requireClassroom(id)
}

/** Downloads all lessons of a week so it can be studied offline. */
export async function prefetchWeek(classroomId: string, week: number): Promise<void> {
  const classroom = await requireClassroom(classroomId)
  const registry = await db.cachedFiles.get([classroomId, classroom.registryFileId])
  if (registry?.data.file_type !== 'registry_index') return
  // A private class gets every week with a sync.
  if (classroom.planned || isOldClass(classroom)) return
  const refs = curriculumRefs(registry.data).filter((ref) => ref.week === week)
  const problems = await downloadStale(await adapterFor(classroom), classroomId, refs)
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
  if (classroom.planned || isOldClass(classroom)) return classroom.problems
  const registry = await db.cachedFiles.get([classroomId, classroom.registryFileId])
  if (registry?.data.file_type !== 'registry_index') return []
  const adapter = await adapterFor(classroom)
  return downloadStale(adapter, classroomId, agentLogRefs(registry.data))
}

export async function addDemoClassrooms(): Promise<void> {
  const { demoRegistries } = await import('./demoAdapter')
  await Promise.all([...demoRegistries].map(([id, registryId]) => addDemo(id, registryId)))
}
