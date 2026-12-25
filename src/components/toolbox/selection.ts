import { baseTag } from '../../lib/speech'
import type { Learner } from '../../lib/study'

const vietnamese = /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i

/** The language of selected text: what the page declares, otherwise a look at the letters. */
export function selectionLang(element: Element | null, text: string, learner: Learner): string {
  const declared = element?.closest('[lang]')
  if (declared && declared !== document.documentElement) return declared.getAttribute('lang')!
  if (vietnamese.test(text)) return 'vi'
  return learner.targetLang
}

/** Translates into the learner's own language, or out of it. */
export const translationPair = (from: string, { instructionLang, targetLang }: Learner) => ({
  from,
  to: baseTag(from) === baseTag(instructionLang) ? targetLang : instructionLang,
})

/** The text of a selection, with each formula as its LaTeX instead of KaTeX's doubled text. */
export function selectionText(selection: Selection): string {
  const range = selection.getRangeAt(0)
  const fragment = range.cloneContents()
  const formulas = fragment.querySelectorAll('.katex')
  if (!formulas.length) return selection.toString().trim()
  for (const formula of formulas) {
    const latex = formula.querySelector('annotation')?.textContent
    if (latex) formula.replaceWith(`$${latex}$`)
  }
  return (fragment.textContent ?? '').replace(/\s+/g, ' ').trim()
}
