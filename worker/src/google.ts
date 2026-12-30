import { isLocal, type Env } from './env'
import { ApiError } from './http'

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
export const DOC = 'application/vnd.google-apps.document'
export const FOLDER = 'application/vnd.google-apps.folder'

/** Google's answer was a failure. Never carries its body, which may repeat a token. */
export class GoogleError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string,
  ) {
    super(`Google ${status} ${reason}`)
  }
}

function endpoints(env: Env) {
  const fake = env.GOOGLE_FAKE_ORIGIN && isLocal(env) ? env.GOOGLE_FAKE_ORIGIN : undefined
  return {
    consent: fake ? `${fake}/auth` : 'https://accounts.google.com/o/oauth2/v2/auth',
    token: `${fake ?? 'https://oauth2.googleapis.com'}/token`,
    revoke: `${fake ?? 'https://oauth2.googleapis.com'}/revoke`,
    files: `${fake ?? 'https://www.googleapis.com'}/drive/v3/files`,
    upload: `${fake ?? 'https://www.googleapis.com'}/upload/drive/v3/files`,
  }
}

const TIMEOUT_MS = 20_000

async function call(url: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (response.ok) return response
  const body = (await response.json().catch(() => null)) as {
    error?: string | { errors?: { reason?: string }[]; status?: string }
  } | null
  const error = body?.error
  const reason = typeof error === 'string' ? error : (error?.errors?.[0]?.reason ?? error?.status)
  throw new GoogleError(response.status, reason ?? 'unknown')
}

// ------ OAuth

export const redirectUri = (env: Env) => `${env.APP_ORIGIN}/api/drive/callback`

export function consentUrl(
  env: Env,
  state: string,
  challenge: string,
  withDrive: boolean,
): string {
  const params = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(env),
    response_type: 'code',
    scope: `openid email profile${withDrive ? ` ${DRIVE_SCOPE}` : ''}`,
    // `offline` with `consent` makes Google return a refresh token every time.
    ...(withDrive
      ? { access_type: 'offline', prompt: 'consent' }
      : { prompt: 'select_account' }),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  })
  return `${endpoints(env).consent}?${params}`
}

export interface Identity {
  sub: string
  email: string
  name?: string
}

/** Reads an ID token that came straight from Google over TLS, so its signature is not checked. */
function identityFrom(idToken: string, env: Env): Identity {
  const payload = idToken.split('.')[1] ?? ''
  const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )
  const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>
  const { iss, aud, exp, sub, email, email_verified, name } = claims
  const trusted =
    (iss === 'https://accounts.google.com' || iss === 'accounts.google.com') &&
    aud === env.GOOGLE_CLIENT_ID &&
    typeof exp === 'number' &&
    exp * 1000 > Date.now()
  if (!trusted || typeof sub !== 'string' || typeof email !== 'string' || !email_verified) {
    throw new ApiError(401, 'unauthenticated', 'Google không xác nhận được tài khoản này.')
  }
  return {
    sub,
    email: email.trim().toLowerCase(),
    name: typeof name === 'string' ? name : undefined,
  }
}

const tokenRequest = (env: Env, params: Record<string, string>) =>
  call(endpoints(env).token, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      ...params,
    }),
  })

export async function exchangeCode(env: Env, code: string, verifier: string) {
  const response = await tokenRequest(env, {
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri(env),
  })
  const token = (await response.json()) as {
    refresh_token?: string
    id_token?: string
    scope?: string
  }
  return {
    refreshToken: token.refresh_token,
    identity: identityFrom(token.id_token ?? '', env),
    // People can untick Drive on Google's consent screen.
    hasDrive: (token.scope ?? '').split(' ').includes(DRIVE_SCOPE),
  }
}

/** Throws GoogleError with reason `invalid_grant` when the owner has to connect again. */
export async function refreshAccessToken(env: Env, refreshToken: string) {
  const response = await tokenRequest(env, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
  const token = (await response.json()) as { access_token: string; expires_in: number }
  return { token: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 }
}

export async function revokeToken(env: Env, token: string): Promise<void> {
  await call(endpoints(env).revoke, { method: 'POST', body: new URLSearchParams({ token }) })
}

// ------ Drive

export interface DriveFile {
  id: string
  name: string
  mimeType: string
  modifiedTime: string
  trashed?: boolean
  appProperties?: Record<string, string>
  /** Absent if the app may open the file but not its folder. */
  parents?: string[]
  shared?: boolean
}

const FIELDS = 'id,name,mimeType,modifiedTime,trashed,appProperties,parents,shared'

export class Drive {
  private readonly headers: { Authorization: string }
  private readonly url: ReturnType<typeof endpoints>

  constructor(env: Env, accessToken: string) {
    this.headers = { Authorization: `Bearer ${accessToken}` }
    this.url = endpoints(env)
  }

  /** Files this app created for one class, found by the private mark it gave them. */
  listClass = (classId: string) =>
    this.list(`appProperties has { key='losClass' and value='${classId}' }`)

  /** What the app can see in a folder: files it made, and files the owner chose for it. */
  listFolder = (folderId: string) => this.list(`'${folderId}' in parents and trashed = false`)

  private async list(q: string): Promise<DriveFile[]> {
    const files: DriveFile[] = []
    let pageToken = ''
    do {
      const params = new URLSearchParams({
        q,
        fields: `nextPageToken,files(${FIELDS})`,
        pageSize: '1000',
      })
      if (pageToken) params.set('pageToken', pageToken)
      const response = await call(`${this.url.files}?${params}`, { headers: this.headers })
      const page = (await response.json()) as { files: DriveFile[]; nextPageToken?: string }
      files.push(...page.files)
      pageToken = page.nextPageToken ?? ''
    } while (pageToken)
    return files
  }

  async get(fileId: string): Promise<DriveFile> {
    const response = await call(`${this.url.files}/${fileId}?fields=${FIELDS}`, {
      headers: this.headers,
    })
    return response.json()
  }

  /** Makes a folder the owner chose the folder of a class. */
  async markFolder(folderId: string, appProperties: Record<string, string>): Promise<void> {
    await call(`${this.url.files}/${folderId}?fields=id`, {
      method: 'PATCH',
      headers: { ...this.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ appProperties }),
    })
  }

  async readText(file: DriveFile): Promise<string> {
    const path = file.mimeType === DOC ? 'export?mimeType=text/plain' : '?alt=media'
    const separator = file.mimeType === DOC ? '/' : ''
    const url = `${this.url.files}/${file.id}${separator}${path}`
    return (await call(url, { headers: this.headers })).text()
  }

  async createFolder(
    name: string,
    appProperties: Record<string, string>,
    parent?: string,
  ): Promise<DriveFile> {
    const response = await call(`${this.url.files}?fields=${FIELDS}`, {
      method: 'POST',
      headers: { ...this.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: FOLDER,
        parents: parent && [parent],
        appProperties,
      }),
    })
    return response.json()
  }

  /** Creates a Google Doc with its text in one request, so it is never empty. */
  async createDoc(
    name: string,
    text: string,
    parent: string,
    appProperties: Record<string, string>,
  ): Promise<DriveFile> {
    const boundary = `los-${crypto.randomUUID()}`
    const metadata = JSON.stringify({ name, mimeType: DOC, parents: [parent], appProperties })
    const body = [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`,
      `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${text}\r\n`,
      `--${boundary}--`,
    ].join('')
    const response = await call(`${this.url.upload}?uploadType=multipart&fields=${FIELDS}`, {
      method: 'POST',
      headers: { ...this.headers, 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    })
    return response.json()
  }

  /** Replaces the whole text of a Google Doc. */
  async updateDoc(fileId: string, text: string): Promise<void> {
    await call(`${this.url.upload}/${fileId}?uploadType=media&fields=id`, {
      method: 'PATCH',
      headers: { ...this.headers, 'Content-Type': 'text/plain; charset=UTF-8' },
      body: text,
    })
  }
}
