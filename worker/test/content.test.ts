import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkCoursePlan, checkLesson, type LessonSlot } from '../src/content/check'
import { parseWithRepair } from '../src/content/repair'
import { warmUp } from '../src/warmUp'
import type { Lesson } from '../../src/schemas'
import { blockTypeSchema } from '../../src/schemas/common'

const fixture = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')
const repoFile = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const slot: LessonSlot = {
  slotKey: 'lesson:W01_S01',
  projectId: 'lop-thu-english',
  lessonId: 'W01_S01',
  minimumQaScore: 90,
}
const goodText = () => parseWithRepair(fixture('lesson-missing-comma.txt')).data
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests break lessons on purpose
const lessonWith = (change: (lesson: any) => void) => {
  const lesson = goodText()
  change(lesson)
  return checkLesson(JSON.stringify(lesson), slot)
}
const paths = (result: ReturnType<typeof checkLesson>) =>
  result.status === 'invalid' ? result.issues.map((issue) => issue.path) : result.status

describe('parseWithRepair', () => {
  it('leaves correct JSON alone', () => {
    const data = { a: 'Nói "xin chào"\nrồi \\frac{1}{2}', b: ['x', { c: 1 }], d: 'C:\\' }
    for (const text of [JSON.stringify(data), JSON.stringify(data, null, 2)]) {
      expect(parseWithRepair(text)).toEqual({ data, repaired: false })
    }
  })

  it.each([
    ['properties', '{\n"a": "x"\n"b": 1\n}', { a: 'x', b: 1 }],
    ['after a number', '{\n"a": 1\n"b": true\n}', { a: 1, b: true }],
    ['array items', '[\r\n{"a": 1}\r\n{"a": 2}\r\n]', [{ a: 1 }, { a: 2 }]],
    ['lists', '{"a": [\n["x"]\n["y"]\n]\n"b": {}\n}', { a: [['x'], ['y']], b: {} }],
  ])('adds a missing comma: %s', (_, text, data) =>
    expect(parseWithRepair(text)).toEqual({ data, repaired: true }))

  it('fixes doubled escapes of quotes', () => {
    const text = String.raw`{"a": "Dùng \\"Hi.\\", rồi \\"Bye\\"", "b": "**\\"X.\\"**"}`
    expect(parseWithRepair(text).data).toEqual({ a: 'Dùng "Hi.", rồi "Bye"', b: '**"X."**' })
  })

  it('keeps a string that ends with a backslash', () =>
    expect(parseWithRepair('{"a": "C:\\\\",\n"b": 1\n"c": 2}').data).toEqual({ a: 'C:\\', b: 1, c: 2 }))

  it.each(['{"a": 1', '{"a": }', 'Đây là bài học: {"a": 1}', '{"a": 1}\n{"b": 2}', '{"a": "x" "b": 1}'])(
    'does not guess: %s',
    (text) => expect(() => parseWithRepair(text)).toThrow(SyntaxError),
  )

  it('turns typed line breaks into real ones, but not LaTeX or code', () => {
    const data = {
      markdown: 'Một\\nHai\\n\\n$a \\neq b$, $\\nabla f$, `a\\nb`\\n$$\\nx^2\\n$$',
      starter_code: 'print("a\\nb")',
    }
    expect(parseWithRepair(JSON.stringify(data))).toEqual({
      data: {
        markdown: 'Một\nHai\n\n$a \\neq b$, $\\nabla f$, `a\\nb`\n$$\nx^2\n$$',
        starter_code: 'print("a\\nb")',
      },
      repaired: true,
    })
  })

  it('keeps a typed line break in a file that has real ones', () => {
    const data = { a: 'Gõ \\n để xuống dòng', b: 'Một\nHai' }
    expect(parseWithRepair(JSON.stringify(data))).toEqual({ data, repaired: false })
  })
})

describe('checkLesson', () => {
  it.each(['lesson-51-errors.txt', 'lesson-missing-comma.txt'])(
    'accepts what Gemini really wrote after repairing it: %s',
    (name) => {
      const result = checkLesson(fixture(name), slot)
      expect(result).toMatchObject({ status: 'draft', repaired: true })
      const text = JSON.stringify('data' in result && result.data)
      expect(text).not.toContain('\\\\')
      expect(text).toContain('\\n')
    },
  )

  it('sees blank files and its own placeholder as not written', () => {
    const placeholder = repoFile('docs/gemini/thu-nghiem/W01_S01_lesson.json')
    expect(checkLesson('\uFEFF\r\n', slot).status).toBe('empty')
    expect(checkLesson(placeholder, slot).status).toBe('empty')
    expect(paths(checkLesson(placeholder, { ...slot, slotKey: 'lesson:W01_S02' }))).toEqual(['slot_key'])
  })

  it('rejects a placeholder left in front of the lesson', () => {
    const text = `${repoFile('docs/gemini/thu-nghiem/W01_S01_lesson.json')}\n${JSON.stringify(goodText())}`
    expect(checkLesson(text, slot).status).toBe('invalid')
  })

  it('names the field that breaks the schema', () =>
    expect(paths(lessonWith((l) => delete l.inline_exercises[0].explanation))).toEqual([
      'inline_exercises[0].explanation',
    ]))

  it('rejects a lesson written to the wrong file', () =>
    expect(paths(checkLesson(JSON.stringify(goodText()), { ...slot, lessonId: 'W01_S02' }))).toEqual([
      'lesson_id',
      'session_number',
    ]))

  it('publishes only above the minimum score', () => {
    const published = (score: number) =>
      lessonWith((l) => {
        l.status = 'published'
        l.qa_metadata.qa_score = score
      })
    expect(paths(published(89))).toEqual(['qa_metadata.qa_score'])
    expect(published(90).status).toBe('published')
  })

  it('finds repeated IDs and answers that point nowhere', () => {
    expect(
      paths(
        lessonWith((l) => {
          l.inline_exercises[0].correct_ids = ['z']
          l.inline_exercises[1].options[1].id = 'a'
          l.inline_exercises[1].correct_ids = ['a']
          l.inline_exercises[2].blanks[0].id = 'b9'
          l.inline_exercises[3].block_id = 'ex1'
        }),
      ),
    ).toEqual([
      'sections',
      'inline_exercises[0].correct_ids',
      'inline_exercises[1].options',
      'inline_exercises[2].prompt_template',
      'inline_exercises[2].prompt_template',
    ])
  })

  it('rejects a file that would not fit the database', () =>
    expect(checkLesson('ế'.repeat(600_000), slot)).toMatchObject({ status: 'invalid' }))
})

describe('checkCoursePlan', () => {
  const sample = () => JSON.parse(repoFile('docs/ONLINE_STORE_SPEC.md').match(/```json\r?\n([\s\S]*?)```/)![1]!)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tests break plans on purpose
  const planWith = (change: (plan: any) => void) => {
    const plan = sample()
    change(plan)
    const result = checkCoursePlan(JSON.stringify(plan))
    return result.status === 'invalid' ? result.issues.map((issue) => issue.path) : result.status
  }

  it('accepts the sample in the specification', () => expect(planWith(() => {})).toBe('published'))

  it.each<[string, Parameters<typeof planWith>[0], string]>([
    ['number of weeks', (p) => p.weeks.pop(), 'curriculum_roadmap.total_weeks'],
    ['lesson ID', (p) => (p.weeks[1].sessions[0].lesson_id = 'W01_S01'), 'weeks[1].sessions[0].lesson_id'],
    ['week order', (p) => (p.weeks[1].week_number = 3), 'weeks[1].week_number'],
    ['group slug', (p) => (p.lesson_blueprint.exercise_groups[0].slug = 'Từ vựng'), 'lesson_blueprint.exercise_groups[0].slug'],
    ['project ID', (p) => (p.project_id = 'English B1'), 'project_id'],
  ])('rejects a wrong %s', (_, change, path) => expect(planWith(change)).toEqual([path]))
})

describe('visual_lab', () => {
  const lab = {
    block_id: 'lab',
    block_type: 'visual_lab',
    lab: 'epsilon_delta',
    alt_text: 'a',
    params: {
      expr: 'x',
      a: 0,
      limit: 0,
      mode: 'limit',
      holds: true,
      x_domain: [-1, 1],
      y_domain: [-1, 1],
      epsilon: { min: 0.1, max: 1, step: 0.1, default: 1 },
      delta: { min: 0.1, max: 1, step: 0.1, default: 1 },
    },
  }
  const withLab = (params: object) =>
    paths(lessonWith((l) => (l.sections[0].blocks = [{ ...lab, params: { ...lab.params, ...params } }])))
  const range = lab.params.epsilon

  it('accepts a lab', () => expect(withLab({})).toBe('draft'))

  it.each<[string, object, string]>([
    ['reversed domain', { y_domain: [1, -1] }, 'y_domain'],
    ['epsilon of zero', { epsilon: { ...range, min: 0 } }, 'epsilon'],
    ['default out of range', { delta: { ...range, default: 2 } }, 'delta'],
    ['delta wider than the plot', { a: 0.5 }, 'delta'],
  ])('rejects a %s', (_, params, field) =>
    expect(withLab(params)).toEqual([`sections[0].blocks[0].params.${field}`]))

  const { min, max, step } = range
  const y_domain = [0, 1]
  const sequence = { expr: '1/n', n_max: 50, y_domain }
  const functions = { expr: 'x^n', limit_expr: '0', y_domain, n_max: 50, holds: false, epsilon: range }
  const withOther = (name: string, params: object) =>
    paths(lessonWith((l) => (l.sections[0].blocks = [{ ...lab, lab: name, params }])))

  it.each<[string, object, string | string[]]>([
    ['sequence_limit', { ...sequence, view: 'limit', limit: 0, holds: true, epsilon: range }, 'draft'],
    ['sequence_limit', { ...sequence, view: 'cauchy', holds: true, epsilon: range }, 'draft'],
    ['sequence_limit', { ...sequence, view: 'limsup', limsup: 1, liminf: 0 }, 'draft'],
    ['sequence_limit', { ...sequence, view: 'limsup', limsup: 0, liminf: 1 }, ['liminf']],
    ['sequence_limit', { ...sequence, view: 'limit', holds: true, epsilon: range }, ['limit']],
    ['sequence_limit', { ...sequence, view: 'cauchy', holds: true, epsilon: { min, max, step, default: 9 } }, ['epsilon']],
    ['function_sequence', { ...functions, domain: { from: 0, to: 1 } }, 'draft'],
    ['function_sequence', { ...functions, domain: { from: 1, to: 1 } }, ['domain']],
    ['function_sequence', { ...functions, domain: { from: 0, to: 1 }, n_max: 101 }, ['n_max']],
  ])('%s %o: %o', (name, params, result) =>
    expect(withOther(name, params)).toEqual(
      Array.isArray(result) ? result.map((field) => `sections[0].blocks[0].params.${field}`) : result,
    ))

  it('keeps the conclusion out of a question', () => {
    const asMedia = (media: object) =>
      paths(lessonWith((l) => {
        l.sections[0].blocks = [
          {
            block_id: 'q',
            block_type: 'mcq',
            prompt: 'a',
            options: [{ id: 'a', content: 'a' }],
            correct_ids: ['a'],
            explanation: 'a',
            media_block: media,
          },
        ]
      }))
    expect(asMedia(lab)).toEqual(['sections[0].blocks[0].media_block.hide_conclusion'])
    expect(asMedia({ ...lab, hide_conclusion: true })).toBe('draft')
  })
})

describe('warmUp', () => {
  it('uses valid samples: a plan, and a lesson to repair with every block type', () => {
    const { lesson, coursePlan, others, progress, feedback, settings, message } = warmUp()
    expect([...progress, feedback, settings, message]).toEqual([undefined, undefined, true, true, true])
    expect([coursePlan, ...others].map((result) => result.status)).toEqual(Array(7).fill('published'))
    expect(lesson).toMatchObject({ status: 'draft', repaired: true })
    const used = 'data' in lesson && (lesson.data as Lesson).sections[0]!.blocks.map((block) => block.block_type)
    expect([...new Set(used || [])]).toEqual(blockTypeSchema.options)
  })
})
