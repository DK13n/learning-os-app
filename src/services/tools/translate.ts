import { z } from 'zod'
import { cached } from './cache'
import { ToolError, toolFetch } from './errors'

/** MyMemory rejects queries over 500 bytes. */
const MAX_BYTES = 480

export interface LibreServer {
  libreUrl: string
  libreKey: string
}

const bytes = (text: string) => new TextEncoder().encode(text).length

/** Splits at line ends, then sentences, then words, then anywhere, keeping every character. */
export function splitText(text: string, maxBytes = MAX_BYTES): string[] {
  const splitters = [/[^\n]*\n+|[^\n]+/g, /[^.!?。！？]+[.!?。！？]*\s*|[.!?。！？]+\s*/g, /\s*\S+\s*/g, /./gsu]
  const split = (part: string, level: number): string[] => {
    if (level > 0 && bytes(part) <= maxBytes) return [part]
    const pieces = (part.match(splitters[level]!) ?? [part]).flatMap((piece) =>
      level + 1 < splitters.length ? split(piece, level + 1) : [piece],
    )
    if (level === 0) return pieces
    const merged: string[] = []
    for (const piece of pieces) {
      const last = merged.at(-1)
      if (last !== undefined && bytes(last + piece) <= maxBytes) merged[merged.length - 1] = last + piece
      else merged.push(piece)
    }
    return merged
  }
  return split(text, 0)
}

const decodeEntities = (text: string) =>
  new DOMParser().parseFromString(text.replaceAll('<', '&lt;'), 'text/html').documentElement
    .textContent ?? text

const myMemorySchema = z.object({
  responseData: z.object({ translatedText: z.string().nullable() }).nullish(),
  responseStatus: z.coerce.number(),
  responseDetails: z.string().nullish(),
  quotaFinished: z.boolean().nullish(),
})

async function myMemory(q: string, from: string, to: string): Promise<string> {
  const query = new URLSearchParams({ q, langpair: `${from}|${to}` })
  const response = await toolFetch(`https://api.mymemory.translated.net/get?${query}`)
  if (response.status === 429) throw new ToolError('quota')
  const parsed = myMemorySchema.safeParse(await response.json().catch(() => undefined))
  if (!parsed.success) throw new ToolError(response.ok ? 'http' : 'overloaded')
  const { responseData, responseStatus, responseDetails, quotaFinished } = parsed.data
  const translated = responseData?.translatedText
  if (quotaFinished || responseStatus === 429 || translated?.startsWith('MYMEMORY WARNING')) {
    throw new ToolError('quota')
  }
  if (responseStatus !== 200 || !translated) throw new ToolError('http', responseDetails ?? '')
  return decodeEntities(translated)
}

async function libre(
  { libreUrl, libreKey }: LibreServer,
  q: string,
  source: string,
  target: string,
): Promise<string> {
  const response = await toolFetch(`${libreUrl.replace(/\/+$/, '')}/translate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q, source, target, format: 'text', ...(libreKey && { api_key: libreKey }) }),
  })
  const parsed = z
    .object({ translatedText: z.string().optional(), error: z.string().optional() })
    .safeParse(await response.json().catch(() => undefined))
  if (response.status === 429) throw new ToolError('quota')
  if (response.status === 403) throw new ToolError('invalid_key', parsed.data?.error)
  if (!response.ok || parsed.data?.translatedText === undefined) {
    throw new ToolError('http', parsed.data?.error)
  }
  return parsed.data.translatedText
}

/** `en-US` → `en`; Chinese keeps its region, which picks the script. */
export const baseLang = (lang: string) => (/^zh/i.test(lang) ? lang : lang.split('-')[0]!.toLowerCase())

export async function translate(
  text: string,
  from: string,
  to: string,
  server: LibreServer = { libreUrl: '', libreKey: '' },
): Promise<string> {
  const [source, target] = [baseLang(from), baseLang(to)]
  let result = ''
  for (const part of splitText(text)) {
    const q = part.trim()
    if (q) {
      const key = `mt:${server.libreUrl}:${source}|${target}:${q}`
      const translated = await cached(key, () =>
        server.libreUrl ? libre(server, q, source, target) : myMemory(q, source, target),
      )
      result += translated.normalize('NFC').trim()
    }
    result += /\s*$/.exec(part)![0]
  }
  return result.trim()
}
