import { DriveError, type DriveErrorCode } from '../drive/errors'

/** The online store: the Worker that serves this app also answers under `/api`. */

/** Set by `npm run build:cloud`. Without it the app never calls the store. */
export const hasCloud = Boolean(import.meta.env.VITE_CLOUD_STORE)

const codes: Record<string, DriveErrorCode> = {
  unauthenticated: 'auth_required',
  other_account: 'auth_required',
  forbidden: 'forbidden',
  not_found: 'not_found',
  rate_limited: 'rate_limited',
  quota_exhausted: 'rate_limited',
  busy: 'conflict',
}

/** Handled wherever Drive errors are; its message comes from the store and is shown as it is. */
export class CloudError extends DriveError {
  override name = 'CloudError'
}

const listeners = new Set<() => void>()
/** Calls `listener` when the store no longer knows this browser's session. */
export const onSignedOut = (listener: () => void) => listeners.add(listener)

interface Options {
  method?: string
  body?: unknown
  /** Refused by the store when someone else is signed in by now. */
  userId?: string
}

export async function cloudText(path: string, { method, body, userId }: Options = {}) {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(userId && { 'X-Account': userId }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new CloudError('network', 'Không kết nối được. Hãy kiểm tra mạng.')
  }
  if (response.ok) return response.text()
  const answer = (await response.json().catch(() => null)) as {
    error?: { code: string; message: string }
  } | null
  const { code, message } = answer?.error ?? { code: 'http', message: 'Máy chủ đang gặp lỗi.' }
  if (code === 'unauthenticated') listeners.forEach((listener) => listener())
  throw new CloudError(codes[code] ?? 'http', message, code)
}

export async function cloud<T>(path: string, options?: Options): Promise<T> {
  const text = await cloudText(path, options)
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch {
    // Such as the app's own page, where the store is not installed.
    throw new CloudError('http', 'Máy chủ trả lời không đúng định dạng.')
  }
}
