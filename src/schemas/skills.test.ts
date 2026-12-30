import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { saysPhrase } from '../lib/grading/text'
import { speakingPracticeBlockSchema } from './blocks'

/** The skills carry their own copy of the standard, so that they work in Gemini and any other agent. */
const standard = 'docs/gemini/02_CHUAN_JSON.md'
const copies = [
  'docs/GEMINI_JSON_STANDARD.md',
  'skills/learning-lesson-author-v2/SKILL.md',
  'skills/learning-exercise-builder-v2/SKILL.md',
]

const speakingSection = (path: string) => {
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
  const section = /^#+ [\d.]+ `speaking_practice`.*\n([\s\S]+?)^#/m.exec(text)?.[1]
  if (!section) throw new Error(`No speaking_practice section in ${path}`)
  return section
}

it.each(copies)('%s has the same rules for speaking exercises', (path) => {
  expect(speakingSection(path)).toBe(speakingSection(standard))
})

it('gives an example that follows its own rules', () => {
  const json = /```json\n([\s\S]+?)```/.exec(speakingSection(standard))![1]!
  const block = speakingPracticeBlockSchema.parse(JSON.parse(json))
  expect(block.sample_answers).toHaveLength(1)
  for (const { text } of block.sample_answers!) {
    expect(block.key_phrases.filter((phrase) => !saysPhrase(text, phrase, block.lang))).toEqual([])
  }
})

it.each([...copies.slice(1), 'skills/learning-qa-publisher-v2/SKILL.md'])('%s asks for model answers', (path) => {
  expect(readFileSync(path, 'utf8')).toContain('có `sample_answers`, và mỗi câu mẫu')
})
