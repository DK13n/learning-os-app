import { z } from 'zod'
import type { Block, LabBlock, VisualLabBlock } from '../../../src/schemas/blocks'
import {
  exerciseBankSchema,
  lessonSchema,
  weeklyPlanSchema,
  type ExerciseBank,
  type Lesson,
  type WeeklyPlan,
} from '../../../src/schemas/curriculum'
import {
  contentLedgerSchema,
  pipelineConfigSchema,
  qaAuditLogSchema,
} from '../../../src/schemas/logs'
import type { FileIssue } from '../../../src/schemas'
import { coursePlanSchema, type CoursePlan } from './coursePlan'
import { guidelinesSchema, type Guidelines } from './guidelines'
import { parseWithRepair } from './repair'

const MAX_BYTES = 1_500_000
const MAX_ISSUES = 20

export type CheckResult<T> =
  /** Not written yet: blank, or still the placeholder the app put there. */
  | { status: 'empty' }
  | { status: 'invalid'; issues: FileIssue[] }
  | { status: 'draft' | 'published'; data: T; repaired: boolean }

export interface LessonSlot {
  slotKey: string
  projectId: string
  lessonId: string
  minimumQaScore: number
}

const invalid = (issues: FileIssue[]) =>
  ({ status: 'invalid', issues: issues.slice(0, MAX_ISSUES) }) as const

const zodIssues = (error: z.ZodError): FileIssue[] =>
  error.issues.map((issue) => ({ path: z.core.toDotPath(issue.path), message: issue.message }))

type Read<T> =
  | { status: 'empty' }
  | { status: 'invalid'; issues: FileIssue[] }
  | { status: 'ok'; data: T; repaired: boolean }

/** Size, syntax and schema. */
function read<T>(text: string, schema: z.ZodType<T>, slotKey?: string): Read<T> {
  if (new TextEncoder().encode(text).length > MAX_BYTES) {
    return invalid([{ path: '', message: 'File lớn hơn 1,5 MB' }])
  }
  if (!text.replace(/\uFEFF/g, '').trim()) return { status: 'empty' }

  let parsed: ReturnType<typeof parseWithRepair>
  try {
    parsed = parseWithRepair(text)
  } catch (error) {
    return invalid([{ path: '', message: `Sai cú pháp JSON: ${(error as Error).message}` }])
  }
  const head = parsed.data as { file_type?: unknown; slot_key?: unknown } | null
  if (head?.file_type === 'slot_placeholder') {
    if (head.slot_key === slotKey) return { status: 'empty' }
    return invalid([{ path: 'slot_key', message: `Đoạn giữ chỗ của slot khác, cần ${slotKey}` }])
  }
  const result = schema.safeParse(parsed.data)
  return result.success
    ? { status: 'ok', data: result.data, repaired: parsed.repaired }
    : invalid(zodIssues(result.error))
}

const duplicates = (ids: string[]) => [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))]

type Range = LabBlock<'epsilon_delta'>['params']['epsilon']

/** Parameters a model cannot be drawn with. Expressions are not run: they would not fit in the CPU limit. */
function labIssues(block: VisualLabBlock, path: string): FileIssue[] {
  const issues: FileIssue[] = []
  const issue = (field: string, message: string) =>
    issues.push({ path: `${path}.params.${field}`, message })
  const ascending = (field: string, from: number, to: number) => {
    if (from >= to) issue(field, 'Số đầu phải nhỏ hơn số sau')
  }
  const range = (field: string, { min, max, step, default: start }: Range) => {
    if (!(min > 0 && min < max && step > 0)) issue(field, 'Cần 0 < min < max và step > 0')
    else if (start < min || start > max) issue(field, 'default phải nằm trong [min, max]')
  }
  ascending('y_domain', ...block.params.y_domain)
  switch (block.lab) {
    case 'epsilon_delta': {
      const { a, epsilon, delta, x_domain: x } = block.params
      ascending('x_domain', ...x)
      range('epsilon', epsilon)
      range('delta', delta)
      if (a - delta.max < x[0] || a + delta.max > x[1]) {
        issue('delta', 'Khoảng từ a - max đến a + max phải nằm trong x_domain')
      }
      break
    }
    case 'sequence_limit':
      if (block.params.view !== 'limsup') range('epsilon', block.params.epsilon)
      else if (block.params.liminf > block.params.limsup) {
        issue('liminf', 'Không được lớn hơn limsup')
      }
      break
    case 'function_sequence':
      ascending('domain', block.params.domain.from, block.params.domain.to)
      range('epsilon', block.params.epsilon)
  }
  return issues
}

/** Mistakes the schema cannot see: repeated IDs and answers that point nowhere. */
function blockIssues(block: Block, path: string): FileIssue[] {
  const issues: FileIssue[] = []
  const unique = (field: string, items: { id: string }[]) => {
    for (const id of duplicates(items.map((item) => item.id))) {
      issues.push({ path: `${path}.${field}`, message: `ID bị trùng: ${id}` })
    }
  }
  const known = (field: string, ids: string[], items: { id: string }[]) => {
    for (const id of ids) {
      if (!items.some((item) => item.id === id)) {
        issues.push({ path: `${path}.${field}`, message: `Trỏ tới ID không có: ${id}` })
      }
    }
  }
  switch (block.block_type) {
    case 'mcq':
      unique('options', block.options)
      known('correct_ids', block.correct_ids, block.options)
      if (!block.correct_ids.length) {
        issues.push({ path: `${path}.correct_ids`, message: 'Cần ít nhất một đáp án đúng' })
      }
      if (block.media_block?.block_type === 'visual_lab') {
        issues.push(...labIssues(block.media_block, `${path}.media_block`))
        if (!block.media_block.hide_conclusion) {
          const message = 'Phải là true, vì kết luận của mô hình làm lộ đáp án'
          issues.push({ path: `${path}.media_block.hide_conclusion`, message })
        }
      }
      break
    case 'fill_blank': {
      unique('blanks', block.blanks)
      const used = [...block.prompt_template.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1]!)
      known('prompt_template', used, block.blanks)
      for (const { id } of block.blanks) {
        if (!used.includes(id)) {
          issues.push({ path: `${path}.prompt_template`, message: `Thiếu chỗ trống {{${id}}}` })
        }
      }
      break
    }
    case 'visual_lab':
      issues.push(...labIssues(block, path))
      break
    case 'matching':
      unique('pairs', block.pairs)
      break
    case 'ordering':
      unique('items', block.items)
      known('correct_order', block.correct_order, block.items)
      if (block.correct_order.length !== block.items.length) {
        issues.push({ path: `${path}.correct_order`, message: 'Phải có đủ mọi mục, mỗi mục một lần' })
      }
      break
    case 'flashcard_deck':
      unique('cards', block.cards)
      break
    case 'code_exercise':
      unique('test_cases', block.test_cases)
      break
  }
  return issues
}

function lessonIssues(lesson: Lesson, slot: LessonSlot): FileIssue[] {
  const issues: FileIssue[] = []
  const [, week, session] = slot.lessonId.match(/^W(\d+)_S(\d+)$/) ?? []
  const expected = {
    project_id: slot.projectId,
    lesson_id: slot.lessonId,
    week_number: Number(week),
    session_number: Number(session),
  }
  for (const [field, value] of Object.entries(expected)) {
    const found = lesson[field as keyof typeof expected]
    if (found !== value) issues.push({ path: field, message: `Cần ${value}, đang là ${found}` })
  }

  const blocks = [
    ...lesson.sections.flatMap((section, s) =>
      section.blocks.map((block, b) => ({ block, path: `sections[${s}].blocks[${b}]` })),
    ),
    ...lesson.inline_exercises.map((block, b) => ({ block, path: `inline_exercises[${b}]` })),
  ]
  for (const id of duplicates(blocks.map(({ block }) => block.block_id))) {
    issues.push({ path: 'sections', message: `block_id bị trùng: ${id}` })
  }
  for (const { block, path } of blocks) issues.push(...blockIssues(block, path))

  const score = lesson.qa_metadata.qa_score
  if (lesson.status === 'published' && score < slot.minimumQaScore) {
    issues.push({
      path: 'qa_metadata.qa_score',
      message: `Cần từ ${slot.minimumQaScore}, đang là ${score}`,
    })
  }
  return issues
}

export function checkLesson(text: string, slot: LessonSlot): CheckResult<Lesson> {
  const result = read(text, lessonSchema, slot.slotKey)
  if (result.status !== 'ok') return result
  const issues = lessonIssues(result.data, slot)
  if (issues.length) return invalid(issues)
  const status = result.data.status === 'published' ? 'published' : 'draft'
  return { status, data: result.data, repaired: result.repaired }
}

export function checkCoursePlan(text: string): CheckResult<CoursePlan> {
  const result = read(text, coursePlanSchema)
  if (result.status !== 'ok') return result
  return { status: 'published', data: result.data, repaired: result.repaired }
}

// ------ The files of a class

export interface FileContext {
  slot_key: string
  file_type: string
  plan: CoursePlan
  /** IDs in the published version, none of which may disappear. */
  knownIds: string[]
  /** Approved feedback of this class. */
  feedbackIds: ReadonlySet<string>
}

/** `ids` are those a later version has to keep. */
export type FileCheck = CheckResult<object> & { ids?: string[] }

const lost = (known: string[], ids: string[], path: string): FileIssue[] => {
  const kept = new Set(ids)
  return known
    .filter((id) => !kept.has(id))
    .map((id) => ({ path, message: `Thiếu mục đã đăng: ${id}. Phải giữ nguyên mọi mục cũ` }))
}

const repeated = (ids: string[], path: string): FileIssue[] =>
  duplicates(ids).map((id) => ({ path, message: `ID bị trùng: ${id}` }))

function weeklyPlanIssues(week: WeeklyPlan, { slot_key, plan }: FileContext): FileIssue[] {
  const issues: FileIssue[] = []
  const number = Number(slot_key.split(':')[1])
  if (week.week_number !== number) {
    issues.push({ path: 'week_number', message: `Cần ${number}, đang là ${week.week_number}` })
  }
  const planned = new Set(plan.weeks.flatMap((w) => w.sessions.map((s) => s.lesson_id)))
  week.sessions.forEach(({ lesson_id }, i) => {
    if (planned.has(lesson_id)) return
    const message = `Không có trong kế hoạch khóa: ${lesson_id}`
    issues.push({ path: `sessions[${i}].lesson_id`, message })
  })
  issues.push(...repeated(week.sessions.map((s) => s.lesson_id), 'sessions'))
  return issues
}

function bankIssues(bank: ExerciseBank, { slot_key, knownIds }: FileContext): FileIssue[] {
  const issues: FileIssue[] = []
  const slug = slot_key.slice('bank:'.length)
  if (bank.group_slug !== slug) {
    issues.push({ path: 'group_slug', message: `Cần ${slug}, đang là ${bank.group_slug}` })
  }
  const ids = bank.items.map((item) => item.exercise_id)
  issues.push(...lost(knownIds, ids, 'items'), ...repeated(ids, 'items'))
  bank.items.forEach(({ block }, i) => issues.push(...blockIssues(block, `items[${i}].block`)))
  return issues
}

const MAX_ACTIVE_GUIDELINES = 20

function guidelineIssues(
  { guidelines, decisions }: Guidelines,
  { knownIds, feedbackIds }: FileContext,
): FileIssue[] {
  const ids = guidelines.map((guideline) => guideline.guideline_id)
  const issues = [...lost(knownIds, ids, 'guidelines'), ...repeated(ids, 'guidelines')]
  const active = guidelines.filter((guideline) => guideline.status === 'active').length
  if (active > MAX_ACTIVE_GUIDELINES) {
    const message = `Tối đa ${MAX_ACTIVE_GUIDELINES} mục active, đang có ${active}`
    issues.push({ path: 'guidelines', message })
  }
  const checkFeedback = (id: string, path: string) => {
    if (!feedbackIds.has(id)) issues.push({ path, message: `Không có feedback đã duyệt: ${id}` })
  }
  guidelines.forEach(({ source_feedback_ids }, i) => {
    for (const id of source_feedback_ids) checkFeedback(id, `guidelines[${i}].source_feedback_ids`)
  })
  decisions.forEach((decision, i) => {
    const path = `decisions[${i}]`
    checkFeedback(decision.feedback_id, `${path}.feedback_id`)
    if (decision.decision === 'adopted' && !ids.includes(decision.guideline_id ?? '')) {
      issues.push({ path: `${path}.guideline_id`, message: 'Phải là một định hướng có trong file' })
    }
    if (decision.decision === 'fix_lesson' && !(decision.lesson_id && decision.fix_status)) {
      issues.push({ path, message: 'Cần lesson_id và fix_status' })
    }
  })
  issues.push(...repeated(decisions.map((decision) => decision.feedback_id), 'decisions'))
  return issues
}

const LOG_SCHEMAS: Record<string, z.ZodType<object>> = {
  content_ledger: contentLedgerSchema,
  qa_audit_log: qaAuditLogSchema,
  pipeline_config: pipelineConfigSchema,
}

/** Decides whether what is in a file of a class may be published. */
export function checkFile(text: string, context: FileContext): FileCheck {
  const { slot_key, file_type, plan } = context
  const check = <T extends { project_id: string }>(
    schema: z.ZodType<T>,
    find: (data: T, context: FileContext) => FileIssue[] = () => [],
    idsOf?: (data: T) => string[],
  ): FileCheck => {
    const result = read(text, schema, slot_key)
    if (result.status !== 'ok') return result
    const { data, repaired } = result
    const issues = find(data, context)
    if (data.project_id !== plan.project_id) {
      const message = `Cần ${plan.project_id}, đang là ${data.project_id}`
      issues.unshift({ path: 'project_id', message })
    }
    return issues.length
      ? invalid(issues)
      : { status: 'published', data, repaired, ids: idsOf?.(data) }
  }

  switch (file_type) {
    case 'lesson':
      return checkLesson(text, {
        slotKey: slot_key,
        projectId: plan.project_id,
        lessonId: slot_key.slice('lesson:'.length),
        minimumQaScore: plan.knowledge_verification_policy.minimum_qa_score,
      })
    case 'weekly_plan':
      return check(weeklyPlanSchema, weeklyPlanIssues)
    case 'exercise_bank':
      return check(exerciseBankSchema, bankIssues, (bank) => bank.items.map((i) => i.exercise_id))
    case 'teaching_guidelines':
      return check(guidelinesSchema, guidelineIssues, (file) =>
        file.guidelines.map((guideline) => guideline.guideline_id),
      )
    default:
      return check(LOG_SCHEMAS[file_type] as z.ZodType<{ project_id: string }>)
  }
}
