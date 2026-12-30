import { parse, type EvalFunction } from 'mathjs/number'

/** Heavy: import this module dynamically. Expressions run in mathjs, never as JavaScript. */

type Scope = Record<string, number | ((x: number) => number)>
const extras: Scope = { ln: Math.log }

/** Rewrites common LaTeX and programming notation into what mathjs reads. */
export function toMathJs(source: string): string {
  let text = source
    .replace(/\$/g, '')
    .replace(/\\left|\\right/g, '')
    .replace(/\\(?:cdot|times)/g, '*')
    .replace(/\\(?:pi|sin|cos|tan|ln|log|sqrt|frac)/g, (name) => name.slice(1))
    .replace(/Math\./g, '')
    .replace(/\*\*/g, '^')
    .replace(/[−–]/g, '-')
    .replace(/π/g, 'pi')
    .replace(/×|·/g, '*')
  for (let previous = ''; previous !== text; ) {
    previous = text
    text = text
      .replace(/frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '(($1)/($2))')
      .replace(/sqrt\s*\{([^{}]*)\}/g, 'sqrt($1)')
      .replace(/\^\s*\{([^{}]*)\}/g, '^($1)')
  }
  return text.trim()
}

/** The right-hand side of `f(x) = sin(x)`; other expressions unchanged. */
const bodyOf = (expr: string) =>
  toMathJs(expr).replace(/^\s*(?:y|[a-zA-Z]\w*\s*\(\s*x\s*\))\s*=/, '')

/** Compiles a plotted expression such as `a * x^2` or `f(x) = sin(x)`; throws if unreadable. */
export function compileFunction(expr: string): (scope: Record<string, number>) => number {
  const code: EvalFunction = parse(bodyOf(expr)).compile()
  return (scope) => {
    const value: unknown = code.evaluate({ ...extras, ...scope })
    return typeof value === 'number' ? value : NaN
  }
}

/** The expression as people write it, `ax^2` for `a * x^2`; undefined if unreadable. */
export function toLatex(expr: string): string | undefined {
  try {
    return parse(bodyOf(expr))
      .toTex({ parenthesis: 'auto', implicit: 'hide' })
      // A dot stays only in front of a number: 2 · 3, but 2x.
      .replace(/\\cdot(?=\s*\{*\s*[a-zA-Z\\])/g, ' ')
      .replace(/\\text\{if \}/g, '\\text{nếu }')
      .replace(/\\text\{otherwise\}/g, '\\text{còn lại}')
      .replace(/\\epsilon/g, '\\varepsilon')
      .replace(/\\mathrm\{ln\}/g, '\\ln')
      .replace(/\\_(\w+)/g, '_{$1}')
      .trim()
  } catch {
    return undefined
  }
}

const BUILT_IN = new Set(['pi', 'e', 'ln', 'i'])
const SAMPLES = [0.37, 1.61, 2.93, -1.27, 5.11]
const close = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))

/** `0,5` means 0.5 in Vietnamese, but a comma inside brackets separates arguments. */
const decimalPoint = (text: string) =>
  text.includes('(') ? text : text.replace(/(\d),(\d)/g, '$1.$2')

/** True for equal numbers (`1/2` and `0.5`) and equal formulas (`2(x+1)` and `2x + 2`). */
export function mathEquivalent(answer: string, expected: string): boolean {
  try {
    const nodes = [answer, expected].map((text) => parse(toMathJs(decimalPoint(text))))
    const variables = new Set<string>()
    for (const node of nodes) {
      node.traverse((child, path) => {
        const name = (child as { name?: unknown }).name
        if (child.type === 'SymbolNode' && path !== 'fn' && typeof name === 'string') {
          if (!BUILT_IN.has(name)) variables.add(name)
        }
      })
    }
    const [f, g] = nodes.map((node) => node.compile()) as [EvalFunction, EvalFunction]
    let compared = 0
    for (let round = 0; round < (variables.size ? SAMPLES.length : 1); round++) {
      const scope: Scope = { ...extras }
      ;[...variables].forEach((name, i) => {
        scope[name] = SAMPLES[(round + i * 2) % SAMPLES.length]! + i * 0.13
      })
      const [a, b] = [f.evaluate({ ...scope }), g.evaluate({ ...scope })] as unknown[]
      if (typeof a !== 'number' || typeof b !== 'number') return false
      if (Number.isNaN(a) && Number.isNaN(b)) continue
      if (!close(a, b)) return false
      compared++
    }
    return compared > 0
  } catch {
    return false
  }
}
