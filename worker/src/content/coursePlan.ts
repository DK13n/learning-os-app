import { z } from 'zod'
import { difficultySchema, fileHeader, weekNumberSchema } from '../../../src/schemas/common'
import { projectManifestSchema } from '../../../src/schemas/curriculum'

/** `course_plan.json`, see docs/ONLINE_STORE_SPEC.md section 2. */

const LOG_AND_ROOT_FILES = 8
const MAX_FILES = 300
export const pad = (n: number) => String(n).padStart(2, '0')

const manifest = projectManifestSchema.shape

export const coursePlanSchema = z
  .object({
    ...fileHeader('course_plan'),
    project_id: manifest.project_id,
    plan_revision: z.number().int().min(1),
    updated_at: z.string(),
    title: manifest.title,
    subtitle: manifest.subtitle,
    subject_domain: manifest.subject_domain,
    icon: manifest.icon,
    theme_color: manifest.theme_color,
    language: manifest.language,
    learner_profile: manifest.learner_profile,
    curriculum_roadmap: manifest.curriculum_roadmap,
    lesson_blueprint: manifest.lesson_blueprint,
    knowledge_verification_policy: manifest.knowledge_verification_policy,
    weeks: z
      .array(
        z
          .object({
            week_number: weekNumberSchema,
            title: z.string().min(2),
            goal: z.string().optional(),
            sessions: z
              .array(
                z
                  .object({
                    lesson_id: z.string(),
                    session_number: z.number().int().min(1),
                    title: z.string(),
                    topic_tags: z.array(z.string()),
                    difficulty: difficultySchema,
                    estimated_minutes: z.number().int().min(5),
                  })
                  .passthrough(),
              )
              .min(1)
              .max(7),
          })
          .passthrough(),
      )
      .min(1)
      .max(52),
  })
  .passthrough()
  .superRefine((plan, ctx) => {
    const issue = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: 'custom', path, message })

    if (plan.curriculum_roadmap.total_weeks !== plan.weeks.length) {
      issue(
        ['curriculum_roadmap', 'total_weeks'],
        `Phải bằng số tuần trong weeks (${plan.weeks.length})`,
      )
    }
    plan.weeks.forEach((week, w) => {
      if (week.week_number !== w + 1) issue(['weeks', w, 'week_number'], `Phải là ${w + 1}`)
      week.sessions.forEach((session, s) => {
        const path = ['weeks', w, 'sessions', s]
        if (session.session_number !== s + 1) issue([...path, 'session_number'], `Phải là ${s + 1}`)
        const id = `W${pad(w + 1)}_S${pad(s + 1)}`
        if (session.lesson_id !== id) issue([...path, 'lesson_id'], `Phải là ${id}`)
      })
    })

    const groups = plan.lesson_blueprint.exercise_groups
    const seen = new Set<string>()
    groups.forEach(({ slug }, g) => {
      const path = ['lesson_blueprint', 'exercise_groups', g, 'slug']
      if (!/^[a-z0-9_]{1,60}$/.test(slug)) issue(path, 'Chỉ gồm a-z, 0-9 và _, tối đa 60 ký tự')
      if (seen.has(slug)) issue(path, 'Bị trùng')
      seen.add(slug)
    })
    if (groups.length > 20) issue(['lesson_blueprint', 'exercise_groups'], 'Tối đa 20 nhóm')

    const lessons = plan.weeks.reduce((n, week) => n + week.sessions.length, 0)
    const files = LOG_AND_ROOT_FILES + plan.weeks.length + lessons + groups.length
    if (files > MAX_FILES) issue(['weeks'], `Khóa học cần ${files} file, tối đa ${MAX_FILES}`)
  })

export type CoursePlan = z.infer<typeof coursePlanSchema>
