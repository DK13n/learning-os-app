import { checkFile, type FileCheck } from '../../../worker/src/content/check'
import {
  buildManifest,
  canCreate,
  firstContent,
  listClassFiles,
  type ClassInfo,
  type CreatedFile,
} from '../../../worker/src/content/classFiles'
import type { CoursePlan } from '../../../worker/src/content/coursePlan'
import type { Guidelines } from '../../../worker/src/content/guidelines'
import { buildRegistry, openSessions } from '../../../worker/src/content/registry'
import { parseWithRepair } from '../../../worker/src/content/repair'
import { buildWriteMap, isWorkerOnly, nextLesson } from '../../../worker/src/content/writeMap'
import {
  projectManifestSchema,
  type DriveFile as Content,
  type ExerciseBank,
  type FileIssue,
  type FileType,
  type WeeklyPlan,
} from '../../schemas'
import { db, type Classroom, type FileProblem } from '../cache/db'
import { DriveError, InvalidFileError } from '../drive/errors'
import { getAccount } from '../drive/googleAuth'
import { syncLearnerProgress } from '../drive/progressSync'
import { ClassDrive, type DriveFile } from './classDrive'
import { inboxSchema, type Inbox } from './inbox'
import { PLAN_FILENAME, readPlan, titleFields } from './open'
import { creationOf, fileOf, nameOf, newFile, type PlannedClass, type PlannedFile } from './state'

/**
 * What the Worker does for a class of the online store (`provision.ts`, `scan.ts`,
 * `workerFiles.ts`), done here in one go: a browser has no limit on CPU time.
 */

const CONCURRENCY = 4
const EMPTIED = 'File đã bị xóa trắng hoặc trả về đoạn giữ chỗ. Bản đã đăng vẫn được giữ'
const TOO_HEAVY = 'File quá lớn để đọc. Hãy rút gọn nội dung'
const MISSING = 'File đã bị xóa khỏi Drive. Hãy khôi phục từ thùng rác của Drive'

const invalid = (message: string): FileCheck => ({
  status: 'invalid',
  issues: [{ path: '', message }],
})

async function inParallel<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const remaining = items.values()
  const worker = async () => {
    for (const item of remaining) await work(item)
  }
  const results = await Promise.allSettled(Array.from({ length: CONCURRENCY }, worker))
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) throw failed.reason
}

/** One tab at a time, because each keeps its own copy of the state while it works. */
export const alone = <T>(classroomId: string, work: () => Promise<T>): Promise<T> =>
  navigator.locks.request(`learning-os.planned.${classroomId}`, work) as Promise<T>

export async function syncPlanned(id: string, force: boolean): Promise<Classroom> {
  await alone(id, async () => {
    const sync = await PlannedSync.load(id)
    try {
      await sync.run(force)
    } finally {
      // What was done before a failure must not be done again.
      await sync.save()
    }
  })
  return (await db.classrooms.get(id))!
}

export class PlannedSync {
  readonly drive = new ClassDrive()
  private readonly problems: FileProblem[] = []

  private constructor(
    private readonly classroom: Classroom,
    readonly state: PlannedClass,
  ) {}

  static async load(id: string): Promise<PlannedSync> {
    const classroom = await db.classrooms.get(id)
    if (!classroom?.planned) throw new Error(`Not a planned class: ${id}`)
    return new PlannedSync(classroom, classroom.planned)
  }

  save = () => db.classrooms.update(this.classroom.id, { planned: this.state })

  async run(force: boolean): Promise<void> {
    const listed = await this.listFiles()
    await this.checkPlan(force)
    await this.createFiles(listed)
    await this.readFiles(listed, force)
    await this.saveRegistry()
    if (this.state.manifestDirty) await this.writeManifest()
    await this.writeMap(listed.get(this.idOf('write_map')))
    await this.syncProgress(listed, force)

    for (const file of this.state.files) {
      if (!file.in_plan || !file.errors.length) continue
      this.problems.push({ filename: nameOf(file), issues: file.errors })
    }
    if (this.state.planIssues.length) {
      this.problems.push({ filename: PLAN_FILENAME, issues: this.state.planIssues })
    }
    await db.classrooms.update(this.classroom.id, {
      ...titleFields(this.state.plan),
      lastSyncedAt: new Date().toISOString(),
      problems: this.problems,
    })
  }

  private idOf(slotKey: string): string {
    const id = fileOf(this.state, slotKey)?.file_id
    if (!id) throw new Error(`${slotKey} has not been created yet`)
    return id
  }

  /** Undefined for a file that was deleted for good. */
  private async find(fileId: string): Promise<DriveFile | undefined> {
    try {
      return await this.drive.get(fileId)
    } catch (error) {
      if (error instanceof DriveError && error.code === 'not_found') return undefined
      throw error
    }
  }

  private async listFiles(): Promise<Map<string, DriveFile>> {
    const files = await this.drive.listClass(this.state.classId)
    if (!files.length && !(await this.find(this.classroom.id))) {
      throw new DriveError('not_found', 'This account has no such class', 'class_not_found')
    }
    return new Map(files.map((file) => [file.id, file]))
  }

  // ------ The course plan

  private async checkPlan(force: boolean): Promise<void> {
    const { state } = this
    const refuse = (path: string, message: string) => {
      state.planIssues = [{ path, message }]
    }
    const file = await this.find(state.coursePlanFileId)
    if (!file || file.trashed) {
      state.planModified = ''
      return refuse('', 'Không tìm thấy file trên Drive. Lớp vẫn dùng kế hoạch cũ')
    }
    // A refused plan is read again, because an update of the app may accept it.
    const isRead = file.modifiedTime === state.planModified && !state.planIssues.length
    if (!force && isRead) return
    const result = await readPlan(this.drive, file)
    state.planModified = file.modifiedTime
    if ('issues' in result) state.planIssues = result.issues
    else if (result.plan.project_id !== state.plan.project_id) {
      const { project_id } = state.plan
      refuse('project_id', `Không được đổi mã lớp: cần ${project_id}, đang là ${result.plan.project_id}`)
    } else {
      state.planIssues = []
      if (JSON.stringify(result.plan) !== JSON.stringify(state.plan)) this.applyPlan(result.plan)
    }
  }

  /** Files are only ever added. What the plan dropped keeps its file, and its published version. */
  private applyPlan(plan: CoursePlan): void {
    const known = new Map(this.state.files.map((file) => [file.slot_key, file]))
    const current = listClassFiles(plan).map((file): PlannedFile => {
      const old = known.get(file.slot_key)
      known.delete(file.slot_key)
      if (!old) return newFile(file)
      const back = !old.in_plan && { in_plan: true, modified: '', status: file.status }
      return { ...old, path: file.path, title: file.title, parent_key: file.parent_key, ...back }
    })
    const dropped = [...known.values()]
      .filter((file) => file.file_id)
      .map((file) => ({ ...file, in_plan: false }))
    Object.assign(this.state, { plan, files: [...current, ...dropped], manifestDirty: true })
  }

  // ------ Creating files

  private async classInfo(): Promise<ClassInfo> {
    const { email, name = null } = await getAccount()
    return {
      plan: this.state.plan,
      coursePlanFileId: this.state.coursePlanFileId,
      owner: { email, name },
      appUrl: window.location.origin,
      createdAt: this.state.createdAt,
      now: new Date().toISOString(),
    }
  }

  private async createFiles(listed: Map<string, DriveFile>): Promise<void> {
    const { files, classId } = this.state
    if (!creationOf(this.state)) return
    const missing = () => files.filter((file) => !file.file_id)
    // Made by an earlier try that was cut off, or on another device.
    const inDrive = new Map<string, DriveFile>()
    for (const file of listed.values()) {
      const slot = file.appProperties?.losSlot
      if (slot && !file.trashed && !inDrive.has(slot)) inDrive.set(slot, file)
    }
    // Gemini may have written to them since, so they have to be read.
    for (const file of missing()) file.file_id = inDrive.get(file.slot_key)?.id ?? null
    await this.save()
    if (!missing().length) return

    const info = await this.classInfo()
    for (;;) {
      const created = files.filter((file): file is PlannedFile & CreatedFile => !!file.file_id)
      const ids = new Map(created.map((file) => [file.slot_key, file.file_id]))
      const next = missing()
        .filter((file) => canCreate(file, ids, files.length))
        .slice(0, CONCURRENCY)
      if (!next.length) return
      try {
        await inParallel(next, async (file) => {
          const marks = { losKind: 'private', losClass: classId, losSlot: file.slot_key } as const
          const parent = ids.get(file.parent_key!)!
          const isFolder = file.file_type === 'folder'
          const made = isFolder
            ? await this.drive.createFolder(file.title, marks, parent)
            : await this.drive.createDoc(nameOf(file), firstContent(file, info, created), parent, marks)
          file.file_id = made.id
          // A placeholder need not be read; the first version of a log does.
          if (file.status === 'empty') file.modified = made.modifiedTime
          listed.set(made.id, made)
        })
      } finally {
        await this.save()
      }
    }
  }

  // ------ Reading what changed

  private async readFiles(listed: Map<string, DriveFile>, force: boolean): Promise<void> {
    const { id } = this.classroom
    const cached = new Set(
      (await db.cachedFiles.where({ classroomId: id }).toArray()).map((file) => file.fileId),
    )
    const queue: [PlannedFile, DriveFile][] = []
    for (const file of this.state.files) {
      if (file.file_type === 'folder' || !file.file_id) continue
      const isInState =
        file.slot_key === 'log:guidelines' ||
        (isWorkerOnly(file.slot_key) && file.slot_key !== 'manifest')
      const isCached = isInState || cached.has(file.file_id)
      // The learner may have cleared this device.
      if (!isCached) file.published_at = null
      const found = listed.get(file.file_id) ?? (await this.find(file.file_id))
      if (!found || found.trashed) {
        if (file.in_plan) {
          Object.assign(file, { status: 'missing', modified: '', errors: [{ path: '', message: MISSING }] })
        }
        continue
      }
      if (file.status === 'missing') Object.assign(file, { status: 'published', errors: [] })
      const isChanged = file.modified !== found.modifiedTime
      const isLost = !isCached && file.status === 'published'
      if (force || isLost || (isChanged && (file.in_plan || !file.modified))) queue.push([file, found])
    }

    const isFirst = ([file]: [PlannedFile, DriveFile]) => file.slot_key === 'log:feedback'
    for (const [file, found] of queue.filter(isFirst)) await this.readInbox(file, found)
    await inParallel(
      queue.filter(([file]) => !isWorkerOnly(file.slot_key)),
      ([file, found]) => this.readFile(file, found),
    )
    for (const [file, found] of queue) {
      if (file.slot_key === 'manifest') await this.readManifest(file, found)
    }
  }

  /** Undefined for a file so large that Google does not export it. */
  private async readText(file: DriveFile): Promise<string | undefined> {
    try {
      return await this.drive.readText(file)
    } catch (error) {
      if (error instanceof DriveError && error.reason === 'exportSizeLimitExceeded') return undefined
      throw error
    }
  }

  private async readFile(file: PlannedFile, found: DriveFile): Promise<void> {
    const { state } = this
    const text = await this.readText(found)
    let result: FileCheck =
      text === undefined
        ? invalid(TOO_HEAVY)
        : checkFile(text, {
            slot_key: file.slot_key,
            file_type: file.file_type,
            plan: state.plan,
            knownIds: file.ids,
            feedbackIds: this.feedbackIds(),
          })
    if (result.status === 'empty' && file.published_at) result = invalid(EMPTIED)
    if (result.status === 'published') {
      await this.publish(file, found, result.data)
      file.ids = result.ids ?? []
    }
    file.status = result.status
    file.errors = 'issues' in result ? result.issues : []
    file.modified = found.modifiedTime
  }

  /** Decisions stay valid even if the feedback itself was lost. */
  private feedbackIds(): Set<string> {
    const { inbox, guidelines } = this.state
    return new Set([
      ...(inbox?.items ?? []).map((item) => item.feedback_id),
      ...(guidelines?.decisions ?? []).map((decision) => decision.feedback_id),
    ])
  }

  private async publish(file: PlannedFile, found: DriveFile, data: object): Promise<void> {
    file.published_at = found.modifiedTime
    if (file.slot_key === 'log:guidelines') {
      this.state.guidelines = data as Guidelines
      return
    }
    let content = data as Content
    if (content.file_type === 'exercise_bank') {
      const minimum = this.state.plan.knowledge_verification_policy.minimum_qa_score
      const items = content.items.filter((item) => (item.qa_score ?? 0) >= minimum)
      content = { ...content, items }
    }
    await this.cache(found, content)
  }

  private cache = ({ id, modifiedTime }: DriveFile, data: Content) =>
    db.cachedFiles.put({
      classroomId: this.classroom.id,
      fileId: id,
      fileType: data.file_type,
      version: modifiedTime,
      raw: false,
      bytes: new TextEncoder().encode(JSON.stringify(data)).length,
      data,
    })

  private async cached<T extends FileType>(fileId: string, fileType: T) {
    const row = await db.cachedFiles.get([this.classroom.id, fileId])
    return row?.data.file_type === fileType
      ? (row.data as Extract<Content, { file_type: T }>)
      : undefined
  }

  // ------ Files that only the app writes

  private async readInbox(file: PlannedFile, found: DriveFile): Promise<void> {
    const result = await this.parse(file, found, (data) => inboxSchema.parse(data))
    if (result) this.state.inbox = result
  }

  private async readManifest(file: PlannedFile, found: DriveFile): Promise<void> {
    const result = await this.parse(file, found, (data) => projectManifestSchema.parse(data))
    if (result) await this.cache(found, result)
  }

  private async parse<T>(file: PlannedFile, found: DriveFile, check: (data: unknown) => T) {
    file.modified = found.modifiedTime
    const text = await this.drive.readText(found)
    try {
      const data = check(parseWithRepair(text).data)
      file.errors = []
      return data
    } catch {
      const message = 'App không đọc được file này. Hãy khôi phục bản cũ trong Lịch sử phiên bản của Drive'
      file.errors = [{ path: '', message }]
      return undefined
    }
  }

  /** Changes the newest version, so that nothing sent from another device is lost. */
  async changeInbox(change: (inbox: Inbox) => Inbox): Promise<void> {
    const file = fileOf(this.state, 'log:feedback')
    if (!file?.file_id) throw new DriveError('conflict', 'Files are still being created', 'still_creating')
    await this.readInbox(file, await this.drive.get(file.file_id))
    const { inbox } = this.state
    if (!inbox || file.errors.length) {
      throw new InvalidFileError({ filename: nameOf(file), issues: file.errors })
    }
    const next = { ...change(inbox), revision: inbox.revision + 1, updated_at: new Date().toISOString() }
    file.modified = await this.drive.replaceText(file.file_id, next)
    this.state.inbox = next
  }

  /** Keeps the notification settings, which people change in the app. */
  private async writeManifest(): Promise<void> {
    const file = fileOf(this.state, 'manifest')!
    if (file.status === 'missing' || file.errors.length) return
    const found = await this.drive.get(this.idOf('manifest'))
    await this.readManifest(file, found)
    const current = await this.cached(found.id, 'project_manifest')
    if (!current || file.errors.length) return
    const created = this.state.files.filter((f): f is PlannedFile & CreatedFile => !!f.file_id)
    const { notification_config, created_at } = current
    const fresh = buildManifest(await this.classInfo(), created)
    const manifest = { ...current, ...fresh, notification_config, created_at }
    file.modified = await this.drive.replaceText(found.id, manifest)
    await this.cache({ ...found, modifiedTime: file.modified }, manifest)
    this.state.manifestDirty = false
  }

  /** `known` is what listing the class said about the map, which saves a request. */
  async writeMap(known?: DriveFile): Promise<void> {
    const { state } = this
    const file = fileOf(state, 'write_map')
    if (!file?.file_id || file.status === 'missing') return
    const files = state.files
      .filter((f): f is PlannedFile & CreatedFile => !!f.file_id)
      .map((f) => ({
        ...f,
        status: f.in_plan ? f.status : ('retired' as const),
        published: f.published_at !== null,
      }))
    const lesson = nextLesson(files.filter((f) => f.in_plan))
    const week = Number(lesson?.slot_key.match(/^lesson:W(\d+)_/)?.[1])
    const weekId = fileOf(state, `plan:${week}`)?.file_id
    const decided = new Set(state.guidelines?.decisions.map((d) => d.feedback_id))
    const input = {
      plan: state.plan,
      coursePlanFileId: state.coursePlanFileId,
      files,
      week: weekId ? await this.cached(weekId, 'weekly_plan') : undefined,
      guidelines: state.guidelines,
      disabledGuidelines: state.inbox?.disabled_guideline_ids,
      pendingFeedback: state.inbox?.items.filter((i) => !decided.has(i.feedback_id)).length ?? 0,
    }

    const found = known ?? (await this.drive.get(file.file_id))
    let old: { revision?: number; updated_at?: string } = {}
    try {
      old = parseWithRepair(await this.drive.readText(found)).data as typeof old
    } catch (error) {
      // Not JSON any more: replaced below.
      if (error instanceof DriveError) throw error
    }
    const version = { revision: old?.revision ?? 0, updated_at: old?.updated_at ?? '' }
    if (JSON.stringify(buildWriteMap(input, version)) === JSON.stringify(old)) return
    const next = { revision: version.revision + 1, updated_at: new Date().toISOString() }
    file.modified = await this.drive.replaceText(file.file_id, buildWriteMap(input, next))
  }

  // ------ What the app shows

  /** The pages read a class through a registry, so it gets one, on this device only. */
  private async saveRegistry(): Promise<void> {
    const { id } = this.classroom
    const published = this.state.files.filter((file) => file.published_at)
    const isOpen = new Set(published.map((file) => file.slot_key))
    const counts = new Map<string, number>()
    for (const file of published) {
      if (file.file_type === 'weekly_plan') {
        const plan = await this.cached(file.file_id!, 'weekly_plan')
        if (plan) await this.updateSessions(file, plan, isOpen)
      } else if (file.file_type === 'exercise_bank') {
        const bank: ExerciseBank | undefined = await this.cached(file.file_id!, 'exercise_bank')
        counts.set(file.slot_key, bank?.items.length ?? 0)
      }
    }

    const slots = this.state.files
      .filter((file) => file.in_plan || file.published_at)
      .filter((file) => ['weekly_plan', 'lesson', 'exercise_bank'].includes(file.file_type))
      .map((file) => ({ ...file, item_count: counts.get(file.slot_key) ?? null }))
      .sort((a, b) => (a.slot_key < b.slot_key ? -1 : 1))
    const build = (revision: number) =>
      buildRegistry(this.state.plan, slots, revision, (key) => this.idOf(key))
    const old = await this.cached('registry', 'registry_index')
    const { revision } = this.classroom
    if (old && JSON.stringify(build(revision)) === JSON.stringify(old)) return
    await db.classrooms.update(id, { revision: revision + 1, progressFileId: this.idOf('log:progress') })
    await db.cachedFiles.put({
      classroomId: id,
      fileId: 'registry',
      fileType: 'registry_index',
      version: `rev:${revision + 1}`,
      raw: false,
      bytes: 0,
      data: build(revision + 1),
    })
  }

  private async updateSessions(file: PlannedFile, plan: WeeklyPlan, isOpen: Set<string>) {
    const data = openSessions(plan, (key) => (isOpen.has(key) ? this.idOf(key) : null))
    if (JSON.stringify(data) === JSON.stringify(plan)) return
    await db.cachedFiles.update([this.classroom.id, file.file_id!], { data })
  }

  /** Fetches results from other devices, and sends those waiting here. */
  private async syncProgress(listed: Map<string, DriveFile>, force: boolean): Promise<void> {
    const { id } = this.classroom
    const file = fileOf(this.state, 'log:progress')!
    if (file.status === 'missing') return
    await db.classrooms.update(id, { readOnly: false })
    const modified = listed.get(file.file_id!)?.modifiedTime ?? ''
    const waiting = await db.pendingProgressOps.where({ classroomId: id }).count()
    if (!force && !waiting && modified === file.modified) return
    try {
      await syncLearnerProgress(id)
      file.modified = modified
      file.errors = []
    } catch (error) {
      if (!(error instanceof InvalidFileError)) throw error
      file.errors = error.problem.issues satisfies FileIssue[]
    }
  }
}
