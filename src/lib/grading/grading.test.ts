import katex from 'katex'
import { describe, expect, it } from 'vitest'
import { compileFunction, mathEquivalent, toLatex } from './math'
import { outputMatches } from './output'
import { scoreDeck, scoreMcq, scoreOrder, shuffled } from './score'
import { compareSpeech, sameText, saysPhrase } from './text'

describe('mathEquivalent', () => {
  it.each([
    ['0.5', '1/2'],
    ['0,5', '1/2'],
    ['-3', '−3'],
    ['2(x+1)', '2x + 2'],
    ['x^2 - 1', '(x-1)(x+1)'],
    ['\\frac{1}{2}', '0.5'],
    ['$\\sqrt{4}$', '2'],
    ['2\\pi', '2*pi'],
    ['ln(e)', '1'],
    ['b*a', 'a*b'],
  ])('%s equals %s', (a, b) => expect(mathEquivalent(a, b)).toBe(true))

  it.each([
    ['0.51', '1/2'],
    ['2x + 1', '2x + 2'],
    ['x', 'y'],
    ['', '2'],
    ['2 +', '2'],
    ['hello world(', '2'],
  ])('%s differs from %s', (a, b) => expect(mathEquivalent(a, b)).toBe(false))
})

describe('compileFunction', () => {
  it.each([
    ['a * x^2 + b', { a: 2, b: 1, x: 3 }, 19],
    ['f(x) = 2x', { x: 4 }, 8],
    ['y = Math.sin(x)', { x: 0 }, 0],
    ['x**2', { x: 3 }, 9],
    ['max(1,2) * x', { x: 1 }, 2],
  ])('%s', (expr, scope, value) => expect(compileFunction(expr)(scope as never)).toBeCloseTo(value))

  it('does not run JavaScript', () => {
    expect(() => compileFunction('globalThis.process.exit()')({ x: 1 })).toThrow()
  })
})

describe('toLatex', () => {
  const plain = (expr: string) => toLatex(expr)?.replace(/\s+/g, '')

  it.each([
    ['a * x^2 + b * x + c', 'a{x}^{2}+bx+c'],
    ['f(x) = 2 * 3', '2\\cdot3'],
    ['min(1, epsilon / 5)', '\\min\\left(1,\\frac{\\varepsilon}{5}\\right)'],
    ['ln(x)', '\\ln\\left(x\\right)'],
    ['x +* 2', undefined],
  ])('%s', (expr, latex) => expect(plain(expr)).toBe(latex))

  it('gives KaTeX something it can set, with cases in Vietnamese', () => {
    const latex = toLatex('x >= 0 ? 1 : 0')!
    expect(latex).toContain('nếu')
    expect(() => katex.renderToString(latex, { throwOnError: true })).not.toThrow()
  })
})

describe('outputMatches', () => {
  it.each([
    ['[2,-3]', { forms: ['[2, -3]'], json: '[2,-3]' }],
    ['0.3', { forms: ['0.30000000000000004'], json: '0.30000000000000004' }],
    ['hello', { forms: ['hello'], json: '"hello"' }],
    ['"hello"', { forms: ['hello'], json: '"hello"' }],
    ['(1, 2)', { forms: ['(1,2)'] }],
    ['True', { forms: ['True'], json: 'true' }],
    ['a\nb', { forms: ['a  \r\nb\n'] }],
    ['{"b":1,"a":2}', { forms: ['x'], json: '{"a":2,"b":1}' }],
  ])('accepts %s', (expected, actual) => expect(outputMatches(expected, actual)).toBe(true))

  it.each([
    ['[2,-3]', { forms: ['[2,3]'], json: '[2,3]' }],
    ['1', { forms: ['1 1'], json: undefined }],
    ['a b', { forms: ['ab'] }],
  ])('rejects %s', (expected, actual) => expect(outputMatches(expected, actual)).toBe(false))
})

describe('speech', () => {
  it('marks missing words and ignores punctuation and case', () => {
    const result = compareSpeech('Could you please wait?', 'could please WAIT now', 'en-US')
    expect(result.map((w) => [w.word, w.said])).toEqual([
      ['could', true],
      ['you', false],
      ['please', true],
      ['wait', true],
    ])
  })
  it('finds whole phrases only', () => {
    expect(saysPhrase('Give me a moment, please', 'a moment', 'en')).toBe(true)
    expect(saysPhrase('Give me a momentum', 'a moment', 'en')).toBe(false)
  })
})

describe('scores', () => {
  it('does not reward choosing everything', () => {
    expect(scoreMcq(['a', 'b'], ['a', 'b'])).toEqual({ scorePct: 100, isCorrect: true })
    expect(scoreMcq(['a', 'b'], ['a'])).toMatchObject({ scorePct: 50, isCorrect: false })
    expect(scoreMcq(['a', 'b'], ['a', 'b', 'c', 'd'])).toMatchObject({ scorePct: 0 })
  })
  it('scores positions', () => {
    expect(scoreOrder(['a', 'b', 'c', 'd'], ['a', 'b', 'd', 'c']).scorePct).toBe(50)
  })
  it('summarizes a deck in one attempt', () => {
    expect(scoreDeck({ a: 'good', b: 'easy' })).toMatchObject({ isCorrect: true, scorePct: 95 })
    expect(scoreDeck({ a: 'again', b: 'again' })).toMatchObject({ isCorrect: false, selfRating: 'again' })
  })
  it('never starts in the correct order', () => {
    for (let i = 0; i < 50; i++) expect(shuffled(['a', 'b'], ['a', 'b'])).toEqual(['b', 'a'])
  })
  it('compares text without fuss about case, spaces and quotes', () => {
    expect(sameText(' Don’t  go ', "don't go")).toBe(true)
    expect(sameText('Int', 'int', true)).toBe(false)
  })
})
