import { isEdge, simplest } from './samples'

/**
 * Tests `0 < |x - a| < delta implies |f(x) - L| < epsilon` at many points. A violation found here is
 * a real counterexample; finding none proves nothing.
 */

export interface Claim {
  a: number
  limit: number
  /** Continuity also asks about x = a itself. */
  includeCenter: boolean
}

export interface Point {
  x: number
  /** |f(x) - L| */
  error: number
}

export type DeltaCheck =
  | { status: 'violated'; point: Point }
  /** The error equals epsilon as far as floating point can tell. */
  | { status: 'edge'; point: Point }
  | { status: 'clear' }
  /** f has no real value at any point tried. */
  | { status: 'undefined' }

const GRID = 2000
const HALVINGS = 20

export function checkDelta(
  f: (x: number) => number,
  claim: Claim,
  epsilon: number,
  delta: number,
): DeltaCheck {
  const { a, limit, includeCenter } = claim
  const errorAt = (x: number) => Math.abs(f(x) - limit)
  let worst: Point | undefined
  const visit = (x: number) => {
    const error = errorAt(x)
    // Outside the domain of f the claim says nothing.
    if (Number.isFinite(error) && (!worst || error > worst.error)) worst = { x, error }
  }
  if (includeCenter) visit(a)
  const both = (distance: number) => {
    visit(a - distance)
    visit(a + distance)
  }
  // From far to near: of equal errors the first is kept, and one away from a is easier to see.
  for (let k = GRID - 1; k > 0; k--) both((delta * k) / GRID)
  for (let j = 1; j <= HALVINGS; j++) both(delta * 2 ** -j)

  if (!worst) return { status: 'undefined' }
  if (isEdge(worst.error, epsilon)) return { status: 'edge', point: worst }
  if (worst.error < epsilon) return { status: 'clear' }
  if (worst.x === a) return { status: 'violated', point: worst }
  const x = simplest(worst.x, (near) => {
    const error = errorAt(near)
    return near !== a && Math.abs(near - a) < delta && error > epsilon && !isEdge(error, epsilon)
  })
  return { status: 'violated', point: { x, error: errorAt(x) } }
}
