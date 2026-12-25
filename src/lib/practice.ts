import type {
  ExerciseAttempt,
  ExerciseBank,
  InteractiveBlock,
  LearnerProgress,
  ProjectManifest,
  RegistryIndex,
} from '../schemas'
import { PASS_PCT, shuffled, type AttemptResult } from './grading/score'

export const SPRINT_SIZE = 5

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
        slug,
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

/** Address of a practice run; reloading or going back keeps the same exercises. */
export const sessionPath = (classroomId: string, exerciseIds: string[]) =>
  `/classrooms/${classroomId}/practice/session?${new URLSearchParams(exerciseIds.map((id) => ['ex', id]))}`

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
