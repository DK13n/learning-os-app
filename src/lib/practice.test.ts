import { describe, expect, it } from 'vitest'
import manifestJson from '../../fixtures/demo_english/00_Project_Manifest.json'
import registryJson from '../../fixtures/demo_english/00_Registry_Index.json'
import progressJson from '../../fixtures/demo_english/learner_progress.json'
import speakingJson from '../../fixtures/demo_english/speaking_roleplay_bank.json'
import vocabJson from '../../fixtures/demo_english/vocab_flashcards_bank.json'
import {
  blockSchema,
  exerciseAttemptSchema,
  exerciseBankSchema,
  learnerProgressSchema,
  projectManifestSchema,
  registryIndexSchema,
  type InteractiveBlock,
} from '../schemas'
import { mergeLearnerProgress } from '../services/drive/progressMerge'
import {
  exerciseTitle,
  filterItems,
  needsReview,
  pickRandom,
  pickSprint,
  practiceGroups,
  practiceSets,
  randomChoice,
  remaining,
  sessionPath,
  toBankAttempt,
} from './practice'

const manifest = projectManifestSchema.parse(manifestJson)
const registry = registryIndexSchema.parse(registryJson)
const progress = learnerProgressSchema.parse(progressJson)
const vocab = exerciseBankSchema.parse(vocabJson)
const speaking = exerciseBankSchema.parse(speakingJson)
const [DECK, MATCH] = vocab.items.map((i) => i.exercise_id) as [string, string]

const fresh = practiceGroups(manifest, registry, [vocab, speaking], progress)
const items = fresh.flatMap((g) => g.items)
const ids = (list: typeof items) => list.map((p) => p.item.exercise_id)
const itemOf = (id: string) => items.find((p) => p.item.exercise_id === id)!

/** Progress after the given scores, in order. */
const after = (...scores: [id: string, scorePct: number][]) =>
  mergeLearnerProgress(
    progress,
    scores.map(([id, scorePct], i) => ({
      kind: 'attempt',
      attempt: {
        ...toBankAttempt(itemOf(id), { scorePct, isCorrect: scorePct === 100 }, 3),
        attempted_at: new Date(Date.UTC(2026, 11, 27, i)).toISOString(),
      },
    })),
  )
const itemsAfter = (...scores: Parameters<typeof after>) =>
  practiceGroups(manifest, registry, [vocab, speaking], after(...scores)).flatMap((g) => g.items)

describe('practiceGroups', () => {
  it('follows the manifest and keeps groups without a bank', () => {
    expect(fresh.map((g) => g.slug)).toEqual(
      manifest.lesson_blueprint.exercise_groups.map((g) => g.slug),
    )
    const planned = structuredClone(manifest)
    planned.lesson_blueprint.exercise_groups.push({ slug: 'later', title: 'Later' })
    const groups = practiceGroups(planned, registry, [vocab], progress)
    expect(groups.map((g) => [g.slug, g.items.length > 0, g.isMissing])).toEqual([
      ['vocab_flashcards', true, false],
      ['speaking_roleplay', false, true],
      ['later', false, false],
    ])
  })

  it('shows the latest bank score and ignores lesson attempts with the same ID', () => {
    const p = after([DECK, 100], [DECK, 40])
    p.exercise_attempts.push({
      ...p.exercise_attempts.at(-1)!,
      source_type: 'inline_lesson',
      score_pct: 99,
    })
    const [deck] = practiceGroups(manifest, registry, [vocab], p)[0]!.items
    expect(deck!.score).toBe(40)
  })
})

describe('filterItems', () => {
  it('filters by group, type, level and concept', () => {
    expect(ids(filterItems(items, { group: 'vocab_flashcards' }))).toEqual([DECK, MATCH])
    expect(ids(filterItems(items, { type: 'matching' }))).toEqual([MATCH])
    expect(ids(filterItems(items, { concept: 'modal_verbs' }))).toContain(MATCH)
    expect(ids(filterItems(items, { concept: 'modal_verbs' }))).not.toContain(DECK)
    expect(filterItems(items, { level: 9 })).toEqual([])
    expect(filterItems(items, { level: 0, type: '' })).toHaveLength(items.length)
  })

  it('filters by what was tried and what is weak', () => {
    const list = itemsAfter([DECK, 100], [MATCH, 20])
    expect(ids(filterItems(list, { show: 'new' }))).not.toContain(DECK)
    expect(ids(filterItems(list, { show: 'retry' }))).toEqual([MATCH])
    // modal_verbs fell to 20%; polite_requests stayed above the threshold.
    expect(ids(filterItems(list, { show: 'weak' }))).toContain(MATCH)
    expect(ids(filterItems(list, { show: 'weak' }))).not.toContain(DECK)
  })
})

describe('pickSprint', () => {
  it('puts failed exercises first and mastered ones last', () => {
    for (let i = 0; i < 20; i++) {
      const picked = pickSprint(itemsAfter([DECK, 100], [MATCH, 20]))
      expect(picked[0]).toBe(MATCH)
      expect(picked.at(-1)).toBe(DECK)
    }
  })
  it('takes at most the requested number, without repeats', () => {
    expect(new Set(pickSprint(copies(12))).size).toBe(10)
    expect(pickSprint([])).toEqual([])
  })
})

/** Exercises `e0`, `e1`... of the given week. */
const copies = (count: number, week = 1) =>
  Array.from({ length: count }, (_, i) => ({
    ...items[0]!,
    item: { ...items[0]!.item, exercise_id: `w${week}e${i}`, week_number: week },
  }))

describe('practiceSets', () => {
  const group = { ...fresh[0]!, slug: 'g', title: 'G' }

  it('makes one set per week and group, latest week first', () => {
    const sets = practiceSets([
      { ...group, items: [...copies(2, 1), ...copies(3, 2)] },
      { ...group, slug: 'h', title: 'H', items: copies(1, 1) },
      { ...group, slug: 'none', items: [] },
    ])
    expect(sets.map((s) => [s.id, s.title, s.items.length])).toEqual([
      ['2.g.1', 'G', 3],
      ['1.g.1', 'G', 2],
      ['1.h.1', 'H', 1],
    ])
  })

  it('splits long sets evenly and keeps every exercise once', () => {
    expect(practiceSets([{ ...group, items: copies(20) }])).toHaveLength(1)
    const list = copies(45)
    const sets = practiceSets([{ ...group, items: list }])
    expect(sets.map((s) => s.items.length)).toEqual([15, 15, 15])
    expect(sets.map((s) => s.title)).toEqual(['G, đề 1', 'G, đề 2', 'G, đề 3'])
    expect(sets.flatMap((s) => s.items)).toEqual(list)
  })

  it('counts what passed and offers untried exercises before failed ones', () => {
    const [failed, passed, untried] = copies(3)
    const list = [{ ...failed!, score: 40 }, { ...passed!, score: 70 }, untried!]
    expect(practiceSets([{ ...group, items: list }])[0]!.passed).toBe(1)
    expect(remaining(list)).toEqual({ kind: 'new', items: [untried] })
    expect(remaining(list.slice(0, 2))).toEqual({ kind: 'retry', items: [list[0]] })
    expect(remaining([list[1]!]).items).toEqual([])
    expect(needsReview(list.map((p) => ({ ...p, isWeak: false })))).toEqual([
      { ...list[0], isWeak: false },
    ])
  })
})

describe('random rounds', () => {
  const list = [...copies(12, 1), ...copies(25, 2)]

  it('takes the requested number without repeats, or everything', () => {
    expect(new Set(pickRandom(list, 20)).size).toBe(20)
    expect(new Set(pickRandom([...list, ...list], 0)).size).toBe(37)
  })

  it('reads the choices from the address and drops impossible ones', () => {
    const choice = (query: string) => randomChoice(new URLSearchParams(query), list)
    expect(choice('')).toMatchObject({ weeks: [], count: 37, sizes: [10, 20, 30], size: 10 })
    expect(choice('size=20&week=2')).toMatchObject({ weeks: [2], count: 25, sizes: [10, 20], size: 20 })
    expect(choice('size=20&week=1').size).toBe(0)
    expect(choice('size=0').size).toBe(0)
    expect(choice('week=9').count).toBe(37)
  })
})

it('names exercises by title or the first line of the prompt', () => {
  const block = (b: object) => blockSchema.parse({ block_id: 'b', ...b }) as InteractiveBlock
  expect(exerciseTitle(itemOf(DECK).item.block)).toBe('Polite Request Starters')
  expect(
    exerciseTitle(
      block({
        block_type: 'fill_blank',
        prompt_template: '\n## Tính {{b1}} nhé\nThêm',
        blanks: [{ id: 'b1', accepted_answers: ['1'] }],
        explanation: '.',
      }),
    ),
  ).toBe('Tính … nhé')
})

it('writes valid attempts and safe session addresses', () => {
  const attempt = toBankAttempt(itemOf(MATCH), { scorePct: 67, isCorrect: false }, 12)
  expect(exerciseAttemptSchema.parse(attempt)).toEqual(attempt)
  expect(attempt).toMatchObject({ exercise_id: MATCH, source_id: 'vocab_flashcards' })
  const path = sessionPath('c', ['a&b', 'c d'])
  expect(new URL(path, 'http://x').searchParams.getAll('ex')).toEqual(['a&b', 'c d'])
  const from = new URL(sessionPath('c', ['a'], 'size=0&week=2'), 'http://x').searchParams.get('from')
  expect(from).toBe('size=0&week=2')
})
