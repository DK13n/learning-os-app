import { Dexie, type EntityTable, type Table } from 'dexie'
import type {
  DriveFile,
  ExerciseAttempt,
  FileIssue,
  FileType,
  LessonLog,
  RegisteredLearner,
} from '../../schemas'
import type { PlannedClass } from '../planned/state'

/**
 * How content is read. `google`: from the owner's Drive; `demo`: bundled fixtures; `cloud`: the
 * online store.
 */
export type ConnectionMode = 'google' | 'demo' | 'cloud'

/** The class in the online store, and what the person is in it. */
export interface CloudLink {
  classId: string
  userId: string
  role: 'owner' | 'learner'
  ownerName?: string
  isPaused?: boolean
  /** Feedback waiting for the owner. */
  toReview?: number
}

export interface FileProblem {
  filename: string
  issues: FileIssue[]
}

export interface Classroom {
  /** The Drive folder ID, or made by `cloudClassroomId`. */
  id: string
  mode: ConnectionMode
  /** Set in mode `cloud`. */
  cloud?: CloudLink
  /** Set for a private class whose files this app made from a `course_plan.json`. */
  planned?: PlannedClass
  /** Progress stays on this device: the learner cannot write it. */
  readOnly: boolean
  projectId: string
  title: string
  subtitle?: string
  subjectDomain: string
  icon?: string
  themeColor?: string
  registryFileId: string
  progressFileId: string
  revision: number
  addedAt: string
  lastSyncedAt: string | null
  /** When this device last exchanged progress with Drive. */
  progressSyncedAt?: string
  /** Whose progress this device shows after signing out. */
  learnerEmail?: string
  /** Files that could not be read or validated at the last attempt. */
  problems: FileProblem[]
}

export interface CachedFile {
  classroomId: string
  fileId: string
  fileType: FileType
  /** Registry `updated_at`, or `rev:N` where the registry gives no timestamp. */
  version: string
  /** True for a plain .json file, false for a Google Doc. */
  raw: boolean
  bytes: number
  data: DriveFile
}

export type ProgressDelta =
  | { kind: 'attempt'; attempt: ExerciseAttempt }
  | { kind: 'lesson'; log: LessonLog }
  /** Only the given fields change. */
  | { kind: 'learner'; learner: RegisteredLearner }

export interface PendingProgressOp {
  id: number
  classroomId: string
  delta: ProgressDelta
}

export interface ToolCacheEntry {
  key: string
  value: unknown
  fetchedAt: string
}

export type NoteKind = 'note' | 'word' | 'question'

/** What a learner wrote for themself. It stays on this device and never enters a class file. */
export interface Note {
  id: string
  /** Empty for a note made outside a class. */
  classroomId: string
  lessonId?: string
  kind: NoteKind
  /** Markdown, or the word itself. */
  text: string
  /** The meaning of a word. */
  meaning?: string
  /** A question that has been answered. */
  isDone?: boolean
  createdAt: string
  updatedAt: string
}

export const db = new Dexie('learning-os') as Dexie & {
  classrooms: EntityTable<Classroom, 'id'>
  cachedFiles: Table<CachedFile, [string, string]>
  pendingProgressOps: EntityTable<PendingProgressOp, 'id'>
  toolCache: EntityTable<ToolCacheEntry, 'key'>
  notes: EntityTable<Note, 'id'>
}

db.version(1).stores({
  classrooms: 'id, addedAt',
  cachedFiles: '[classroomId+fileId], classroomId, [classroomId+fileType]',
  pendingProgressOps: '++id, classroomId',
  toolCache: 'key',
})
// The date index finds the oldest lookups to drop.
db.version(2).stores({ toolCache: 'key, fetchedAt' })
db.version(3).stores({ notes: 'id, classroomId' })

export async function getCachedFiles<T extends FileType>(classroomId: string, fileType: T) {
  const rows = await db.cachedFiles.where({ classroomId, fileType }).toArray()
  return rows.map((row) => row.data as Extract<DriveFile, { file_type: T }>)
}

export async function cacheBytes(classroomId: string): Promise<number> {
  const rows = await db.cachedFiles.where({ classroomId }).toArray()
  return rows.reduce((sum, row) => sum + row.bytes, 0)
}

/** Drops downloaded content; progress and unsent changes stay. */
export async function clearCachedContent(classroomId: string): Promise<void> {
  await db.cachedFiles
    .where({ classroomId })
    .filter((row) => row.fileType !== 'learner_progress')
    .delete()
}

/**
 * Forgets the classroom on this device, including progress that was never uploaded. The learner's
 * notes stay: there is no other copy, and they show again when the class is opened again.
 */
export async function removeClassroom(classroomId: string): Promise<void> {
  await db.transaction('rw', db.classrooms, db.cachedFiles, db.pendingProgressOps, async () => {
    await db.classrooms.delete(classroomId)
    await db.cachedFiles.where({ classroomId }).delete()
    await db.pendingProgressOps.where({ classroomId }).delete()
  })
}
