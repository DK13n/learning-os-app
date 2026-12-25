/** Text comparison shared by the graders. */

const straighten = (text: string) =>
  text.normalize('NFC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()

export function sameText(a: string, b: string, caseSensitive = false): boolean {
  const [x, y] = [straighten(a), straighten(b)]
  return caseSensitive ? x === y : x.toLowerCase() === y.toLowerCase()
}

/** Lower-case words without punctuation; uses the browser's rules for languages without spaces. */
export function words(text: string, lang: string): string[] {
  const clean = straighten(text).toLowerCase()
  if (typeof Intl.Segmenter === 'function') {
    try {
      const segments = new Intl.Segmenter(lang, { granularity: 'word' }).segment(clean)
      return [...segments].filter((s) => s.isWordLike).map((s) => s.segment)
    } catch {
      // An invalid language tag from the lesson: fall through to splitting on spaces.
    }
  }
  return clean
    .split(' ')
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(Boolean)
}

export interface SpokenWord {
  word: string
  said: boolean
}

/** Marks which target words were said in order (longest common subsequence). */
export function compareSpeech(target: string, transcript: string, lang: string): SpokenWord[] {
  const a = words(target, lang)
  const b = words(transcript, lang)
  const best = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i]![j] =
        a[i] === b[j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!)
    }
  }
  const result: SpokenWord[] = []
  let j = 0
  for (let i = 0; i < a.length; i++) {
    while (j < b.length && a[i] !== b[j] && best[i]![j + 1]! >= best[i + 1]![j]!) j++
    const said = j < b.length && a[i] === b[j]
    if (said) j++
    result.push({ word: a[i]!, said })
  }
  return result
}

export function saysPhrase(transcript: string, phrase: string, lang: string): boolean {
  const said = ` ${words(transcript, lang).join(' ')} `
  return said.includes(` ${words(phrase, lang).join(' ')} `)
}
