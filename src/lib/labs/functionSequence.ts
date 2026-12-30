import { isEdge, simplest } from './samples'

export interface Domain {
  from: number
  to: number
  open_from?: boolean
  open_to?: boolean
}

type Fn = (x: number) => number

const GRID = 600
const HALVINGS = 20

export const inDomain = (x: number, { from, to, open_from, open_to }: Domain) =>
  (open_from ? x > from : x >= from) && (open_to ? x < to : x <= to)

/** Even over the domain and crowded at both ends, where sequences such as x^n misbehave. */
export function samplePoints(domain: Domain): number[] {
  const { from, to } = domain
  const width = to - from
  const points = Array.from({ length: GRID + 1 }, (_, i) => from + (width * i) / GRID)
  for (let j = 1; j <= HALVINGS; j++) points.push(from + width * 2 ** -j, to - width * 2 ** -j)
  return points.filter((x) => inDomain(x, domain))
}

export type UniformCheck =
  | { status: 'violated' | 'edge' | 'clear'; x: number; error: number; largest: number }
  | { status: 'undefined' }

/**
 * Is |f_n - f| < epsilon on the whole domain, for one n? `largest` is the largest error found, which
 * is at most the supremum.
 */
export function checkUniform(
  fn: Fn,
  f: Fn,
  domain: Domain,
  points: number[],
  epsilon: number,
): UniformCheck {
  const errorAt = (x: number) => Math.abs(fn(x) - f(x))
  let worst = NaN
  let largest = -1
  for (const x of points) {
    const error = errorAt(x)
    if (Number.isFinite(error) && error > largest) [worst, largest] = [x, error]
  }
  if (largest < 0) return { status: 'undefined' }
  if (isEdge(largest, epsilon)) return { status: 'edge', x: worst, error: largest, largest }
  if (largest < epsilon) return { status: 'clear', x: worst, error: largest, largest }
  const x = simplest(worst, (near) => {
    const error = errorAt(near)
    return inDomain(near, domain) && error > epsilon && !isEdge(error, epsilon)
  })
  return { status: 'violated', x, error: errorAt(x), largest }
}

/**
 * The smallest N such that |f_n(x) - f(x)| < epsilon for all n from N to `count`; undefined if even
 * the last n fails. An error equal to epsilon counts as failing.
 */
export function pointwiseN(errorAt: (n: number) => number, count: number, epsilon: number): number | undefined {
  for (let n = count; n >= 1; n--) {
    const error = errorAt(n)
    if (!(error < epsilon) || isEdge(error, epsilon)) return n === count ? undefined : n + 1
  }
  return 1
}
