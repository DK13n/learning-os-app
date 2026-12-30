import { parseDriveJson } from '../../../src/services/drive/parseJson'

export interface ParsedText {
  data: unknown
  /** True when the text only became usable through the mechanical fixes below. */
  repaired: boolean
}

/** Text after a quote that shows the quote really closed a string. */
const AFTER_STRING = /^\s*(?:[}\]:]|,\s*["{[]|,\s*\n|$)/

/**
 * Fixes the two syntax mistakes Gemini makes when it writes a file: `\\"` for `\"`, and a missing
 * comma between two values on separate lines. Nothing else is guessed.
 */
export function repairSyntax(text: string): string {
  let out = ''
  let inString = false
  let afterValue = false
  let newLine = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (inString) {
      if (char === '\\') {
        if (text.startsWith('\\\\"', i) && !AFTER_STRING.test(text.slice(i + 3, i + 200))) {
          out += '\\"'
          i += 2
        } else {
          out += text.slice(i, i + 2)
          i++
        }
        continue
      }
      if (char === '"') {
        inString = false
        afterValue = true
        newLine = false
      }
      out += char
      continue
    }
    if (/\s/.test(char)) {
      if (char === '\n') newLine = true
      out += char
      continue
    }
    if (afterValue && newLine && '"{['.includes(char)) out = insertComma(out)
    out += char
    inString = char === '"'
    afterValue = !',:{["'.includes(char)
    newLine = false
  }
  return out
}

/** Puts the comma right after the previous value, before the line break. */
function insertComma(out: string): string {
  const end = out.trimEnd().length
  return `${out.slice(0, end)},${out.slice(end)}`
}

const CODE_FIELDS = new Set([
  'code',
  'starter_code',
  'solution_code',
  'input',
  'expected_output',
  'expr',
])

/** `\n` typed as two characters, unless it starts a LaTeX command such as `\neq` or `\nabla`. */
const TYPED_NEWLINE =
  /\\n(?!(?:abla|atural|cong|eq?|earrow|eg|eq|exists|ewline|geq|gtr|i|leq|less|mid|olimits|onumber|ot|otin|parallel|prec|subseteq|succ|u|warrow)(?!\p{L}))/gu

function mapStrings(value: unknown, change: (text: string) => string, key = ''): unknown {
  if (typeof value === 'string') return CODE_FIELDS.has(key) ? value : change(value)
  if (Array.isArray(value)) return value.map((item) => mapStrings(item, change, key))
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, change, k)]))
}

/**
 * Turns typed `\n` into line breaks when the whole file has them and no real line break. A file
 * with real ones was escaped correctly, so there a typed `\n` is meant to be seen.
 */
export function restoreNewlines(data: unknown): ParsedText {
  let real = false
  let typed = false
  mapStrings(data, (text) => {
    real ||= text.includes('\n')
    typed ||= text.search(TYPED_NEWLINE) >= 0
    return text
  })
  if (real || !typed) return { data, repaired: false }
  const outsideCode = (text: string) =>
    text
      .split(/(`[^`]*`)/)
      .map((part, i) => (i % 2 ? part : part.replace(TYPED_NEWLINE, '\n')))
      .join('')
  return { data: mapStrings(data, outsideCode), repaired: true }
}

/** Parses the text of a Drive file, repairing it only if it does not parse as it is. */
export function parseWithRepair(text: string): ParsedText {
  let data: unknown
  let repaired = false
  try {
    data = parseDriveJson(text)
  } catch (error) {
    try {
      data = parseDriveJson(repairSyntax(text))
      repaired = true
    } catch {
      throw error // The first error points into the file as it was written.
    }
  }
  const lines = restoreNewlines(data)
  return { data: lines.data, repaired: repaired || lines.repaired }
}
