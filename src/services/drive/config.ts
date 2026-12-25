import { DriveError } from './errors'

const CLIENT_ID_KEY = 'learning-os.google-client-id'

/** The Settings override wins over the value baked in at build time. */
export function getGoogleClientId(): string {
  const id = getGoogleClientIdOverride() || import.meta.env.VITE_GOOGLE_CLIENT_ID
  if (!id) throw new DriveError('config_missing', 'VITE_GOOGLE_CLIENT_ID is not set')
  return id
}

export const getGoogleClientIdOverride = () => localStorage.getItem(CLIENT_ID_KEY) ?? ''

export function setGoogleClientIdOverride(id: string): void {
  if (id.trim()) localStorage.setItem(CLIENT_ID_KEY, id.trim())
  else localStorage.removeItem(CLIENT_ID_KEY)
}

export const hasGoogleApiKey = () => Boolean(import.meta.env.VITE_GOOGLE_API_KEY)

export function getGoogleApiKey(): string {
  const key = import.meta.env.VITE_GOOGLE_API_KEY
  if (!key) throw new DriveError('config_missing', 'VITE_GOOGLE_API_KEY is not set')
  return key
}
