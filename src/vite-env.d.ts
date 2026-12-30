/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID?: string
  readonly VITE_GOOGLE_API_KEY?: string
  readonly VITE_CONTACT_EMAIL?: string
  /** Set by `npm run build:cloud`: the app is served together with the online store. */
  readonly VITE_CLOUD_STORE?: string
}
