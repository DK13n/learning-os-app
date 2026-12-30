import type { ClassFile } from '../../../worker/src/content/classFiles'
import type { CoursePlan } from '../../../worker/src/content/coursePlan'
import type { Guidelines } from '../../../worker/src/content/guidelines'
import type { FileIssue } from '../../schemas'
import type { Inbox } from './inbox'

/**
 * A private class that follows the course plan and write map of the online store, without a server:
 * this browser does what the Worker does there, whenever the app is open. See docs/SPEC.md 3.6.
 */
export interface PlannedFile extends ClassFile {
  /** Null until it has been created. */
  file_id: string | null
  /** Drive's `modifiedTime` of the version read last; empty if it has to be read. */
  modified: string
  errors: FileIssue[]
  /** IDs that later versions have to keep. */
  ids: string[]
  /** False once the course plan dropped it. */
  in_plan: boolean
  /** Set while this device holds a version good enough to study. */
  published_at: string | null
}

export interface PlannedClass {
  /** Marks the files of this class in Drive. */
  classId: string
  coursePlanFileId: string
  plan: CoursePlan
  planModified: string
  /** Why a newer course plan was not taken over. */
  planIssues: FileIssue[]
  createdAt: string
  files: PlannedFile[]
  /** The course plan changed since the manifest was written. */
  manifestDirty: boolean
  guidelines?: Guidelines
  inbox?: Inbox
}

export const newFile = (file: ClassFile): PlannedFile => ({
  ...file,
  file_id: null,
  modified: '',
  errors: [],
  ids: [],
  in_plan: true,
  published_at: null,
})

export const fileOf = ({ files }: PlannedClass, slotKey: string) =>
  files.find((file) => file.slot_key === slotKey)

export const nameOf = ({ path }: ClassFile) => path.split('/').at(-1)!

/** How far creating the files has come; undefined once all of them exist. */
export function creationOf({ files }: PlannedClass): { created: number; total: number } | undefined {
  const created = files.filter((file) => file.file_id).length
  return created < files.length ? { created, total: files.length } : undefined
}
