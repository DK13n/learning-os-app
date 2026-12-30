import { readdirSync, readFileSync } from 'node:fs'
import { Ajv } from 'ajv'
import { describe, expect, it } from 'vitest'
import { blockSchema, blockTypeSchema, driveFileSchema, validateDriveFile, type DriveFile } from '.'

type Json = Record<string, unknown>
type Path = (string | number)[]
interface JsonSchema {
  const?: unknown
  enum?: unknown[]
  type?: string | string[]
  required?: string[]
  properties?: Record<string, JsonSchema>
  additionalProperties?: boolean | JsonSchema
  items?: JsonSchema
  minItems?: number
  minLength?: number
  minimum?: number
  maximum?: number
  pattern?: string
}

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8')) as Json

const jsonSchemas = new Map(
  readdirSync('schemas').map((name) => [
    name.replace('.schema.json', ''),
    readJson(`schemas/${name}`) as JsonSchema,
  ]),
)
const fixtures = readdirSync('fixtures').flatMap((room) =>
  readdirSync(`fixtures/${room}`).map((name) => ({
    room,
    name,
    data: readJson(`fixtures/${room}/${name}`),
  })),
)
const ajv = new Ajv({ allowUnionTypes: true })
const validators = new Map([...jsonSchemas].map(([type, schema]) => [type, ajv.compile(schema)]))

describe('fixtures', () => {
  it.each(fixtures)('$room/$name passes Zod and its JSON Schema unchanged', ({ name, data }) => {
    const result = validateDriveFile(name, data)
    expect(result).toEqual({ ok: true, filename: name, file: data })
    expect(validators.get(data.file_type as string)!(data)).toBe(true)
  })

  it('covers all 9 file types in both classrooms', () => {
    for (const room of ['demo_english', 'demo_math_code']) {
      const types = new Set(fixtures.filter((f) => f.room === room).map((f) => f.data.file_type))
      expect([...types].sort()).toEqual([...jsonSchemas.keys()].sort())
    }
  })

  it.each(['demo_english', 'demo_math_code'])('%s registry lists every bank and lesson', (room) => {
    const files = fixtures.filter((f) => f.room === room).map((f) => driveFileSchema.parse(f.data))
    const pick = <T extends DriveFile['file_type']>(type: T) =>
      files.filter((f): f is Extract<DriveFile, { file_type: T }> => f.file_type === type)
    const registry = pick('registry_index')[0]!

    const listedBanks = registry.exercise_banks.map((b) => [b.group_slug, b.item_count])
    const actualBanks = pick('exercise_bank').map((b) => [b.group_slug, b.items.length])
    expect(listedBanks.sort()).toEqual(actualBanks.sort())

    const listedLessons = registry.weeks.flatMap((w) => w.lessons.map((l) => l.lesson_id))
    expect(listedLessons).toEqual(pick('lesson').map((l) => l.lesson_id))
  })
})

/** Walks a JSON Schema beside a valid sample and yields edits that each break one rule. */
function* violations(
  schema: JsonSchema,
  value: unknown,
  path: Path = [],
): Generator<{ rule: string; path: Path; remove?: true; value?: unknown }> {
  const at = (rule: string, bad: unknown) => ({ rule, path, value: bad })
  if (schema.const !== undefined) yield at('const', '__wrong__')
  if (schema.enum) yield at('enum', '__wrong__')
  if (schema.type) yield at('type', Symbol.for('wrong-type'))
  if (schema.minimum !== undefined) yield at('minimum', schema.minimum - 1)
  if (schema.maximum !== undefined) yield at('maximum', schema.maximum + 1)
  if ([schema.type].flat().includes('integer')) yield at('integer', (schema.minimum ?? 0) + 0.5)
  if (schema.minItems) yield at('minItems', [])
  if (schema.minLength) yield at('minLength', '')
  if (schema.pattern) yield at('pattern', 'Not Valid!')

  if (Array.isArray(value)) {
    if (schema.items && value.length) yield* violations(schema.items, value[0], [...path, 0])
  } else if (value && typeof value === 'object') {
    for (const key of schema.required ?? []) {
      yield { rule: 'required', path: [...path, key], remove: true }
    }
    for (const [key, child] of Object.entries(value)) {
      const extra = schema.additionalProperties
      const childSchema = schema.properties?.[key] ?? (typeof extra === 'object' ? extra : undefined)
      if (childSchema) yield* violations(childSchema, child, [...path, key])
    }
  }
}

function applyEdit(root: unknown, edit: { path: Path; remove?: true; value?: unknown }): unknown {
  // An object is never a valid value where the schema expects a scalar or array, and vice versa.
  const wrongType = (old: unknown) =>
    old && typeof old === 'object' && !Array.isArray(old) ? 'text' : {}
  const copy = { root: structuredClone(root) } as Json
  const keys: Path = ['root', ...edit.path]
  const last = keys.pop()!
  const parent = keys.reduce<Json>((node, key) => node[key] as Json, copy)
  if (edit.remove) delete parent[last]
  else parent[last] = typeof edit.value === 'symbol' ? wrongType(parent[last]) : edit.value
  return copy.root
}

describe('Zod is as strict as schemas/*.schema.json', () => {
  it.each([...jsonSchemas.keys()])('%s', (type) => {
    const samples = fixtures.filter((f) => f.data.file_type === type)
    let checked = 0
    for (const { data } of samples) {
      for (const edit of violations(jsonSchemas.get(type)!, data)) {
        const broken = applyEdit(data, edit)
        const label = `${edit.rule} at ${edit.path.join('.')}`
        expect(validators.get(type)!(broken), `JSON Schema: ${label}`).toBe(false)
        expect(driveFileSchema.safeParse(broken).success, `Zod: ${label}`).toBe(false)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(10)
  })
})

const addExtras = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(addExtras)
  if (!value || typeof value !== 'object') return value
  const entries = Object.entries(value).map(([k, v]) => [k, k === 'mastery_by_concept' ? v : addExtras(v)])
  return { ...Object.fromEntries(entries), x_future_field: 'kept' }
}

it.each(fixtures)('keeps unknown fields at every level of $room/$name', ({ data }) => {
  const extended = addExtras(data)
  expect(driveFileSchema.parse(extended)).toEqual(extended)
})

const blocks: Record<string, Json> = {
  markdown_math: { markdown: '$x$' },
  visual_diagram: {
    diagram_engine: 'chart_json',
    alt_text: 'chart',
    chart_spec: {
      chart_type: 'bar',
      data: [{ day: 'Mon', score: 5 }],
      x_key: 'day',
      series: [{ data_key: 'score', label: 'Score' }],
    },
  },
  math_graph: {
    x_domain: [-1, 1],
    y_domain: [-1, 1],
    functions: [{ expr: 'x', label: 'f' }],
    vectors: [{ from: [0, 0], to: [1, 1] }],
  },
  visual_lab: {
    lab: 'epsilon_delta',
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
      delta_expr: 'epsilon',
    },
    alt_text: 'lab',
  },
  audio_speech: { lang: 'en-US', text: 'Hi', dialogue_turns: [{ speaker: 'A', text: 'Hi' }] },
  code_showcase: { language: 'python', code: 'x = 1', annotations: [{ line: 1, note: 'assign' }] },
  mcq: {
    prompt: '?',
    options: [{ id: 'a', content: 'A' }],
    correct_ids: ['a'],
    explanation: '.',
    media_block: { block_id: 'm', block_type: 'code_showcase', language: 'js', code: '1' },
  },
  fill_blank: {
    prompt_template: '{{b1}}',
    blanks: [{ id: 'b1', accepted_answers: ['1'] }],
    word_bank: ['1'],
    explanation: '.',
  },
  matching: { instruction: '.', pairs: [{ id: 'p', left: 'a', right: 'b', left_type: 'latex' }] },
  ordering: { instruction: '.', items: [{ id: 'i', content: 'a' }], correct_order: ['i'], explanation: '.' },
  flashcard_deck: { cards: [{ id: 'c', front: 'a', back: 'b' }] },
  speaking_practice: { mode: 'roleplay', lang: 'en-US', prompt: '.', key_phrases: [], rubric_criteria: [] },
  code_exercise: {
    language: 'python',
    prompt: '.',
    starter_code: '',
    test_cases: [{ id: 't', description: '.', input: 'f()', expected_output: '1' }],
    solution_code: '.',
    explanation: '.',
  },
}

describe('block contract', () => {
  it.each(blockTypeSchema.options)('%s accepts a full block and rejects a bare one', (type) => {
    const base = { block_id: 'b', block_type: type }
    const block = { ...base, ...blocks[type] }
    expect(blockSchema.parse(block)).toEqual(block)
    expect(blockSchema.safeParse(base).success).toBe(false)
  })

  it('rejects an unknown block type', () => {
    expect(blockSchema.safeParse({ block_id: 'b', block_type: 'video' }).success).toBe(false)
  })
})

describe('diagnostics', () => {
  it('reports the filename and the path of the bad field', () => {
    const lesson = structuredClone(fixtures.find((f) => f.data.file_type === 'lesson')!.data)
    const sections = lesson.sections as { blocks: Json[] }[]
    delete sections[0]!.blocks[0]!.markdown
    expect(validateDriveFile('W01_S01_lesson.json', lesson)).toMatchObject({
      ok: false,
      filename: 'W01_S01_lesson.json',
      issues: [{ path: 'sections[0].blocks[0].markdown' }],
    })
  })

  it.each([null, 'text', [], {}, { file_type: 'nope' }])('does not throw on %j', (data) => {
    expect(validateDriveFile('x.json', data).ok).toBe(false)
  })
})
