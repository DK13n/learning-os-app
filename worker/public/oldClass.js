/**
 * Moves a class that Gemini made before the online store. The browser goes through the files one
 * by one, because one request to the Worker does not have the CPU time for all of them.
 */

/** Keeps the address of each Picker window short. */
const PICKER_LIMIT = 50
const MAX_ENTRIES = 100

const parse = (text) => JSON.parse(text.replace(/[\uFEFF\u200B\u2060]/g, ''))
const emailOf = (text) => {
  const email = typeof text === 'string' ? text.trim().toLowerCase() : ''
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined
}

/** The old files with something to copy, and the place of each in the new class. */
export function listOldFiles(registry) {
  const files = []
  const add = (slot_key, name, file_id) => {
    if (typeof file_id === 'string' && file_id) files.push({ slot_key, name, file_id })
  }
  for (const week of registry.weeks) {
    add(`plan:${week.week_number}`, `Kế hoạch tuần ${week.week_number}`, week.plan_file_id)
    for (const lesson of week.lessons) {
      add(`lesson:${lesson.lesson_id}`, `Bài ${lesson.lesson_id}`, lesson.file_id)
    }
  }
  for (const bank of registry.exercise_banks) {
    add(`bank:${bank.group_slug}`, `Bộ bài tập ${bank.title}`, bank.file_id)
  }
  add('log:ledger', 'Danh mục nội dung', registry.logs.content_ledger_file_id)
  add('log:qa', 'Nhật ký kiểm định', registry.logs.qa_audit_log_file_id)
  return files
}

// ------ Results

/** Left by connection tests. They were never anyone's results. */
const isTest = ({ attempt_id, exercise_id, source_id, lesson_id, log_id }) =>
  [exercise_id, source_id, lesson_id].includes('connection-test') ||
  [attempt_id, log_id].some((id) => id?.startsWith('test-'))

const recordsOf = (progress) =>
  [
    ...progress.exercise_attempts.map((attempt) => ({ kind: 'attempt', attempt })),
    ...progress.lesson_logs.map((log) => ({ kind: 'lesson', log })),
  ].filter(({ attempt, log }) => !isTest(attempt ?? log))

const ownerOf = ({ attempt, log }) => emailOf((attempt ?? log).learner_email)

/** How many records are from before learners were told apart. */
export const countUnowned = (progress) => recordsOf(progress).filter((r) => !ownerOf(r)).length

/**
 * What to send to the Worker, and what each person had. Records without an address go to
 * `fallback`, or nowhere without one.
 */
export function splitProgress(progress, fallback) {
  const entries = []
  const found = new Map()
  const person = (email) => {
    if (!found.has(email)) found.set(email, { attempts: new Set(), lessons: new Set() })
    return found.get(email)
  }
  for (const learner of progress.registered_learners ?? []) {
    const email = emailOf(learner.email)
    if (!email) continue
    person(email)
    entries.push({ email, kind: 'learner', learner: { notify: learner.notify !== false } })
  }
  for (const record of recordsOf(progress)) {
    const email = ownerOf(record) ?? fallback
    if (!email) continue
    entries.push({ email, ...record })
    if (record.attempt) person(email).attempts.add(record.attempt.attempt_id)
    else if (record.log.status === 'completed') person(email).lessons.add(record.log.lesson_id)
  }
  const people = [...found].map(([email, { attempts, lessons }]) => ({
    email,
    before: { attempts: attempts.size, lessons: lessons.size },
  }))
  return { entries, people }
}

/** Compares with what the store has. Members may have done more since. */
async function compare(people, path, api) {
  const [members, waiting] = await Promise.all([
    api('GET', `${path}/members`),
    api('GET', `${path}/import/progress`),
  ])
  return people.map(({ email, before }) => {
    const member = members.find((item) => item.email === email)
    const row = member ?? waiting.find((item) => item.email === email)
    const after = { attempts: row?.exercises_attempted ?? 0, lessons: row?.lessons_completed ?? 0 }
    const isMatch = member
      ? after.attempts >= before.attempts && after.lessons >= before.lessons
      : after.attempts === before.attempts && after.lessons === before.lessons
    return { email, before, after, joined: Boolean(member), isMatch }
  })
}

// ------ Notifications

/** Goes on writing to those the old class wrote to, if the owner agrees. */
async function moveNotifications(old, path, api, ask) {
  const { notification_config: now } = await api('GET', `${path}/settings`)
  const added = (list, current) =>
    [...new Set((list ?? []).map(emailOf).filter(Boolean))].filter((email) => !current.includes(email))
  const excluded = added(old.excluded_emails, now.excluded_emails)
  const recipients = added(old.recipient_emails ?? [old.recipient_email], now.recipient_emails).filter(
    (email) => !now.excluded_emails.includes(email),
  )
  if (!recipients.length && !excluded.length) return
  const question = [
    'Lớp cũ có danh sách thông báo riêng. Thêm vào lớp mới?',
    recipients.length && `Nhận thông báo: ${recipients.join(', ')}`,
    excluded.length && `Không nhận: ${excluded.join(', ')}`,
  ]
  if (!ask(question.filter(Boolean).join('\n'))) return
  await api('PATCH', path, {
    notification_config: {
      enabled: now.enabled,
      app_url: now.app_url,
      recipient_emails: [...now.recipient_emails, ...recipients].filter((e) => !excluded.includes(e)),
      excluded_emails: [...now.excluded_emails, ...excluded],
    },
  })
}

// ------ All of it

/** Returns what happened to each file and person, or nothing when no file was chosen. */
export async function moveClass({ item, api, pickNamed, pickThese, say, ask }) {
  const path = `/api/classes/${item.class_id}`
  const read = async (file_id, type, name) => {
    const text = await api('POST', `${path}/import/read`, { file_id })
    let data
    try {
      data = parse(text)
    } catch {
      throw new Error(`${name} của lớp cũ sai cú pháp JSON. Nhờ Gemini sửa rồi thử lại.`)
    }
    if (data?.file_type !== type) throw new Error(`File được chọn không phải ${name}.`)
    if (data.project_id !== item.project_id) {
      throw new Error(`${name} thuộc lớp có mã "${data.project_id}", còn lớp này có mã "${item.project_id}".`)
    }
    return data
  }

  const registryName = '00_Registry_Index.json'
  const registryId = await pickNamed('00_Registry_Index', `Chọn file ${registryName} của lớp cũ`)
  if (!registryId) return undefined
  const registry = await read(registryId, 'registry_index', registryName)
  const files = listOldFiles(registry)
  const progressId = registry.logs.learner_progress_file_id
  const ids = [...new Set([...files.map((file) => file.file_id), progressId, registry.manifest_file_id])]
  for (let i = 0; i < ids.length; i += PICKER_LIMIT) {
    if (!(await pickThese(ids.slice(i, i + PICKER_LIMIT))).length) break
  }

  const notes = []
  // Results come first: they are what cannot be written again.
  let people = []
  let hasResults = false
  say('Đang nhập tiến độ...')
  try {
    const progress = await read(progressId, 'learner_progress', 'learner_progress.json')
    const { email } = await api('GET', '/api/me')
    const unowned = countUnowned(progress)
    const isOwners = unowned > 0 && ask(`${unowned} kết quả cũ không ghi là của ai. Tính cho tài khoản của bạn (${email})?`)
    if (unowned && !isOwners) notes.push(`Đã bỏ qua ${unowned} kết quả không ghi là của ai.`)
    const split = splitProgress(progress, isOwners ? email : undefined)
    let rejected = 0
    for (let i = 0; i < split.entries.length; i += MAX_ENTRIES) {
      const entries = split.entries.slice(i, i + MAX_ENTRIES)
      rejected += (await api('POST', `${path}/import/progress`, { entries })).rejected.length
    }
    if (rejected) notes.push(`${rejected} mục trong file tiến độ cũ sai định dạng nên không nhập được.`)
    people = await compare(split.people, path, api)
    const total = progress.summary?.total_exercises_attempted ?? 0
    const kept = split.people.reduce((sum, { before }) => sum + before.attempts, 0)
    if (total > kept + unowned) {
      notes.push(`Lớp cũ từng đếm ${total} lượt làm, nhưng file chỉ còn giữ ${kept} lượt gần nhất. App chuyển đủ các lượt còn giữ.`)
    }
    hasResults = true
  } catch (error) {
    notes.push(`Chưa nhập được tiến độ: ${error.code === 'not_found' ? 'chưa chọn file learner_progress.json.' : error.message}`)
  }

  const results = []
  for (const [i, file] of files.entries()) {
    say(`Đang chép ${i + 1}/${files.length}: ${file.name}`)
    const { slot_key, file_id, name } = file
    try {
      const { result } = await api('POST', `${path}/import/file`, { slot_key, file_id })
      results.push({ name, result })
    } catch (error) {
      if (error.code === 'not_found') results.push({ name, result: 'not_found' })
      else results.push({ name, result: 'failed', message: error.message })
    }
  }

  try {
    const manifest = await read(registry.manifest_file_id, 'project_manifest', '00_Project_Manifest.json')
    await moveNotifications(manifest.notification_config ?? {}, path, api, ask)
  } catch (error) {
    notes.push(`Chưa chuyển được danh sách nhận thông báo: ${error.code === 'not_found' ? 'chưa chọn file 00_Project_Manifest.json.' : error.message}`)
  }

  return {
    files: results,
    people,
    notes,
    isComplete:
      hasResults &&
      people.every((person) => person.isMatch) &&
      results.every(({ result }) => ['copied', 'kept'].includes(result)),
  }
}
