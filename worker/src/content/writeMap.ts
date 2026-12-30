import { z } from 'zod'
import type { FileIssue, WeeklyPlan } from '../../../src/schemas'
import { fileHeader, SCHEMA_VERSION } from '../../../src/schemas/common'
import type { CoursePlan } from './coursePlan'
import type { Guidelines } from './guidelines'

/** `00_Write_Map.json`, the first file Gemini reads. See docs/ONLINE_STORE_SPEC.md section 3. */

export const slotStatusSchema = z.enum([
  'empty',
  'draft',
  'invalid',
  'published',
  'missing',
  'retired',
])

export const writeMapSchema = z.object({
  ...fileHeader('write_map'),
  revision: z.number().int().min(1),
  updated_at: z.string(),
  course_plan_file_id: z.string(),
  manifest_file_id: z.string(),
  progress_file_id: z.string(),
  feedback_file_id: z.string(),
  next: z.object({
    fix: z.array(z.string()),
    weekly_plan: z.string().nullable(),
    lesson: z.string().nullable(),
  }),
  pending_feedback: z.number().int().min(0),
  next_lesson_brief: z
    .object({
      slot_key: z.string(),
      weekly_plan_ready: z.boolean(),
      session: z.object({
        title: z.string(),
        objectives: z.array(z.string()),
        topic_tags: z.array(z.string()),
        estimated_minutes: z.number(),
      }),
      difficulty_level: z.number(),
      remedial_focus: z.array(z.string()),
      minimum_qa_score: z.number(),
      guidelines: z.array(z.object({ guideline_id: z.string(), rule: z.string() })),
    })
    .optional(),
  slots: z.array(
    z.object({
      slot_key: z.string(),
      file_type: z.string(),
      file_id: z.string().min(1),
      path: z.string(),
      title: z.string(),
      status: slotStatusSchema,
      has_published_version: z.boolean().optional(),
      errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
    }),
  ),
})

export type WriteMap = z.infer<typeof writeMapSchema>
export type SlotStatus = z.infer<typeof slotStatusSchema>

export interface MapFile {
  slot_key: string
  file_type: string
  file_id: string
  path: string
  title: string
  status: SlotStatus
  errors: FileIssue[]
  /** Whether learners can see a version of it. */
  published: boolean
}

/** Files only the Worker writes, which Gemini must not see as slots. */
export const isWorkerOnly = (slot_key: string) =>
  ['write_map', 'manifest', 'log:progress', 'log:feedback'].includes(slot_key)

export interface MapInput {
  plan: CoursePlan
  coursePlanFileId: string
  /** In the order of the course plan. */
  files: MapFile[]
  /** The published plan of the week of the next lesson, if there is one. */
  week?: WeeklyPlan
  guidelines?: Guidelines
  disabledGuidelines?: string[]
  pendingFeedback?: number
}

/** The first lesson still to be written or finished. */
export const nextLesson = (files: Pick<MapFile, 'slot_key' | 'file_type' | 'status'>[]) =>
  files.find((f) => f.file_type === 'lesson' && (f.status === 'empty' || f.status === 'draft'))

export function buildWriteMap(
  input: MapInput,
  version: { revision: number; updated_at: string },
): WriteMap {
  const { plan, files } = input
  const ids = new Map(files.map((file) => [file.slot_key, file.file_id]))
  const idOf = (key: string) => {
    const id = ids.get(key)
    if (!id) throw new Error(`${key} has not been created yet`)
    return id
  }
  const slots = files.filter((f) => f.file_type !== 'folder' && !isWorkerOnly(f.slot_key))
  const lesson = nextLesson(slots)
  const week = slots.find((f) => f.file_type === 'weekly_plan' && f.status === 'empty')
  return {
    schema_version: SCHEMA_VERSION,
    file_type: 'write_map',
    project_id: plan.project_id,
    ...version,
    course_plan_file_id: input.coursePlanFileId,
    manifest_file_id: idOf('manifest'),
    progress_file_id: idOf('log:progress'),
    feedback_file_id: idOf('log:feedback'),
    next: {
      fix: slots.filter((f) => f.status === 'invalid').map((f) => f.slot_key),
      weekly_plan: week?.slot_key ?? null,
      lesson: lesson?.slot_key ?? null,
    },
    pending_feedback: input.pendingFeedback ?? 0,
    ...(lesson && { next_lesson_brief: briefFor(lesson.slot_key, input) }),
    slots: slots.map(({ slot_key, file_type, file_id, path, title, status, errors, published }) => ({
      slot_key,
      file_type,
      file_id,
      path,
      title,
      status,
      ...((status === 'invalid' || status === 'draft') && { has_published_version: published }),
      ...(status === 'invalid' && { errors }),
    })),
  }
}

/** Enough to write the lesson without opening the weekly plan, the manifest or the guidelines. */
function briefFor(
  slot_key: string,
  { plan, week, guidelines, disabledGuidelines = [] }: MapInput,
): NonNullable<WriteMap['next_lesson_brief']> {
  const lessonId = slot_key.slice('lesson:'.length)
  const inPlan = plan.weeks
    .flatMap((w) => w.sessions.map((session) => ({ session, goal: w.goal })))
    .find(({ session }) => session.lesson_id === lessonId)!
  const inWeek = week?.sessions.find((session) => session.lesson_id === lessonId)
  const { title, topic_tags, estimated_minutes } = inWeek ?? inPlan.session
  return {
    slot_key,
    weekly_plan_ready: inWeek !== undefined,
    session: {
      title,
      objectives: inWeek?.objectives ?? (inPlan.goal ? [inPlan.goal] : []),
      topic_tags,
      estimated_minutes,
    },
    difficulty_level: inWeek ? week!.difficulty_level : inPlan.session.difficulty,
    remedial_focus: inWeek ? week!.remedial_focus : [],
    minimum_qa_score: plan.knowledge_verification_policy.minimum_qa_score,
    guidelines: (guidelines?.guidelines ?? [])
      .filter(
        (g) =>
          g.status === 'active' &&
          ['all', 'lesson'].includes(g.applies_to) &&
          !disabledGuidelines.includes(g.guideline_id),
      )
      .map(({ guideline_id, rule }) => ({ guideline_id, rule })),
  }
}
