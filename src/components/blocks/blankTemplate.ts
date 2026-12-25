import type { Element, ElementContent, Root } from 'hast'

const BLANK = /\{\{\s*([^{}]+?)\s*\}\}/

/** KaTeX cannot contain an input, so `$x = {{b1}}$` becomes `$x =$ {{b1}}`. */
export function liftBlanksOutOfMath(template: string): string {
  return template.replace(/\$\$?([^$]+)\$\$?/g, (math, body: string) => {
    if (!BLANK.test(body)) return math
    return body
      .split(/(\{\{[^{}]+\}\})/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => (part.startsWith('{{') ? part : `$${part}$`))
      .join(' ')
  })
}

/** Replaces `{{id}}` in any rendered text, code included, with a `<blank id>` element. */
export function rehypeBlanks() {
  const visit = (node: Root | Element) => {
    node.children = node.children.flatMap((child): ElementContent[] => {
      if (child.type === 'element') visit(child)
      if (child.type !== 'text' || !BLANK.test(child.value)) return [child as ElementContent]
      return child.value.split(/(\{\{[^{}]+\}\})/).map((part) => {
        const id = part.match(BLANK)?.[1]
        return id
          ? { type: 'element', tagName: 'blank', properties: { id }, children: [] }
          : { type: 'text', value: part }
      })
    })
  }
  return (tree: Root) => visit(tree)
}

export const blankIds = (template: string) =>
  [...template.matchAll(new RegExp(BLANK, 'g'))].map((match) => match[1]!)
