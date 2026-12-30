export interface Env {
  DB: D1Database
  /** Where the app is served, e.g. https://example.workers.dev, without a trailing slash. */
  APP_ORIGIN: string
  GOOGLE_CLIENT_ID: string
  GOOGLE_API_KEY: string
  GOOGLE_CLIENT_SECRET: string
  /** 32 random bytes in base64. */
  TOKEN_ENC_KEY: string
  /** Comma-separated accounts that may connect Drive. */
  OWNER_EMAILS: string
  /** Tests on this computer only: a stand-in for every Google address. */
  GOOGLE_FAKE_ORIGIN?: string
}

export const isLocal = (env: Env) =>
  ['localhost', '127.0.0.1'].includes(new URL(env.APP_ORIGIN).hostname)
