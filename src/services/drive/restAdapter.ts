import {
  learnerProgressSchema,
  projectManifestSchema,
  type LearnerProgress,
  type ProjectManifest,
} from '../../schemas'
import type { DriveAdapter, DriveFileInfo, DriveText } from './adapter'
import { DriveError } from './errors'
import { forgetAccessToken } from './googleAuth'

type Credential = { token: string } | { apiKey: string }

export const API = 'https://www.googleapis.com/drive/v3/files'
export const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files'
const REGISTRY_NAMES = ['00_Registry_Index.json', '00_Registry_Index']
const MAX_RETRIES = 3
const TIMEOUT_MS = 30_000

const RATE_LIMIT_REASONS = ['rateLimitExceeded', 'userRateLimitExceeded']
const WRONG_FORMAT_REASONS = ['fileNotExportable', 'fileNotDownloadable']

export class RestDriveAdapter implements DriveAdapter {
  constructor(
    private readonly credential: () => Credential,
    private readonly retryDelayMs = 500,
  ) {}

  async findRegistry(folderId: string): Promise<string> {
    const names = REGISTRY_NAMES.map((name) => `name = '${name}'`).join(' or ')
    const response = await this.request(API, {
      q: `'${folderId}' in parents and trashed = false and (${names})`,
      orderBy: 'modifiedTime desc',
      fields: 'files(id)',
      includeItemsFromAllDrives: 'true',
    })
    const { files } = (await response.json()) as { files: { id: string }[] }
    if (!files[0]) {
      throw new DriveError('not_found', '00_Registry_Index.json was not found in this folder')
    }
    return files[0].id
  }

  async read(fileId: string, raw = false): Promise<DriveText> {
    const readAs = async (asRaw: boolean) => {
      const response = asRaw
        ? await this.request(`${API}/${fileId}`, { alt: 'media' })
        : await this.request(`${API}/${fileId}/export`, { mimeType: 'text/plain' })
      return { text: await response.text(), raw: asRaw }
    }
    try {
      return await readAs(raw)
    } catch (error) {
      if (error instanceof DriveError && WRONG_FORMAT_REASONS.includes(error.reason ?? '')) {
        return readAs(!raw)
      }
      throw error
    }
  }

  async info(fileId: string): Promise<DriveFileInfo> {
    const response = await this.request(`${API}/${fileId}`, {
      fields: 'capabilities/canEdit,ownedByMe,modifiedTime,parents',
    })
    const file = (await response.json()) as {
      capabilities?: { canEdit?: boolean }
      ownedByMe?: boolean
      modifiedTime?: string
      parents?: string[]
    }
    return {
      canEdit: file.capabilities?.canEdit === true,
      // Absent for files in shared drives.
      ownedByMe: file.ownedByMe === true,
      modifiedTime: file.modifiedTime ?? '',
      parents: file.parents,
    }
  }

  writeProgress(fileId: string, progress: LearnerProgress): Promise<void> {
    return this.write(fileId, learnerProgressSchema.parse(progress))
  }

  writeManifest(fileId: string, manifest: ProjectManifest): Promise<void> {
    return this.write(fileId, projectManifestSchema.parse(manifest))
  }

  private async write(fileId: string, data: object): Promise<void> {
    const body = JSON.stringify(data, null, 2)
    await this.request(
      `${UPLOAD_API}/${fileId}`,
      { uploadType: 'media' },
      { method: 'PATCH', headers: { 'Content-Type': 'text/plain; charset=UTF-8' }, body },
    )
  }

  protected async request(
    base: string,
    params: Record<string, string>,
    init: { method?: string; headers?: Record<string, string>; body?: string } = {},
  ): Promise<Response> {
    const credential = this.credential()
    const url = new URL(base)
    url.search = new URLSearchParams({ ...params, supportsAllDrives: 'true' }).toString()
    const headers = { ...init.headers }
    if ('token' in credential) headers.Authorization = `Bearer ${credential.token}`
    else url.searchParams.set('key', credential.apiKey)

    for (let attempt = 0; ; attempt++) {
      let response: Response
      try {
        response = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS) })
      } catch {
        throw new DriveError('network', 'Could not reach Google Drive')
      }
      if (response.ok) return response

      const error = await toDriveError(response)
      // Google may have created a file before it failed, and would then create another.
      const mayRepeat = init.method !== 'POST' && response.status >= 500
      const retryable = error.code === 'rate_limited' || mayRepeat
      if (!retryable || attempt === MAX_RETRIES) {
        if (response.status === 401) forgetAccessToken()
        throw error
      }
      const delay = this.retryDelayMs * 2 ** attempt * (1 + Math.random())
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}

async function toDriveError(response: Response): Promise<DriveError> {
  const body = (await response.json().catch(() => undefined)) as
    | { error?: { message?: string; errors?: { reason?: string }[] } }
    | undefined
  const reason = body?.error?.errors?.[0]?.reason
  const message = body?.error?.message ?? `Google Drive answered ${response.status}`
  const { status } = response
  if (status === 429 || (status === 403 && RATE_LIMIT_REASONS.includes(reason ?? ''))) {
    return new DriveError('rate_limited', message, reason)
  }
  // `insufficientPermissions` is about the token's scope, not about the file.
  if (status === 401 || reason === 'insufficientPermissions') {
    return new DriveError('auth_required', message, reason)
  }
  if (status === 403) return new DriveError('forbidden', message, reason)
  if (status === 404) return new DriveError('not_found', message, reason)
  return new DriveError('http', message, reason)
}
