import { decrypt, encrypt, KEY_VERSION, randomToken, sha256 } from './crypto'
import { isLocal, type Env } from './env'
import {
  consentUrl,
  Drive,
  exchangeCode,
  GoogleError,
  refreshAccessToken,
  revokeToken,
  type Identity,
} from './google'
import { ApiError, cookie, readCookie, redirect } from './http'

const SESSION_COOKIE = 'los_session'
const SESSION_DAYS = 30
const OAUTH_COOKIE = 'los_oauth'
const OAUTH_PATH = '/api/drive/callback'

export interface User {
  user_id: string
  email: string
  name: string | null
}

/** With a class, also what the person is in it: null for someone who is not a member. */
export async function requireUser(
  request: Request,
  env: Env,
  classId = '',
): Promise<User & { role: 'owner' | 'learner' | null }> {
  const token = readCookie(request, SESSION_COOKIE)
  const user =
    token &&
    (await env.DB.prepare(
      `SELECT u.user_id, u.email, u.name, m.role FROM sessions s JOIN users u USING (user_id)
         LEFT JOIN members m ON m.user_id = u.user_id AND m.class_id = ?3
       WHERE s.token_hash = ?1 AND s.expires_at > ?2`,
    )
      .bind(await sha256(token), new Date().toISOString(), classId)
      .first<User & { role: 'owner' | 'learner' | null }>())
  if (!user) throw new ApiError(401, 'unauthenticated', 'Bạn cần đăng nhập.')
  return user
}

/** Whether they ever let the app use their Drive, also when that ended since. */
export const hasConnection = async (env: Env, userId: string) =>
  (await env.DB.prepare('SELECT 1 AS n FROM drive_connections WHERE user_id = ?')
    .bind(userId)
    .first('n')) === 1

/** Whether they are on the list of people who may make classes. */
export const isAllowed = (env: Env, email: string) =>
  (env.OWNER_EMAILS ?? '').split(',').some((allowed) => allowed.trim().toLowerCase() === email)

/**
 * Sends the person to Google, asking for Drive only when they own classes. The cookie ties the
 * answer to this browser, and remembers the invite they came with.
 */
export async function startSignIn(env: Env, withDrive: boolean, invite = ''): Promise<Response> {
  const state = randomToken()
  const verifier = randomToken()
  const options = { maxAge: 600, path: OAUTH_PATH, secure: !isLocal(env) }
  const code = isInviteCode(invite) ? invite : ''
  return redirect(consentUrl(env, state, await sha256(verifier), withDrive), [
    cookie(OAUTH_COOKIE, [state, verifier, withDrive ? 'drive' : '', code].join('.'), options),
  ])
}

export const isInviteCode = (text: unknown): text is string =>
  typeof text === 'string' && /^[\w-]{20,100}$/.test(text)

export async function finishSignIn(request: Request, env: Env): Promise<Response> {
  const params = new URL(request.url).searchParams
  const secure = !isLocal(env)
  const clear = cookie(OAUTH_COOKIE, '', { maxAge: 0, path: OAUTH_PATH, secure })
  const [state, verifier, forDrive, invite] = (readCookie(request, OAUTH_COOKIE) ?? '').split('.')
  const back = (query: Record<string, string>) => {
    const search = new URLSearchParams({ ...query, ...(invite && { join: invite }) }).toString()
    // Creating classes has a page of its own.
    return `${env.APP_ORIGIN}/${forDrive ? 'owner/' : ''}${search && '?'}${search}`
  }
  const fail = (error: string) => redirect(back({ error }), [clear])

  if (!state || !verifier || params.get('state') !== state) return fail('state_mismatch')
  const code = params.get('code')
  if (!code) return fail('consent_denied')

  let result: Awaited<ReturnType<typeof exchangeCode>>
  try {
    result = await exchangeCode(env, code, verifier)
  } catch (error) {
    if (!(error instanceof GoogleError || error instanceof ApiError)) throw error
    console.error('Signing in failed:', error.message)
    const wrongSecret = error instanceof GoogleError && error.reason === 'invalid_client'
    return fail(wrongSecret ? 'wrong_secret' : 'connect_failed')
  }
  const { identity, refreshToken, hasDrive } = result
  if (forDrive && !isAllowed(env, identity.email)) return fail('not_allowed')
  if (forDrive && !(hasDrive && refreshToken)) return fail('drive_not_granted')

  const userId = await saveUser(env, identity)
  if (forDrive) await saveConnection(env, userId, refreshToken!)
  const session = await createSession(env, userId)
  const maxAge = SESSION_DAYS * 86_400
  return redirect(back({}), [clear, cookie(SESSION_COOKIE, session, { maxAge, secure })])
}

async function saveUser(env: Env, { sub, email, name }: Identity): Promise<string> {
  const row = await env.DB.prepare(
    `INSERT INTO users (user_id, google_sub, email, name, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name
     RETURNING user_id`,
  )
    .bind(crypto.randomUUID(), sub, email, name ?? null, new Date().toISOString())
    .first<{ user_id: string }>()
  return row!.user_id
}

async function saveConnection(env: Env, userId: string, refreshToken: string): Promise<void> {
  const { data, iv } = await encrypt(refreshToken, env.TOKEN_ENC_KEY, userId)
  await env.DB.prepare(
    `INSERT INTO drive_connections
       (user_id, refresh_token_enc, iv, key_version, status)
     VALUES (?, ?, ?, ?, 'active')
     ON CONFLICT (user_id) DO UPDATE SET
       refresh_token_enc = excluded.refresh_token_enc, iv = excluded.iv,
       key_version = excluded.key_version, status = 'active', access_expires_at = NULL`,
  )
    .bind(userId, data, iv, KEY_VERSION)
    .run()
}

async function createSession(env: Env, userId: string): Promise<string> {
  const token = randomToken()
  const now = Date.now()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(new Date(now).toISOString()),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(
      await sha256(token),
      userId,
      new Date(now + SESSION_DAYS * 86_400_000).toISOString(),
    ),
  ])
  return token
}

export async function logout(request: Request, env: Env): Promise<Response> {
  const token = readCookie(request, SESSION_COOKIE)
  if (token) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(await sha256(token))
      .run()
  }
  const expired = cookie(SESSION_COOKIE, '', { maxAge: 0, secure: !isLocal(env) })
  return new Response(null, { status: 204, headers: { 'Set-Cookie': expired } })
}

/** The encrypted tokens of a connection, as columns of `drive_connections`. */
export const TOKEN_COLUMNS =
  'refresh_token_enc, iv, access_token_enc, access_token_iv, access_expires_at'
export interface TokenRow {
  refresh_token_enc: string
  iv: string
  access_token_enc: string | null
  access_token_iv: string | null
  access_expires_at: string | null
}

const readTokens = (env: Env, userId: string) =>
  env.DB.prepare(`SELECT ${TOKEN_COLUMNS} FROM drive_connections WHERE user_id = ?`)
    .bind(userId)
    .first<TokenRow>()

const refreshTokenOf = (env: Env, userId: string, row: TokenRow) =>
  decrypt({ data: row.refresh_token_enc, iv: row.iv }, env.TOKEN_ENC_KEY, userId)

export const reconnect = () =>
  new ApiError(409, 'reconnect_required', 'Google đã ngắt quyền. Hãy kết nối lại Drive.')

/** Google's tokens last an hour. One is not reused in its last minutes. */
const TOKEN_MARGIN_MS = 10 * 60_000
/** Keeps a stored access token from being read as a refresh token, or the other way round. */
const accessTokenOwner = (userId: string) => `${userId}:access`

function savedAccessToken(env: Env, userId: string, row: TokenRow): Promise<string> | undefined {
  const { access_token_enc: data, access_token_iv: iv, access_expires_at: end } = row
  if (!data || !iv || !end || Date.parse(end) < Date.now() + TOKEN_MARGIN_MS) return undefined
  return decrypt({ data, iv }, env.TOKEN_ENC_KEY, accessTokenOwner(userId))
}

/** Gets a new token. Remembers it when Google no longer accepts the connection. */
async function renewAccessToken(env: Env, userId: string, row: TokenRow): Promise<string> {
  const refreshToken = await refreshTokenOf(env, userId, row)
  try {
    const { token, expiresAt } = await refreshAccessToken(env, refreshToken)
    const { data, iv } = await encrypt(token, env.TOKEN_ENC_KEY, accessTokenOwner(userId))
    await env.DB.prepare(
      `UPDATE drive_connections
       SET access_token_enc = ?, access_token_iv = ?, access_expires_at = ? WHERE user_id = ?`,
    )
      .bind(data, iv, new Date(expiresAt).toISOString(), userId)
      .run()
    return token
  } catch (error) {
    if (!(error instanceof GoogleError) || error.reason !== 'invalid_grant') throw error
    await env.DB.prepare(
      `UPDATE drive_connections SET status = 'reconnect_required', access_expires_at = NULL
       WHERE user_id = ?`,
    )
      .bind(userId)
      .run()
    throw reconnect()
  }
}

export async function accessTokenFor(env: Env, userId: string): Promise<string> {
  const row = await readTokens(env, userId)
  if (!row) throw reconnect()
  return (await savedAccessToken(env, userId, row)) ?? renewAccessToken(env, userId, row)
}

/** Runs `work` again with a new token if Google refuses the saved one, so it must be repeatable. */
export async function withDrive<T>(
  env: Env,
  userId: string,
  work: (drive: Drive) => Promise<T>,
  tokens?: TokenRow,
): Promise<T> {
  const row = tokens ?? (await readTokens(env, userId))
  if (!row) throw reconnect()
  const saved = await savedAccessToken(env, userId, row)
  if (saved) {
    try {
      return await work(new Drive(env, saved))
    } catch (error) {
      if (!(error instanceof GoogleError) || error.status !== 401) throw error
    }
  }
  return work(new Drive(env, await renewAccessToken(env, userId, row)))
}

/** Forgets the connection even if Google cannot be told, and says whether it was. */
export async function disconnect(env: Env, userId: string): Promise<{ revoked: boolean }> {
  let revoked = true
  try {
    const row = await readTokens(env, userId)
    if (row) await revokeToken(env, await refreshTokenOf(env, userId, row))
  } catch (error) {
    revoked = false
    console.error('Revoking failed:', (error as Error).message)
  }
  await env.DB.prepare('DELETE FROM drive_connections WHERE user_id = ?').bind(userId).run()
  return { revoked }
}
