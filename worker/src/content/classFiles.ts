import { SCHEMA_VERSION } from '../../../src/schemas/common'
import type {
  ContentLedger,
  LearnerProgress,
  PipelineConfig,
  ProjectManifest,
  QaAuditLog,
} from '../../../src/schemas'
import { pad, type CoursePlan } from './coursePlan'
import { buildWriteMap, type SlotStatus } from './writeMap'

/** Everything a class has in Drive, worked out from its course plan. */

export interface ClassFile {
  slot_key: string
  /** `folder` for folders. */
  file_type: string
  path: string
  title: string
  /** `slot_key` of the folder it goes in; null for the class folder itself. */
  parent_key: string | null
  status: SlotStatus
}

export interface CreatedFile extends ClassFile {
  file_id: string
}

const ROOT = 'folder:'
const FOLDERS = {
  weekly_plans: '01_Weekly_Plans',
  lessons: '02_Lessons',
  visual_exercises: '03_Visual_Exercises',
  logs: '04_Logs',
}

/** `[slot_key, file_type and file name, title]` */
const LOGS: [string, string, string][] = [
  ['log:progress', 'learner_progress', 'Tiến độ học viên'],
  ['log:ledger', 'content_ledger', 'Danh mục nội dung'],
  ['log:qa', 'qa_audit_log', 'Nhật ký kiểm định'],
  ['log:pipeline', 'pipeline_config', 'Cấu hình tác vụ'],
  ['log:feedback', 'feedback_inbox', 'Hộp feedback'],
  ['log:guidelines', 'teaching_guidelines', 'Định hướng soạn bài'],
]

/** Folders come before what they hold. */
export function listClassFiles(plan: CoursePlan): ClassFile[] {
  const files: ClassFile[] = []
  const folder = (path: string, title: string, parent: string | null) => {
    const slot_key = ROOT + path
    files.push({ slot_key, file_type: 'folder', path, title, parent_key: parent, status: 'published' })
    return slot_key
  }
  const file = (
    slot_key: string,
    file_type: string,
    parent: string,
    name: string,
    title: string,
    status: SlotStatus = 'empty',
  ) => {
    const directory = parent.slice(ROOT.length)
    const path = directory ? `${directory}/${name}` : name
    files.push({ slot_key, file_type, path, title, parent_key: parent, status })
  }

  const root = folder('', `${plan.title} - Learning OS`, null)
  for (const name of Object.values(FOLDERS)) folder(name, name, root)

  file('manifest', 'project_manifest', root, '00_Project_Manifest.json', 'Thông tin lớp', 'published')
  for (const [key, type, title] of LOGS) {
    file(key, type, ROOT + FOLDERS.logs, `${type}.json`, title, 'published')
  }
  for (const week of plan.weeks) {
    const name = `W${pad(week.week_number)}`
    const plans = ROOT + FOLDERS.weekly_plans
    file(`plan:${week.week_number}`, 'weekly_plan', plans, `${name}_plan.json`, week.title)
    const lessons = folder(`${FOLDERS.lessons}/${name}`, name, ROOT + FOLDERS.lessons)
    for (const { lesson_id, title } of week.sessions) {
      file(`lesson:${lesson_id}`, 'lesson', lessons, `${lesson_id}_lesson.json`, title)
    }
  }
  for (const { slug, title } of plan.lesson_blueprint.exercise_groups) {
    const banks = ROOT + FOLDERS.visual_exercises
    file(`bank:${slug}`, 'exercise_bank', banks, `${slug}_bank.json`, title)
  }
  file('write_map', 'write_map', root, '00_Write_Map.json', 'Danh sách file cho Gemini', 'published')
  return files
}

export interface ClassInfo {
  plan: CoursePlan
  coursePlanFileId: string
  owner: { email: string; name: string | null }
  appUrl: string
  createdAt: string
  now: string
}

/** Whether everything the file mentions exists, so that its first content is complete. */
export function canCreate(
  file: Pick<ClassFile, 'slot_key' | 'parent_key'>,
  created: ReadonlyMap<string, string>,
  total: number,
): boolean {
  if (file.parent_key !== null && !created.has(file.parent_key)) return false
  if (file.slot_key === 'manifest') {
    return Object.values(FOLDERS).every((name) => created.has(ROOT + name))
  }
  return file.slot_key !== 'write_map' || created.size === total - 1
}

/** What a new file says before Gemini or the Worker has anything to put in it. */
export function firstContent(file: ClassFile, info: ClassInfo, files: CreatedFile[]): string {
  return JSON.stringify(contentOf(file, info, files), null, 2)
}

function contentOf(file: ClassFile, info: ClassInfo, files: CreatedFile[]): object {
  const { plan, now } = info
  const { project_id } = plan
  switch (file.file_type) {
    case 'project_manifest':
      return buildManifest(info, files)
    case 'write_map':
      return buildWriteMap(
        {
          plan,
          coursePlanFileId: info.coursePlanFileId,
          files: files.map((file) => ({ ...file, errors: [], published: false })),
        },
        { revision: 1, updated_at: now },
      )
    case 'learner_progress':
      return firstProgress(info)
    case 'content_ledger':
      return {
        schema_version: SCHEMA_VERSION,
        file_type: 'content_ledger',
        project_id,
        updated_at: now,
        covered_weeks: [],
        lessons_index: [],
        exercises_index: [],
      } satisfies ContentLedger
    case 'qa_audit_log':
      return {
        schema_version: SCHEMA_VERSION,
        file_type: 'qa_audit_log',
        project_id,
        updated_at: now,
        entries: [],
      } satisfies QaAuditLog
    case 'pipeline_config':
      return {
        schema_version: SCHEMA_VERSION,
        file_type: 'pipeline_config',
        project_id,
        updated_at: now,
        status: 'pending_orchestration',
        core_skills: [],
        custom_skills: [],
        scheduled_tasks: [],
      } satisfies PipelineConfig
    case 'feedback_inbox':
      return {
        schema_version: SCHEMA_VERSION,
        file_type: 'feedback_inbox',
        project_id,
        revision: 1,
        updated_at: now,
        disabled_guideline_ids: [],
        items: [],
      }
    case 'teaching_guidelines':
      return {
        schema_version: SCHEMA_VERSION,
        file_type: 'teaching_guidelines',
        project_id,
        revision: 1,
        updated_at: now,
        guidelines: [],
        decisions: [],
      }
    default:
      return placeholder(project_id, file.slot_key)
  }
}

export const placeholder = (project_id: string, slot_key: string) => ({
  schema_version: SCHEMA_VERSION,
  file_type: 'slot_placeholder',
  project_id,
  slot_key,
  note: 'Chưa soạn. Thay toàn bộ nội dung file này.',
})

function finder(files: CreatedFile[]) {
  const ids = new Map(files.map((file) => [file.slot_key, file.file_id]))
  return (key: string) => {
    const id = ids.get(key)
    if (!id) throw new Error(`${key} has not been created yet`)
    return id
  }
}

export const defaultNotifications = (ownerEmail: string, appUrl: string) => ({
  enabled: true,
  channel: 'gmail',
  recipient_email: ownerEmail,
  recipient_emails: [ownerEmail],
  // Learners read from the online store: the Drive folder is never shared with them.
  auto_sync_drive_permissions: false,
  auto_collect_learner_emails: true,
  excluded_emails: [] as string[],
  style: 'short_study_alert',
  app_url: appUrl,
})

export function buildManifest(info: ClassInfo, files: CreatedFile[]): ProjectManifest {
  const { plan, owner, appUrl, createdAt, now } = info
  const idOf = finder(files)
  return {
    schema_version: SCHEMA_VERSION,
    file_type: 'project_manifest',
    project_id: plan.project_id,
    title: plan.title,
    subtitle: plan.subtitle,
    subject_domain: plan.subject_domain,
    icon: plan.icon,
    theme_color: plan.theme_color,
    drive_root_folder_id: idOf(ROOT),
    folder_ids: {
      weekly_plans: idOf(ROOT + FOLDERS.weekly_plans),
      lessons: idOf(ROOT + FOLDERS.lessons),
      visual_exercises: idOf(ROOT + FOLDERS.visual_exercises),
      logs: idOf(ROOT + FOLDERS.logs),
    },
    language: plan.language,
    learner_profile: plan.learner_profile,
    curriculum_roadmap: plan.curriculum_roadmap,
    lesson_blueprint: plan.lesson_blueprint,
    knowledge_verification_policy: plan.knowledge_verification_policy,
    notification_config: defaultNotifications(owner.email, appUrl),
    created_at: createdAt,
    updated_at: now,
  }
}

function firstProgress({ plan, owner, now }: ClassInfo): LearnerProgress {
  return {
    schema_version: SCHEMA_VERSION,
    file_type: 'learner_progress',
    project_id: plan.project_id,
    revision: 1,
    updated_at: now,
    registered_learners: [
      {
        email: owner.email,
        ...(owner.name && { name: owner.name }),
        notify: true,
        role: 'owner',
        joined_at: now,
      },
    ],
    summary: {
      total_sessions_completed: 0,
      total_exercises_attempted: 0,
      average_accuracy_pct: 0,
      current_streak_days: 0,
      recommended_difficulty: plan.weeks[0]!.sessions[0]!.difficulty,
      mastery_by_concept: {},
      weak_concepts: [],
    },
    lesson_logs: [],
    exercise_attempts: [],
  }
}
