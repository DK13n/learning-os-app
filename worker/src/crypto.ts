const encoder = new TextEncoder()

export function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
}

export const toBase64Url = (bytes: Uint8Array) =>
  toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')

/** 256 random bits. */
export const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)))

export async function sha256(text: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))))
}

export const KEY_VERSION = 1

async function importKey(base64: string): Promise<CryptoKey> {
  const bytes = fromBase64(base64)
  if (bytes.length !== 32) throw new Error('TOKEN_ENC_KEY must be 32 bytes in base64')
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

/** AES-256-GCM. `owner` is bound to the result, so one user's token cannot be read as another's. */
export async function encrypt(text: string, key: string, owner: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const algorithm = { name: 'AES-GCM', iv, additionalData: encoder.encode(owner) }
  const data = await crypto.subtle.encrypt(algorithm, await importKey(key), encoder.encode(text))
  return { data: toBase64(new Uint8Array(data)), iv: toBase64(iv) }
}

export async function decrypt(
  { data, iv }: { data: string; iv: string },
  key: string,
  owner: string,
): Promise<string> {
  const additionalData = encoder.encode(owner)
  const algorithm = { name: 'AES-GCM', iv: fromBase64(iv), additionalData }
  const plain = await crypto.subtle.decrypt(algorithm, await importKey(key), fromBase64(data))
  return new TextDecoder().decode(plain)
}
