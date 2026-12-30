import { isEdge } from './samples'

/**
 * Looks at the terms from N to the last one computed. A term that breaks the claim is a real
 * counterexample for this N; finding none says nothing about the terms after the last.
 */

/** Terms a_1, a_2, ... or, with `accumulate`, their partial sums. */
export function termsOf(term: (n: number) => number, count: number, accumulate = false): number[] {
  let sum = 0
  return Array.from({ length: count }, (_, i) => {
    const value = term(i + 1)
    sum += value
    return accumulate ? sum : value
  })
}

export type TailCheck =
  | { status: 'violated' | 'edge'; error: number; at: number[]; count: number }
  | { status: 'clear' }
  | { status: 'undefined'; at: number }

/** The first term without a finite value, if any; a sequence needs all of them. */
const missing = (terms: number[]) => terms.findIndex((term) => !Number.isFinite(term)) + 1

/** Is |a_n - limit| < epsilon for all n >= N? `at` is the first n that fails. */
export function checkLimit(terms: number[], limit: number, epsilon: number, from: number): TailCheck {
  const gap = missing(terms)
  if (gap) return { status: 'undefined', at: gap }
  let edge: TailCheck | undefined
  let first: { error: number; at: number[] } | undefined
  let count = 0
  for (let n = from; n <= terms.length; n++) {
    const error = Math.abs(terms[n - 1]! - limit)
    if (isEdge(error, epsilon)) edge ??= { status: 'edge', error, at: [n], count: 1 }
    else if (error > epsilon) {
      first ??= { error, at: [n] }
      count++
    }
  }
  if (first) return { status: 'violated', ...first, count }
  return edge ?? { status: 'clear' }
}

/** The indices of the largest and the smallest term from N on. */
export function tailRange(terms: number[], from: number): { high: number; low: number } {
  let high = from
  let low = from
  for (let n = from + 1; n <= terms.length; n++) {
    if (terms[n - 1]! > terms[high - 1]!) high = n
    if (terms[n - 1]! < terms[low - 1]!) low = n
  }
  return { high, low }
}

/** Is |a_m - a_n| < epsilon for all m, n >= N? The pair that is furthest apart decides. */
export function checkCauchy(terms: number[], epsilon: number, from: number): TailCheck {
  const gap = missing(terms)
  if (gap) return { status: 'undefined', at: gap }
  const { high, low } = tailRange(terms, from)
  const error = terms[high - 1]! - terms[low - 1]!
  const at = [high, low].sort((a, b) => a - b)
  if (isEdge(error, epsilon)) return { status: 'edge', error, at, count: 1 }
  return error > epsilon ? { status: 'violated', error, at, count: 1 } : { status: 'clear' }
}
