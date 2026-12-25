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
import { exerciseTitle, filterItems, pickSprint, practiceGroups, sessionPath, toBankAttempt } from './practice'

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
    const many = Array.from({ length: 12 }, (_, i) => ({
      ...items[0]!,
      item: { ...items[0]!.item, exercise_id: `e${i}` },
    }))
    expect(new Set(pickSprint(many)).size).toBe(5)
    expect(pickSprint([])).toEqual([])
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
})
