import { validateDriveFile, type DriveFile, type FileType } from '../../schemas'
import type { DriveAdapter } from './adapter'
import { InvalidFileError } from './errors'

const INVISIBLE = /\uFEFF|\u200B|\u200C|\u200D|\u2060/g

/**
 * Parses the text of a Drive JSON file. Only text that does not parse as it is loses its
 * zero-width characters and ``` fence, because emoji inside strings need zero-width joiners.
 */
export function parseDriveJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, '').trim())
  } catch (error) {
    const clean = text.replace(INVISIBLE, '').trim()
    try {
      return JSON.parse(clean)
    } catch {
      // Report the first error unless a fence is the problem.
    }
    const fenced = clean.match(/^```\w*\s*\n([\s\S]*?)\n?\s*```$/)?.[1]
    if (fenced === undefined) throw error
    return JSON.parse(fenced)
  }
}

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
