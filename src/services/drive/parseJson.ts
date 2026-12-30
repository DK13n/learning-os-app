const INVISIBLE = /\uFEFF|\u200B|\u200C|\u200D|\u2060/g

/**
 * Parses the text of a Drive JSON file. Only text that does not parse as it is loses its
 * zero-width characters and ``` fence, because emoji inside strings need zero-width joiners.
 */
export function parseDriveJson(text: string): unknown {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, '').trim())
  } catch (error) {
    const clean = text.replace(INVISIBLE, '').trim()
    try {
      return JSON.parse(clean)
    } catch {
      // Report the first error unless a fence is the problem.
    }
    const fenced = clean.match(/^```\w*\s*\n([\s\S]*?)\n?\s*```$/)?.[1]
    if (fenced === undefined) throw error
    return JSON.parse(fenced)
  }
}
