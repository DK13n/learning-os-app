import { validateDriveFile, type DriveFile, type FileType } from '../../schemas'
import type { DriveAdapter } from './adapter'
import { InvalidFileError } from './errors'
import { parseDriveJson } from './parseJson'

export { parseDriveJson }

/** Reads, parses and validates one file, or throws InvalidFileError describing what is wrong. */
export async function readDriveFile<T extends FileType>(
  adapter: DriveAdapter,
  target: { fileId: string; fileType: T; filename: string; raw?: boolean },
) {
  const { fileId, fileType, filename } = target
  const { text, raw } = await adapter.read(fileId, target.raw)
  const invalid = (path: string, message: string) =>
    new InvalidFileError({ filename, issues: [{ path, message }] })

  let json: unknown
  try {
    json = parseDriveJson(text)
  } catch (error) {
    throw invalid('', (error as Error).message)
  }
  const result = validateDriveFile(filename, json)
  if (!result.ok) throw new InvalidFileError({ filename, issues: result.issues })
  if (result.file.file_type !== fileType) {
    throw invalid('file_type', `Expected ${fileType}, found ${result.file.file_type}`)
  }
  return {
    data: result.file as Extract<DriveFile, { file_type: T }>,
    raw,
    bytes: new TextEncoder().encode(text).length,
  }
}
