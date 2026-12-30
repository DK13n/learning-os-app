import type { TokenRow } from './account'
import type { ClassFile } from './content/classFiles'

/** What a run reads about a class, and what its parts share. */

/** Shorter than the schedule's minute, so that a class is due again at every run. */
export const SOON_MS = 50_000
export const iso = (ms: number) => new Date(ms).toISOString()
export const isFile = (file: Pick<ClassFile, 'file_type'>) => file.file_type !== 'folder'

export interface ClassRow extends TokenRow {
  class_id: string
  status: string
  course_plan: string
  course_plan_file_id: string
  created_at: string
  owner_id: string
  email: string
  name: string | null
  plan_modified_time: string
  plan_issues: string
  last_error: string | null
  last_scan_at: string | null
  next_scan_at: string
  scan_pending: number
  map_dirty: number
  manifest_dirty: number
  map_revision: number
  map_hash: string | null
  feedback_version: number
  feedback_written: number
  progress_version: number
  progress_written: number
  progress_written_at: string
  /** Feedback Gemini still has to decide about, or whose lesson it still has to repair. */
  pending_feedback: number
  /** What the owner set in the app, as JSON. Null while the manifest decides. */
  notification_config: string | null
  /** JSON array of the guidelines the owner turned off. */
  disabled_guidelines: string
  unfinished_runs: number
}

export interface SlotRow extends ClassFile {
  file_id: string | null
  drive_modified_time: string
  errors: string
  in_plan: number
  published_at: string | null
  content_hash: string | null
  known_ids: string
}

export interface ContentRow {
  slot_key: string
  json: string
}

/**
 * SQL for `next_run_at`: the given time, or the next run while files are waiting to be written.
 * It looks at the row as it is now, because members can send feedback during a run.
 */
export const nextRunSql = (isMapDirty = 'map_dirty OR manifest_dirty') =>
  `CASE WHEN ${isMapDirty} OR feedback_version != feedback_written
     THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+${SOON_MS / 1000} seconds') ELSE ? END`

/** After writing a file: when to look for changes, or at the next run if that is due already. */
export function nextRunAt({ next_scan_at }: ClassRow): string {
  const soon = iso(Date.now() + SOON_MS)
  return next_scan_at > soon ? next_scan_at : soon
}
