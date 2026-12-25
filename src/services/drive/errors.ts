import type { FileProblem } from '../cache/db'

export type DriveErrorCode =
  | 'auth_required'
  | 'config_missing'
  | 'conflict'
  | 'forbidden'
  | 'http'
  | 'invalid_folder_link'
  | 'network'
  | 'not_found'
  | 'private_folder'
  | 'rate_limited'

export class DriveError extends Error {
  override name = 'DriveError'
  constructor(
    readonly code: DriveErrorCode,
    message: string,
    /** Google's own reason string, e.g. `insufficientFilePermissions`. */
    readonly reason?: string,
  ) {
    super(message)
  }
}

/** A Drive file was fetched but is not the valid JSON document the app expects. */
export class InvalidFileError extends Error {
  override name = 'InvalidFileError'
  constructor(readonly problem: FileProblem) {
    super(`${problem.filename} is not valid`)
  }
}
