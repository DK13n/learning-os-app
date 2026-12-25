import { z } from 'zod'
import { cached } from './cache'
import { ToolError, toolFetch } from './errors'

const entrySchema = z.object({
  word: z.string(),
  phonetic: z.string().optional(),
  phonetics: z
    .array(z.object({ text: z.string().optional(), audio: z.string().optional() }))
    .default([]),
  meanings: z.array(
    z.object({
      partOfSpeech: z.string(),
      definitions: z.array(z.object({ definition: z.string(), example: z.string().optional() })),
      synonyms: z.array(z.string()).default([]),
    }),
  ),
})

export interface DictionaryResult {
  word: string
  ipa?: string
  audioUrl?: string
  meanings: z.infer<typeof entrySchema>['meanings']
}

/** Lower case, without the punctuation that a text selection drags along. */
export const normalizeWord = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/\s+/g, ' ')

/** English definitions from the free dictionaryapi.dev. */
export function lookUp(text: string): Promise<DictionaryResult> {
  const word = normalizeWord(text)
  return cached(`dict:en:${word}`, async () => {
    const response = await toolFetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
    )
    if (response.status === 404) throw new ToolError('not_found')
    if (response.status === 429) throw new ToolError('quota')
    if (!response.ok) throw new ToolError('overloaded')
    const parsed = z.array(entrySchema).min(1).safeParse(await response.json())
    if (!parsed.success) throw new ToolError('http')
    const entries = parsed.data
    const phonetics = entries.flatMap((e) => e.phonetics)
    const spoken = phonetics.find((p) => p.audio)
    return {
      word: entries[0]!.word,
      ipa: spoken?.text ?? entries[0]!.phonetic ?? phonetics.find((p) => p.text)?.text,
      audioUrl: spoken?.audio,
      meanings: entries.flatMap((e) => e.meanings),
    }
  })
}
