import { driveFileSchema, type DriveFile, type RegistryIndex } from '../../schemas'
import type { DriveAdapter } from './adapter'
import { DriveError } from './errors'

const modules = import.meta.glob<string>('../../../fixtures/*/*.json', {
  eager: true,
  query: '?raw',
  import: 'default',
})

function fileIdOf(file: DriveFile, registry: RegistryIndex, folderId: string): string | null {
  switch (file.file_type) {
    case 'registry_index':
      return `${folderId}_REGISTRY`
    case 'project_manifest':
      return registry.manifest_file_id
    case 'weekly_plan':
      return registry.weeks.find((w) => w.week_number === file.week_number)?.plan_file_id ?? null
    case 'lesson':
      return (
        registry.weeks.flatMap((w) => w.lessons).find((l) => l.lesson_id === file.lesson_id)
          ?.file_id ?? null
      )
    case 'exercise_bank':
      return registry.exercise_banks.find((b) => b.group_slug === file.group_slug)?.file_id ?? null
    case 'content_ledger':
      return registry.logs.content_ledger_file_id
    case 'learner_progress':
      return registry.logs.learner_progress_file_id
    case 'qa_audit_log':
      return registry.logs.qa_audit_log_file_id
    case 'pipeline_config':
      return registry.logs.pipeline_config_file_id
  }
}

const texts = new Map<string, string>()
/** The registry of each demo class, by the ID of its folder. */
export const demoRegistries = new Map<string, string>()

const slugOf = (path: string) => path.split('/').at(-2)
for (const slug of new Set(Object.keys(modules).map(slugOf))) {
  const files = Object.entries(modules)
    .filter(([path]) => slugOf(path) === slug)
    .map(([, text]) => ({ text, file: driveFileSchema.parse(JSON.parse(text)) }))
  const registry = files.map((f) => f.file).find((f) => f.file_type === 'registry_index')
  const manifest = files.map((f) => f.file).find((f) => f.file_type === 'project_manifest')
  if (!registry || !manifest) continue
  const folderId = manifest.drive_root_folder_id
  demoRegistries.set(folderId, fileIdOf(registry, registry, folderId)!)
  for (const { text, file } of files) {
    const id = fileIdOf(file, registry, folderId)
    if (id) texts.set(id, text)
  }
}

export const demoDriveAdapter: DriveAdapter = {
  async read(fileId) {
    const text = texts.get(fileId)
    if (text === undefined) throw new DriveError('not_found', `No demo file ${fileId}`)
    return { text, raw: true }
  },
  async info() {
    return { canEdit: false, ownedByMe: false, modifiedTime: '' }
  },
  async writeProgress() {
    throw new DriveError('forbidden', 'Demo classrooms keep progress on this device')
  },
  async writeManifest() {
    throw new DriveError('forbidden', 'Demo classrooms cannot be changed')
  },
}
