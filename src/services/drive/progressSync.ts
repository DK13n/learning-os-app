import {
  normalizeEmail,
  type ExerciseAttempt,
  type LearnerProgress,
  type LessonLog,
  type ProjectManifest,
  type RegisteredLearner,
} from '../../schemas'
import { db, getCachedFiles, type Classroom, type ProgressDelta } from '../cache/db'
import { getCloudAccount } from '../cloud/account'
import { syncCloudProgress } from '../cloud/progress'
import { accountAdapter, type DriveAdapter } from './adapter'
import { DriveError, InvalidFileError } from './errors'
import { getAccount, getAccountEmail, hasFullAccess, isSignedIn, type Account } from './googleAuth'
import { emptyProgress, mergeLearnerProgress } from './progressMerge'
import { readDriveFile } from './readFile'

const PROGRESS_FILENAME = 'learner_progress.json'

/** Marks whose record this is, unless it already says so. */
function labelled(delta: ProgressDelta, email: string): ProgressDelta {
  if (!email || delta.kind === 'learner') return delta
  return delta.kind === 'attempt'
    ? { kind: 'attempt', attempt: { learner_email: email, ...delta.attempt } }
    : { kind: 'lesson', log: { learner_email: email, ...delta.log } }
}

async function queue(classroomId: string, delta: ProgressDelta) {
  const classroom = await db.classrooms.get(classroomId)
  // The Google account in use for Drive may be another one.
  const email = classroom?.mode === 'cloud' ? classroom.learnerEmail : getAccountEmail()
  return db.pendingProgressOps.add({ classroomId, delta: labelled(delta, email ?? '') })
}

/** Saves on this device at once; `syncLearnerProgress` uploads it. */
export const recordAttempt = (classroomId: string, attempt: ExerciseAttempt) =>
  queue(classroomId, { kind: 'attempt', attempt })

export const recordLessonLog = (classroomId: string, log: LessonLog) =>
  queue(classroomId, { kind: 'lesson', log })

/** Whether progress is exchanged with Drive, which needs a Google session. */
export const syncsProgress = ({ mode, readOnly }: Pick<Classroom, 'mode' | 'readOnly'>) =>
  mode !== 'demo' && !readOnly

/** Whether the account that saves this class's progress is signed in. */
export const hasSession = ({ mode, cloud }: Classroom) => {
  if (mode !== 'cloud') return isSignedIn()
  const { isSignedIn: isActive, userId } = getCloudAccount()
  return isActive && userId === cloud?.userId
}

/** Whose progress to show; undefined where nobody ever signed in. */
export const learnerOf = (classroom: Classroom): string | undefined =>
  classroom.mode === 'demo'
    ? undefined
    : (classroom.mode !== 'cloud' && getAccountEmail()) || classroom.learnerEmail

/** The whole class: last known Drive state plus unsent changes. See `learnerView` for one person. */
export async function getProgress(classroomId: string): Promise<LearnerProgress> {
  const classroom = await db.classrooms.get(classroomId)
  if (!classroom) throw new Error(`Unknown classroom ${classroomId}`)
  const [saved] = await getCachedFiles(classroomId, 'learner_progress')
  const ops = await db.pendingProgressOps.where({ classroomId }).sortBy('id')
  const base = saved ?? emptyProgress(classroom.projectId, await startingDifficulty(classroomId))
  return mergeLearnerProgress(
    base,
    ops.map((op) => labelled(op.delta, learnerOf(classroom) ?? '')),
  )
}

async function startingDifficulty(classroomId: string): Promise<number> {
  const [registry] = await getCachedFiles(classroomId, 'registry_index')
  return registry?.weeks[0]?.lessons[0]?.difficulty ?? 3
}

export type FlushResult = 'synced' | 'local_only'

/** `last_active_at` may be this old before it is worth a write of its own. */
const ACTIVE_REFRESH_MS = 3_600_000
const MAX_CONFLICTS = 3
const CLOUD_REFRESH_MS = 10 * 60_000

/** What the progress file should learn about this account; undefined if it is up to date. */
function registration(
  progress: LearnerProgress,
  { email, name }: Account,
): RegisteredLearner | undefined {
  const known = progress.registered_learners?.find((l) => normalizeEmail(l.email) === email)
  const age = Date.now() - (Date.parse(known?.last_active_at ?? '') || 0)
  const upToDate = known?.role && (!name || known.name === name) && age < ACTIVE_REFRESH_MS
  return upToDate ? undefined : { email, name, last_active_at: new Date().toISOString() }
}

/** Adds the signed-in learner to the class or refreshes their record, if that is due. */
export async function registerLearner(classroomId: string): Promise<void> {
  const classroom = await db.classrooms.get(classroomId)
  if (!classroom || !syncsProgress(classroom) || !hasSession(classroom)) return
  if (classroom.mode === 'cloud') {
    // The store knows its members. This looks for results from their other devices.
    const age = Date.now() - (Date.parse(classroom.progressSyncedAt ?? '') || 0)
    if (age >= CLOUD_REFRESH_MS) await syncLearnerProgress(classroomId)
    return
  }
  const [cached] = await getCachedFiles(classroomId, 'learner_progress')
  if (cached && !registration(cached, await getAccount())) return
  await syncLearnerProgress(classroomId)
}

/**
 * Reads the Drive progress file, merges `patch` and all unsent changes into it and writes it back.
 * With nothing to send it only refreshes the cached copy. Changes are stored on this device first
 * and removed after the upload. A classroom that turns out not to be writable becomes read-only
 * and keeps them, so nothing is lost if edit access is granted later.
 */
export async function syncLearnerProgress(
  classroomId: string,
  patch: ProgressDelta[] = [],
): Promise<FlushResult> {
  for (const delta of patch) await queue(classroomId, delta)
  const run = () => syncExclusively(classroomId)
  return navigator.locks.request(`learning-os.progress.${classroomId}`, run)
}

async function syncExclusively(classroomId: string): Promise<FlushResult> {
  const classroom = await db.classrooms.get(classroomId)
  if (!classroom || !syncsProgress(classroom)) return 'local_only'
  if (classroom.mode === 'cloud') {
    await syncCloudProgress(classroom)
    return 'synced'
  }

  const adapter = accountAdapter()
  const account = await getAccount()
  try {
    for (let i = 0; i < MAX_CONFLICTS; i++) {
      if (await readMergeWrite(adapter, classroom, account)) return 'synced'
    }
  } catch (error) {
    if (!(await isWriteDenied(error, adapter, classroom.progressFileId))) throw error
    await db.classrooms.update(classroomId, { readOnly: true })
    return 'local_only'
  }
  throw new DriveError('conflict', 'Other people keep changing the progress file')
}

/** Returns false, having written nothing, if the file changed between reading and writing. */
async function readMergeWrite(
  adapter: DriveAdapter,
  classroom: Classroom,
  account: Account,
): Promise<boolean> {
  const { id: classroomId, progressFileId: fileId } = classroom
  const before = await adapter.info(fileId)
  const cached = await db.cachedFiles.get([classroomId, fileId])
  const remote = await readDriveFile(adapter, {
    fileId,
    fileType: 'learner_progress',
    filename: PROGRESS_FILENAME,
    raw: cached?.raw,
  })
  if (remote.data.project_id !== classroom.projectId) {
    throw new InvalidFileError({
      filename: PROGRESS_FILENAME,
      issues: [{ path: 'project_id', message: `Expected ${classroom.projectId}` }],
    })
  }

  const ops = await db.pendingProgressOps.where({ classroomId }).sortBy('id')
  const deltas = ops.map((op) => labelled(op.delta, account.email))
  const learner = registration(remote.data, account)
  if (learner) {
    const [manifest] = await getCachedFiles(classroomId, 'project_manifest')
    learner.role = before.ownedByMe || isRecipient(manifest, account.email) ? 'owner' : 'learner'
    deltas.unshift({ kind: 'learner', learner })
  }

  let progress = remote.data
  if (deltas.length) {
    const cachedRevision = cached?.data.file_type === 'learner_progress' ? cached.data.revision : 0
    progress = {
      ...mergeLearnerProgress(remote.data, deltas),
      revision: Math.max(cachedRevision, remote.data.revision) + 1,
      updated_at: new Date().toISOString(),
    }
    if ((await adapter.info(fileId)).modifiedTime !== before.modifiedTime) return false
    await adapter.writeProgress(fileId, progress)
  }

  await db.transaction('rw', db.classrooms, db.cachedFiles, db.pendingProgressOps, async () => {
    await db.classrooms.update(classroomId, {
      progressSyncedAt: new Date().toISOString(),
      learnerEmail: account.email,
    })
    await db.cachedFiles.put({
      classroomId,
      fileId,
      fileType: 'learner_progress',
      version: `rev:${progress.revision}`,
      raw: remote.raw,
      bytes: remote.bytes,
      data: progress,
    })
    await db.pendingProgressOps.bulkDelete(ops.map((op) => op.id))
  })
  return true
}

const isRecipient = (manifest: ProjectManifest | undefined, email: string) =>
  normalizeEmail(manifest?.notification_config.recipient_email) === email

const FLUSH_DELAY_MS = 5000
const scheduled = new Map<string, ReturnType<typeof setTimeout>>()

/** Uploads shortly after the last change, so a run of answers costs one upload. */
export function scheduleFlush(classroomId: string, delayMs = FLUSH_DELAY_MS): void {
  clearTimeout(scheduled.get(classroomId))
  const upload = () => {
    scheduled.delete(classroomId)
    syncLearnerProgress(classroomId).catch((error: unknown) => {
      // Stays queued and is shown as unsent; the next flush tries again.
      if (!(error instanceof DriveError || error instanceof InvalidFileError)) console.error(error)
    })
  }
  scheduled.set(classroomId, setTimeout(upload, delayMs))
}

/** Other 403s, such as the Drive API being disabled, must stay visible as errors. */
async function isWriteDenied(error: unknown, adapter: DriveAdapter, fileId: string) {
  // With access to its own files only, the app cannot see what this account did not make.
  if (error instanceof DriveError && error.code === 'not_found') return !hasFullAccess()
  if (!(error instanceof DriveError) || error.code !== 'forbidden') return false
  return error.reason === 'insufficientFilePermissions' || !(await adapter.info(fileId)).canEdit
}

/** True when the learner may write this file. A missing or hidden file counts as not writable. */
export async function canWrite(fileId: string): Promise<boolean> {
  try {
    return (await accountAdapter().info(fileId)).canEdit
  } catch (error) {
    if (error instanceof DriveError && ['not_found', 'forbidden'].includes(error.code)) return false
    throw error
  }
}

/** Uploads every queue that can be uploaded; what fails stays queued for the next try. */
export async function flushAllProgress(): Promise<void> {
  const ids = (await db.pendingProgressOps.orderBy('classroomId').uniqueKeys()) as string[]
  for (const id of ids) {
    try {
      await syncLearnerProgress(id)
    } catch (error) {
      if (!(error instanceof DriveError || error instanceof InvalidFileError)) throw error
    }
  }
}

/** Flushes now and whenever the browser comes back online. Returns a function that stops it. */
export function startProgressAutoFlush(): () => void {
  const flush = () => void flushAllProgress()
  flush()
  window.addEventListener('online', flush)
  return () => window.removeEventListener('online', flush)
}
