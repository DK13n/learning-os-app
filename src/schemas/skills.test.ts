import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { saysPhrase } from '../lib/grading/text'
import { speakingPracticeBlockSchema, visualLabBlockSchema } from './blocks'
import { blockTypeSchema } from './common'

/** The skills carry their own copy of the standard, so that they work in Gemini and any other agent. */
const standard = 'docs/gemini/02_CHUAN_JSON.md'
const copies = [
  'docs/GEMINI_JSON_STANDARD.md',
  'skills/learning-lesson-author-v2/SKILL.md',
  'skills/learning-exercise-builder-v2/SKILL.md',
]

const sectionOf = (type: string, path: string) => {
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n')
  const section = new RegExp(`^#+ [\\d.]+ \`${type}\`.*\\n([\\s\\S]+?)^(?:#|---$)`, 'm').exec(text)?.[1]
  if (!section) throw new Error(`No ${type} section in ${path}`)
  return section
}
const speakingSection = (path: string) => sectionOf('speaking_practice', path)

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

it.each([standard, ...copies, 'skills/learning-qa-publisher-v2/SKILL.md'])('%s asks for a blank line before lists', (path) => {
  const text = readFileSync(path, 'utf8')
  expect(text).toContain('- **Danh sách:** luôn để một dòng trống (`\\n\\n`)')
  expect(text).toContain('Mỗi danh sách trong trường hiểu Markdown có một dòng trống')
})

describe('visual_lab', () => {
  const section = sectionOf('visual_lab', standard)
  const examples = [...section.matchAll(/```json\n([\s\S]+?)```/g)].map(([, json]) => JSON.parse(json!))

  it.each(copies)('%s has the same rules', (path) => {
    // Exercises use it only inside a question, so that skill leaves out the examples.
    const expected = path.includes('exercise-builder') ? section.slice(0, section.indexOf('```json')) : section
    expect(sectionOf('visual_lab', path).trim()).toBe(expected.trim())
  })

  it('gives one valid example of each model', () => {
    for (const example of examples) expect(visualLabBlockSchema.parse(example)).toEqual(example)
    expect(examples.map((example) => example.lab)).toEqual(
      visualLabBlockSchema.options.map((option) => option.shape.lab.value),
    )
  })

  it.each([...copies.slice(1), 'skills/learning-qa-publisher-v2/SKILL.md'])('%s checks it before writing', (path) =>
    expect(readFileSync(path, 'utf8')).toContain('Mỗi `visual_lab` đã tính thử biểu thức'))
})

it.each([standard, copies[0]!, copies[1]!])('%s describes every block type', (path) => {
  for (const type of blockTypeSchema.options) expect(sectionOf(type, path)).toBeTruthy()
})

/** One command runs again and again until a lesson is done, so the skills must agree on it. */
const chain = 'CHẠY TIẾP CHUỖI BÀI HỌC'
const quota = 'ceil(T × k / S) − ceil(T × (k − 1) / S)'
const skill = (name: string) => readFileSync(`skills/learning-${name}-v2/SKILL.md`, 'utf8').replace(/\r\n/g, '\n')

it('schedules the resumable command that the publishing skill knows', () => {
  expect(skill('qa-publisher')).toContain(`### Chuỗi: ${chain}\n`)
  expect(skill('pipeline-orchestrator')).toContain(`Việc cần làm: ${chain}\n`)
})

it('counts the exercises of a lesson the same way in both skills', () => {
  expect(skill('exercise-builder')).toContain(quota)
  expect(skill('qa-publisher')).toContain(quota)
})

it('keeps the file rules identical in every skill that writes to a class', () => {
  const rules = ['weekly-planner', 'lesson-author', 'exercise-builder', 'qa-publisher', 'pipeline-orchestrator'].map(
    (name) => /QUY TẮC GHI FILE LEARNING OS\n[\s\S]+?```/.exec(skill(name))?.[0],
  )
  expect(rules[0]).toBeTruthy()
  expect(new Set(rules).size).toBe(1)
})

it('guides the owner with full commands for the same skills as the schedule cards', () => {
  const commands = (name: string) =>
    [...skill(name).matchAll(/```text\n([\s\S]+?)```/g)].map(([, text]) => text!).filter((text) => text.includes('Lớp: <PROJECT_ID>'))
  const skills = (text: string) => [...new Set(text.match(/learning-[a-z-]+-v2/g))].sort().join()
  const guide = commands('guide')
  expect(guide).toHaveLength(3)
  expect(guide.map(skills).sort()).toEqual(commands('pipeline-orchestrator').map(skills).sort())
  expect(guide.filter((text) => text.includes(`Việc cần làm: ${chain}\n`))).toHaveLength(1)
  for (const text of guide) expect(text).toContain('Không mở được skill thì dừng')
})
