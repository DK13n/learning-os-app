import { describe, expect, it } from 'vitest'
import { checkUniform, pointwiseN, samplePoints, type Domain } from './functionSequence'

const halfOpen: Domain = { from: 0, to: 1, open_to: true }
const closed: Domain = { from: 0, to: 1 }
const zero = () => 0

describe('checkUniform', () => {
  it('always finds a point of x^n outside the tube on [0, 1)', () => {
    const points = samplePoints(halfOpen)
    expect(points.every((x) => x >= 0 && x < 1)).toBe(true)
    for (let n = 1; n <= 100; n++) {
      const check = checkUniform((x) => x ** n, zero, halfOpen, points, 0.9)
      expect(check.status).toBe('violated')
      const { x, error, largest } = check as { x: number; error: number; largest: number }
      expect(x).toBeLessThan(1)
      expect(x ** n).toBe(error)
      expect(error).toBeGreaterThan(0.9)
      expect(largest).toBeLessThan(1)
    }
  })

  it('finds the moving bump, whose height stays 1', () => {
    for (const n of [1, 10, 100]) {
      const bump = (x: number) => (2 * n * x) / (1 + (n * x) ** 2)
      expect(checkUniform(bump, zero, closed, samplePoints(closed), 0.9).status).toBe('violated')
    }
  })

  it('agrees with a sequence that converges uniformly', () => {
    for (const n of [1, 7, 60]) {
      const check = checkUniform((x) => x / n, zero, closed, samplePoints(closed), 1.5 / n)
      expect(check).toMatchObject({ status: 'clear', largest: 1 / n })
    }
  })

  it('says when there is nothing to compare', () =>
    expect(checkUniform(() => NaN, zero, closed, samplePoints(closed), 1)).toEqual({ status: 'undefined' }))
})

describe('pointwiseN', () => {
  it.each([
    [0.5, 2],
    [0.9, 12],
    [0, 1],
    [0.99, undefined],
  ])('for x^n at %s', (x, n) => expect(pointwiseN((k) => x ** k, 60, 0.3)).toBe(n))
})
