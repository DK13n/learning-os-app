/** What a program produced: every textual form an author might have written down as expected. */
export interface ActualOutput {
  forms: string[]
  /** Set when the value can be represented as JSON. */
  json?: string
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b))
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return a === b
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const [x, y] = [Object.entries(a), b as Record<string, unknown>]
  return (
    x.length === Object.keys(y).length && x.every(([k, v]) => k in y && deepEqual(v, y[k]))
  )
}

const tidy = (text: string) =>
  text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim()

export function outputMatches(expected: string, actual: ActualOutput): boolean {
  const wanted = tidy(expected)
  if (actual.forms.some((form) => tidy(form) === wanted)) return true
  // `[2, -3]` and `[2,-3]` are the same list, whichever language printed it.
  if (/^[[({]/.test(wanted)) {
    const compact = (text: string) => text.replace(/\s+/g, '')
    if (actual.forms.some((form) => compact(form) === compact(wanted))) return true
  }
  if (actual.json === undefined) return false
  try {
    return deepEqual(JSON.parse(wanted), JSON.parse(actual.json))
  } catch {
    return false
  }
}
