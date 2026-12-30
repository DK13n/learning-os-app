import { expect, it } from 'vitest'
import type { SpeakingPracticeBlock } from '../../schemas'
import { answerGaps, readReview } from './speaking'

const block = (extra: Partial<SpeakingPracticeBlock> = {}): SpeakingPracticeBlock => ({
  block_id: 'x',
  block_type: 'speaking_practice',
  mode: 'roleplay',
  lang: 'en-US',
  prompt: '',
  key_phrases: ['would you mind', 'the bill'],
  sample_answers: [{ text: 'Excuse me, would you mind checking the bill again, please?' }],
  rubric_criteria: [],
  ...extra,
})

it.each([
  ['Would you mind checking the bill?', [], false],
  ['would you mind the bill', [], true],
  ['the bill would you mind the bill would you mind', [], true],
  ['Can you check the bill for me please', ['would you mind'], false],
])('checks what is missing in "%s"', (said, missing, isTooShort) => {
  expect(answerGaps(block(), said)).toEqual({ missing, isTooShort })
})

it('asks for more than the phrases in lessons without a sample', () => {
  const old = block({ sample_answers: undefined })
  expect(answerGaps(old, 'would you mind the bill').isTooShort).toBe(true)
  expect(answerGaps(old, 'would you mind bringing the bill').isTooShort).toBe(false)
  expect(answerGaps(block({ sample_answers: undefined, key_phrases: [] }), 'yes').isTooShort).toBe(true)
})

it('works for a language written without spaces', () => {
  const japanese = block({
    lang: 'ja-JP',
    key_phrases: ['すみません'],
    sample_answers: [{ text: 'すみません、お会計をお願いします。' }],
  })
  expect(answerGaps(japanese, 'すみません').isTooShort).toBe(true)
  expect(answerGaps(japanese, 'すみません、お会計をお願いします')).toEqual({ missing: [], isTooShort: false })
})

it('caps an answer that is off task and drops corrections it cannot read', () => {
  const review = readReview('Đây: {"on_task":false,"score":95,"corrections":[null,{"said":"a"},{"better":"b"}]}')
  expect(review).toEqual({ scorePct: 40, comment: '', corrections: [{ said: '', better: 'b', why: '' }], improved: '' })
})

it.each(['', 'Xin lỗi', '{"score":90}', '{"on_task":true,"score":"90"}'])('refuses the reply "%s"', (reply) => {
  expect(() => readReview(reply)).toThrow()
})
