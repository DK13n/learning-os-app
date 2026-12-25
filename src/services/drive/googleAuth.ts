import { normalizeEmail } from '../../schemas'
import { getGoogleClientId, getGoogleClientIdOverride } from './config'
import { DriveError } from './errors'

/** `file`: only files chosen in Google Picker. `full`: everything the account can open. */
type DriveAccess = 'file' | 'full'
const DRIVE_SCOPES: Record<DriveAccess, string> = {
  file: 'https://www.googleapis.com/auth/drive.file',
  full: 'https://www.googleapis.com/auth/drive',
}
const PROFILE_SCOPES =
  'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile'
const TOKEN_KEY = 'learning-os.google-token'
/** Set while the learner wants to stay connected; holds the email once it is known. */
const ACCOUNT_KEY = 'learning-os.google-account'
/** Stop using a token shortly before Google does. */
const EXPIRY_MARGIN_MS = 60_000

export interface Account {
  email: string
  name?: string
}

interface StoredToken {
  value: string
  expiresAt: number
  /** Missing on tokens from versions that always asked for full access. */
  access?: DriveAccess
  /** Known once Google confirmed whose token this is. */
  account?: Account
}

let scriptPromise: Promise<void> | undefined

/** Call when a sign-in button appears: browsers block the popup if loading delays the click. */
export function preloadGoogleAuth(): Promise<void> {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve()
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      scriptPromise = undefined
      script.remove()
      reject(new DriveError('network', 'Could not load Google sign-in'))
    }
    document.head.append(script)
  })
  return scriptPromise
}

function storedToken(): StoredToken | undefined {
  const json = localStorage.getItem(TOKEN_KEY)
  const token = json ? (JSON.parse(json) as StoredToken) : undefined
  return token && token.expiresAt - EXPIRY_MARGIN_MS > Date.now() ? token : undefined
}

export const isSignedIn = () => storedToken() !== undefined

/**
 * Whether the session can open private folders, or would after signing in. Google limits apps that
 * ask for this to 100 users, so only a learner's own Client ID does.
 */
export function hasFullAccess(): boolean {
  const token = storedToken()
  return token ? token.access !== 'file' : getGoogleClientIdOverride() !== ''
}

/** `expired`: signed in before, but Google's one-hour token has to be renewed with a click. */
export type AuthState = 'signed_out' | 'connected' | 'expired'

export function getAuthState(): AuthState {
  if (isSignedIn()) return 'connected'
  return localStorage.getItem(ACCOUNT_KEY) === null ? 'signed_out' : 'expired'
}

/** Normalized email of the learner, also after the session expired; empty if unknown. */
export const getAccountEmail = () => normalizeEmail(localStorage.getItem(ACCOUNT_KEY) ?? '') ?? ''

const listeners = new Set<() => void>()
const notify = () => listeners.forEach((listener) => listener())

/** Reports sign-in, sign-out and expiry, including changes made in another tab. */
export function subscribeAuth(listener: () => void): () => void {
  listeners.add(listener)
  const timer = setInterval(listener, 15_000)
  window.addEventListener('storage', listener)
  document.addEventListener('visibilitychange', listener)
  return () => {
    listeners.delete(listener)
    clearInterval(timer)
    window.removeEventListener('storage', listener)
    document.removeEventListener('visibilitychange', listener)
  }
}

export function getAccessToken(): string {
  const token = storedToken()
  if (!token) throw new DriveError('auth_required', 'Google sign-in is required')
  return token.value
}

export function forgetAccessToken(): void {
  localStorage.removeItem(TOKEN_KEY)
  notify()
}

async function fetchAccount(token: string): Promise<Account> {
  const get = async (url: string) => {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    })
    return response.ok ? ((await response.json()) as unknown) : undefined
  }
  type UserInfo = { email?: string; name?: string } | undefined
  type About = { user?: { emailAddress?: string; displayName?: string } } | undefined
  try {
    const info = (await get('https://www.googleapis.com/oauth2/v3/userinfo')) as UserInfo
    const email = normalizeEmail(info?.email)
    if (email) return { email, name: info?.name }
    // The learner may have declined the profile scopes; Drive also knows who they are.
    const about = (await get(
      'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)',
    )) as About
    const driveEmail = normalizeEmail(about?.user?.emailAddress)
    if (driveEmail) return { email: driveEmail, name: about?.user?.displayName }
  } catch {
    // Reported below.
  }
  throw new DriveError('network', 'Could not find out which Google account is signed in')
}

/** The account of the current token, asked from Google once per token. */
export async function getAccount(): Promise<Account> {
  const token = storedToken()
  if (!token) throw new DriveError('auth_required', 'Google sign-in is required')
  if (token.account) return token.account
  const account = await fetchAccount(token.value)
  // The learner may have signed out or switched accounts meanwhile.
  if (storedToken()?.value === token.value) {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ ...token, account }))
    localStorage.setItem(ACCOUNT_KEY, account.email)
    notify()
  }
  return account
}

/** Opens the Google popup, so it must be called from a user click. */
export async function signIn(): Promise<void> {
  const clientId = getGoogleClientId()
  const access: DriveAccess = getGoogleClientIdOverride() ? 'full' : 'file'
  await preloadGoogleAuth()
  await new Promise<void>((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: `${DRIVE_SCOPES[access]} ${PROFILE_SCOPES}`,
      login_hint: getAccountEmail() || undefined,
      callback: (response) => {
        if (response.error) {
          reject(new DriveError('auth_required', response.error_description || response.error))
        } else if (!google.accounts.oauth2.hasGrantedAllScopes(response, DRIVE_SCOPES[access])) {
          reject(new DriveError('auth_required', 'Google Drive access was not granted'))
        } else {
          const token: StoredToken = {
            value: response.access_token,
            expiresAt: Date.now() + Number(response.expires_in) * 1000,
            access,
          }
          localStorage.setItem(TOKEN_KEY, JSON.stringify(token))
          localStorage.setItem(ACCOUNT_KEY, getAccountEmail())
          notify()
          resolve()
        }
      },
      error_callback: (error) => reject(new DriveError('auth_required', error.message, error.type)),
    })
    client.requestAccessToken({ prompt: '' })
  })
  // Needed to label progress. If it fails now, the next upload asks again.
  await getAccount().catch(() => undefined)
}

export async function signOut(): Promise<void> {
  const token = storedToken()
  localStorage.removeItem(ACCOUNT_KEY)
  forgetAccessToken()
  if (!token) return
  await preloadGoogleAuth()
  await new Promise<void>((resolve) => google.accounts.oauth2.revoke(token.value, () => resolve()))
}
