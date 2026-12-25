import { z } from 'zod'
import {
  exerciseBankSchema,
  lessonSchema,
  projectManifestSchema,
  registryIndexSchema,
  weeklyPlanSchema,
} from './curriculum'
import {
  contentLedgerSchema,
  learnerProgressSchema,
  pipelineConfigSchema,
  qaAuditLogSchema,
} from './logs'

export * from './blocks'
export * from './common'
export * from './curriculum'
export * from './logs'

export const driveFileSchema = z.discriminatedUnion('file_type', [
  projectManifestSchema,
  registryIndexSchema,
  weeklyPlanSchema,
  lessonSchema,
  exerciseBankSchema,
  contentLedgerSchema,
  learnerProgressSchema,
  qaAuditLogSchema,
  pipelineConfigSchema,
])

export type DriveFile = z.infer<typeof driveFileSchema>
export type FileType = DriveFile['file_type']

export interface FileIssue {
  /** Path into the JSON, e.g. `sections[0].blocks[2].lang`; empty for the root. */
  path: string
  message: string
}

export type FileValidation =
  | { ok: true; filename: string; file: DriveFile }
  | { ok: false; filename: string; issues: FileIssue[] }

/** Validates parsed JSON from Drive, keeping what a diagnostic card needs when it is malformed. */
export function validateDriveFile(filename: string, data: unknown): FileValidation {
  const result = driveFileSchema.safeParse(data)
  if (result.success) return { ok: true, filename, file: result.data }
  return {
    ok: false,
    filename,
    issues: result.error.issues.map((issue) => ({
      path: z.core.toDotPath(issue.path),
      message: issue.message,
    })),
  }
}
