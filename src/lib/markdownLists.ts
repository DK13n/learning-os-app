const numbered = /^ {0,3}(\d{1,9})([.)])[ \t]+\S/
const listItem = /^\s*(?:[-*+]|\d{1,9}[.)])[ \t]/
/** Opens a code block, or a formula on its own lines. `$$x$$` on one line does not. */
const fence = /^\s*(?:(`{3,})[^`]*|(~{3,}).*|(\${2,})[^$]*)$/

/**
 * Markdown only lets a numbered list follow a line of text directly when it starts at 1, so
 * "**Group 2**\n7. …\n8. …" would run together as one paragraph. This adds the missing blank line.
 * A number counts as a list only when the next numbered line continues it: "2024. …" stays text.
 */
export function separateLists(markdown: string): string {
  const lines = markdown.split('\n')
  const out: string[] = []
  let open = ''
  let inList = false
  lines.forEach((line, i) => {
    const mark = line.trim()
    if (open) {
      if (mark.length >= open.length && mark === open[0]!.repeat(mark.length)) open = ''
      out.push(line)
      return
    }
    const opening = fence.exec(line)
    if (opening) open = (opening[1] ?? opening[2] ?? opening[3])!

    const item = numbered.exec(line)
    const previous = lines[i - 1]?.trim()
    const number = Number(item?.[1])
    if (item && previous && !inList && number !== 1 && continues(lines, i, number + 1, item[2]!)) {
      out.push('')
      inList = true
    } else if (!mark) inList = false
    else if (listItem.test(line) && (!item || !previous || number === 1)) inList = true
    out.push(line)
  })
  return out.join('\n')
}

function continues(lines: string[], from: number, next: number, delimiter: string): boolean {
  for (const line of lines.slice(from + 1)) {
    if (fence.test(line)) return false
    const item = numbered.exec(line)
    if (item) return Number(item[1]) === next && item[2] === delimiter
  }
  return false
}
