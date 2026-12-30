import { describe, expect, it } from 'vitest'
import { compileFunction } from '../grading/math'
import { checkDelta, type Claim } from './epsilonDelta'

const fn = (expr: string) => {
  const evaluate = compileFunction(expr)
  return (x: number) => evaluate({ x })
}
const at = (a: number, limit: number, includeCenter = false): Claim => ({ a, limit, includeCenter })
const grid = (min: number, max: number, step: number) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Number((min + i * step).toFixed(6)))
const deltas = grid(0.01, 1.5, 0.05)

describe('checkDelta', () => {
  it('finds nothing against the delta of a correct proof', () => {
    for (const epsilon of grid(0.1, 3, 0.1)) {
      expect(checkDelta(fn('x^2'), at(2, 4), epsilon, Math.min(1, epsilon / 5)).status).toBe('clear')
    }
  })

  it('names a point that can be checked by hand', () => {
    const check = checkDelta(fn('x^2'), at(2, 4), 1, 1)
    expect(check).toEqual({ status: 'violated', point: { x: 2.9, error: expect.closeTo(4.41) } })
  })

  it('names a point away from a when several are equally wrong', () =>
    expect(checkDelta(fn('x >= 0 ? 1 : 0'), at(0, 1), 0.5, 1)).toEqual({
      status: 'violated',
      point: { x: -0.9, error: 1 },
    }))

  it.each([
    ['a step', 'x >= 0 ? 1 : 0', 1],
    ['an oscillation', 'sin(1/x)', 0],
  ])('defeats every delta for %s', (_, expr, limit) => {
    for (const delta of deltas) {
      const check = checkDelta(fn(expr), at(0, limit), 0.5, delta)
      expect(check.status).toBe('violated')
      const { x } = (check as { point: { x: number } }).point
      expect(Math.abs(x)).toBeGreaterThan(0)
      expect(Math.abs(x)).toBeLessThan(delta)
    }
  })

  it('asks about a itself only for continuity', () => {
    const f = fn('x == 2 ? 9 : x')
    expect(checkDelta(f, at(2, 2), 1, 0.5).status).toBe('clear')
    expect(checkDelta(f, at(2, 2, true), 1, 0.5)).toEqual({ status: 'violated', point: { x: 2, error: 7 } })
    expect(checkDelta(fn('(x^2 - 4)/(x - 2)'), at(2, 4), 1, 0.5).status).toBe('clear')
  })

  it('leaves out points where f has no real value', () => {
    expect(checkDelta(fn('sqrt(x)'), at(0, 0), 0.5, 0.2).status).toBe('clear')
    expect(checkDelta(fn('sqrt(x)'), at(-3, 0), 0.5, 1).status).toBe('undefined')
    expect(checkDelta(() => Infinity, at(0, 0), 0.5, 1).status).toBe('undefined')
  })

  it('does not decide when the error equals epsilon', () =>
    expect(checkDelta(() => 0.3, at(0, 0), 0.1 + 0.2, 1).status).toBe('edge'))
})
