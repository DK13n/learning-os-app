export interface AttemptResult {
  isCorrect: boolean
  scorePct: number
  selfRating?: SelfRating
  /** Extra detail stored with the attempt. */
  extra?: Record<string, unknown>
}

export type SelfRating = 'again' | 'hard' | 'good' | 'easy'

export const PASS_PCT = 70

export const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0

/** Each wrong pick cancels a right one, so selecting everything does not score. */
export function scoreMcq(correctIds: string[], chosen: string[]): AttemptResult {
  const right = chosen.filter((id) => correctIds.includes(id)).length
  const wrong = chosen.length - right
  const scorePct = percent(Math.max(0, right - wrong), correctIds.length)
  return { scorePct, isCorrect: scorePct === 100 }
}

export function scoreOrder(correct: string[], given: string[]): AttemptResult {
  const scorePct = percent(correct.filter((id, i) => given[i] === id).length, correct.length)
  return { scorePct, isCorrect: scorePct === 100 }
}

export const ratingPoints: Record<SelfRating, number> = { again: 0, hard: 60, good: 90, easy: 100 }

/** One attempt for the whole deck, from the first rating given to each card. */
export function scoreDeck(ratings: Record<string, SelfRating>): AttemptResult {
  const points = Object.values(ratings).map((rating) => ratingPoints[rating])
  const mean = points.reduce((sum, p) => sum + p, 0) / Math.max(1, points.length)
  const selfRating = (Object.keys(ratingPoints) as SelfRating[]).reduce((best, rating) =>
    Math.abs(ratingPoints[rating] - mean) < Math.abs(ratingPoints[best] - mean) ? rating : best,
  )
  return {
    scorePct: Math.round(mean),
    isCorrect: mean >= PASS_PCT,
    selfRating,
    extra: { card_ratings: ratings },
  }
}

/** A random order that is never already the answer, unless there is nothing to reorder. */
export function shuffled(ids: string[], avoid?: string[]): string[] {
  const result = [...ids]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  if (avoid && result.length > 1 && result.every((id, i) => id === avoid[i])) {
    result.push(result.shift()!)
  }
  return result
}
