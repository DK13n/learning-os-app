import { describe, expect, it } from 'vitest'
import { checkCauchy, checkLimit, tailRange, termsOf } from './sequence'

const reciprocal = termsOf((n) => 1 / n, 500)
const harmonic = termsOf((n) => 1 / n, 200, true)

describe('checkLimit', () => {
  it('finds nothing against the N of a correct proof', () => {
    for (let i = 1; i <= 100; i++) {
      const epsilon = i / 100
      expect(checkLimit(reciprocal, 0, epsilon, Math.floor(1 / epsilon) + 1).status).toBe('clear')
    }
  })

  it('does not pass ceil(1/epsilon), whose first term equals epsilon', () =>
    expect(checkLimit(reciprocal, 0, 0.5, 2)).toEqual({ status: 'edge', error: 0.5, at: [2], count: 1 }))

  it('names the first term that fails and counts the rest', () => {
    const terms = termsOf((n) => (-1) ** n, 10)
    expect(checkLimit(terms, 1, 0.5, 4)).toEqual({ status: 'violated', error: 2, at: [5], count: 3 })
  })

  it('needs every term', () =>
    expect(checkLimit(termsOf((n) => 1 / (n - 3), 10), 0, 1, 5)).toEqual({ status: 'undefined', at: 3 }))
})

describe('checkCauchy', () => {
  it('is defeated by the harmonic sums while N leaves half of the terms', () => {
    // H_2N - H_N >= 1/2 for every N.
    for (let from = 1; from <= 100; from++) {
      expect(checkCauchy(harmonic, 0.5, from).status).toBe('violated')
    }
  })

  it('can be fooled by a short tail, which is why the lesson states the truth', () =>
    expect(checkCauchy(harmonic, 0.3, 150).status).toBe('clear'))
})

it('gives the range of the tail', () => {
  const terms = termsOf((n) => (-1) ** n * (1 + 1 / n), 50)
  expect(tailRange(terms, 10)).toEqual({ high: 10, low: 11 })
})
