import type {
  ExerciseAttempt,
  ExerciseBank,
  InteractiveBlock,
  LearnerProgress,
  ProjectManifest,
  RegistryIndex,
} from '../schemas'
import { PASS_PCT, shuffled, type AttemptResult } from './grading/score'
import { tagLabel } from './messages'

/** Exercises in one round of revising weak spots. */
export const SPRINT_SIZE = 10
/** A set with more exercises than this is split. */
export const SET_SIZE = 20
/** Lengths offered for a random round, besides everything. */
export const RANDOM_SIZES = [10, 20, 30]

export type BankItem = ExerciseBank['items'][number]

export interface PracticeItem {
  item: BankItem
  group: string
  /** Latest score, undefined if never tried. */
  score?: number
  lastTried?: string
  isWeak: boolean
}

export interface PracticeGroup {
  slug: string
  title: string
  description?: string
  items: PracticeItem[]
  /** The registry lists a bank that this device could not load. */
  isMissing: boolean
}

/**
 * Exercise groups in the order the manifest gives them, followed by banks it does not mention.
 * A planned group whose bank does not exist yet is kept, with no items.
 */
export function practiceGroups(
  manifest: ProjectManifest | undefined,
  registry: RegistryIndex | undefined,
  banks: ExerciseBank[],
  progress: LearnerProgress,
): PracticeGroup[] {
  const latest = new Map<string, ExerciseAttempt>()
  // Attempts are stored oldest first.
  for (const attempt of progress.exercise_attempts) {
    if (attempt.source_type === 'exercise_bank') latest.set(attempt.exercise_id, attempt)
  }
  const weak = new Set(progress.summary.weak_concepts)
  const planned = manifest?.lesson_blueprint.exercise_groups ?? []
  const listed = registry?.exercise_banks ?? []
  const slugs = new Set([
    ...planned.map((g) => g.slug),
    ...listed.map((b) => b.group_slug),
    ...banks.map((b) => b.group_slug),
  ])
  return [...slugs].map((slug) => {
    const own = banks.filter((b) => b.group_slug === slug)
    const plan = planned.find((g) => g.slug === slug)
    return {
      slug,
      title:
        plan?.title ??
        own[0]?.group_title ??
        listed.find((b) => b.group_slug === slug)?.title ??
        tagLabel(slug),
      description: own[0]?.description ?? plan?.description,
      isMissing: !own.length && listed.some((b) => b.group_slug === slug),
      items: own
        .flatMap((b) => b.items)
        .map((item) => ({
          item,
          group: slug,
          score: latest.get(item.exercise_id)?.score_pct,
          lastTried: latest.get(item.exercise_id)?.attempted_at,
          isWeak: item.concept_tags.some((tag) => weak.has(tag)),
        })),
    }
  })
}

export interface PracticeSet {
  /** Stable while the bank does not change; used in addresses. */
  id: string
  week: number
  group: string
  /** Position of the group, so that all its sets share a cover. */
  cover: number
  title: string
  description?: string
  items: PracticeItem[]
  passed: number
}

const isPassed = (p: PracticeItem) => p.score !== undefined && p.score >= PASS_PCT
const isFailed = (p: PracticeItem) => p.score !== undefined && p.score < PASS_PCT

/** One set per week and group, split evenly when long. Latest week first. */
export function practiceSets(groups: PracticeGroup[]): PracticeSet[] {
  const all = groups.flatMap((g) => g.items)
  return weeksOf(all).flatMap((week) =>
    groups.flatMap((group, cover) => {
      const items = group.items.filter((p) => p.item.week_number === week)
      const parts = Math.ceil(items.length / SET_SIZE)
      return Array.from({ length: parts }, (_, i) => {
        const own = items.slice(
          Math.round((i * items.length) / parts),
          Math.round(((i + 1) * items.length) / parts),
        )
        return {
          id: `${week}.${group.slug}.${i + 1}`,
          week,
          group: group.slug,
          cover,
          title: parts > 1 ? `${group.title}, đề ${i + 1}` : group.title,
          description: group.description,
          items: own,
          passed: own.filter(isPassed).length,
        }
      })
    }),
  )
}

/** Weeks that have exercises, latest first. */
export const weeksOf = (items: PracticeItem[]) =>
  [...new Set(items.map((p) => p.item.week_number))].sort((a, b) => b - a)

/** What is left of a set: exercises never tried, or those below the pass mark once all were. */
export function remaining(items: PracticeItem[]): { kind: 'new' | 'retry'; items: PracticeItem[] } {
  const untried = items.filter((p) => p.score === undefined)
  return untried.length
    ? { kind: 'new', items: untried }
    : { kind: 'retry', items: items.filter(isFailed) }
}

/** Exercises below the pass mark or about a weak topic. */
export const needsReview = (items: PracticeItem[]) => items.filter((p) => p.isWeak || isFailed(p))

/** Any exercises in any order, whatever the scores. A size of 0 takes them all. */
export function pickRandom(items: PracticeItem[], size: number): string[] {
  const ids = shuffled([...new Set(items.map((p) => p.item.exercise_id))])
  return size > 0 ? ids.slice(0, size) : ids
}

/** The choices for a random round, kept in the address of the practice page. */
export function randomChoice(params: URLSearchParams, all: PracticeItem[]) {
  const weeks = params.getAll('week').map(Number)
  const chosen = weeksOf(all).filter((w) => weeks.includes(w))
  const items = chosen.length ? all.filter((p) => chosen.includes(p.item.week_number)) : all
  const count = new Set(items.map((p) => p.item.exercise_id)).size
  const sizes = RANDOM_SIZES.filter((n) => n < count)
  const asked = params.has('size') ? Number(params.get('size')) : RANDOM_SIZES[0]!
  return { weeks: chosen, items, count, sizes, size: sizes.includes(asked) ? asked : 0 }
}

export const showOptions = {
  new: 'Chưa làm',
  retry: `Dưới ${PASS_PCT}%`,
  weak: 'Chủ đề yếu',
} as const

export interface PracticeFilter {
  group?: string
  type?: string
  level?: number
  show?: string
  concept?: string
}

export function filterItems(items: PracticeItem[], filter: PracticeFilter): PracticeItem[] {
  const { group, type, level, show, concept } = filter
  return items.filter(
    (p) =>
      (!group || p.group === group) &&
      (!type || p.item.block.block_type === type) &&
      (!level || p.item.difficulty_level === level) &&
      (!concept || p.item.concept_tags.includes(concept)) &&
      (show !== 'new' || p.score === undefined) &&
      (show !== 'retry' || (p.score !== undefined && p.score < PASS_PCT)) &&
      (show !== 'weak' || p.isWeak),
  )
}

/** Weak spots first, then exercises never tried, then those practised longest ago. */
export function pickSprint(items: PracticeItem[], size = SPRINT_SIZE): string[] {
  const rank = (p: PracticeItem) => {
    if (p.score !== undefined && p.score < PASS_PCT) return 0
    if (p.score === undefined) return p.isWeak ? 0 : 1
    return p.isWeak ? 2 : 3
  }
  const time = (p: PracticeItem) => (p.lastTried ? Date.parse(p.lastTried) : 0)
  const byId = new Map(items.map((p) => [p.item.exercise_id, p]))
  // Shuffled first so that the stable sort breaks ties at random.
  return shuffled([...byId.keys()])
    .map((id) => byId.get(id)!)
    .sort((a, b) => rank(a) - rank(b) || time(a) - time(b))
    .slice(0, size)
    .map((p) => p.item.exercise_id)
}

/**
 * Address of a practice run; reloading or going back keeps the same exercises. `from` holds the
 * parameters of the practice page to return to.
 */
export function sessionPath(classroomId: string, exerciseIds: string[], from = '') {
  const params = new URLSearchParams(exerciseIds.map((id) => ['ex', id]))
  if (from) params.set('from', from)
  return `/classrooms/${classroomId}/practice/session?${params}`
}

function promptOf(block: InteractiveBlock): string {
  switch (block.block_type) {
    case 'mcq':
    case 'speaking_practice':
    case 'code_exercise':
      return block.prompt
    case 'fill_blank':
      return block.prompt_template
    case 'matching':
    case 'ordering':
      return block.instruction
    case 'flashcard_deck':
      return block.cards[0]?.front ?? ''
  }
}

/** One line of Markdown that identifies an exercise in a list. */
export function exerciseTitle(block: InteractiveBlock): string | undefined {
  if (block.title) return block.title
  return promptOf(block)
    .split('\n')
    .find((line) => line.trim())
    ?.replace(/^[#>\s]+/, '')
    .replace(/\{\{[^{}]+\}\}/g, '…')
}

export function toBankAttempt(
  { item, group }: PracticeItem,
  result: AttemptResult,
  seconds: number,
): ExerciseAttempt {
  return {
    ...result.extra,
    attempt_id: `att_${crypto.randomUUID()}`,
    exercise_id: item.exercise_id,
    source_type: 'exercise_bank',
    source_id: group,
    block_type: item.block.block_type,
    concept_tags: item.concept_tags,
    is_correct: result.isCorrect,
    score_pct: result.scorePct,
    time_spent_seconds: seconds,
    attempted_at: new Date().toISOString(),
    ...(result.selfRating && { self_rating: result.selfRating }),
  }
}
