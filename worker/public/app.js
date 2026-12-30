import { moveClass } from './oldClass.js'

const $ = (id) => document.getElementById(id)

const ERRORS = {
  state_mismatch: 'Phiên kết nối đã hết hạn. Hãy bấm kết nối lại.',
  consent_denied: 'Bạn chưa đồng ý trên màn hình của Google.',
  wrong_secret: 'Client secret trên máy chủ không khớp với Client ID. Hãy nhập lại client secret.',
  connect_failed: 'Google từ chối kết nối. Hãy bấm kết nối lại.',
  not_allowed: 'Tài khoản này không có trong danh sách OWNER_EMAILS.',
  drive_not_granted: 'Chưa có quyền Drive. Hãy kết nối lại và đánh dấu ô Google Drive.',
}
const STATUS = {
  empty: 'Chưa soạn',
  draft: 'Hợp lệ, bản nháp',
  published: 'Đã đăng',
  invalid: 'Có lỗi',
  missing: 'Không tìm thấy file trên Drive',
  retired: 'Không còn trong kế hoạch',
}

function say(text, kind = '') {
  $('message').textContent = text
  $('message').className = kind
}

async function api(method, path, body) {
  const response = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body && JSON.stringify(body),
  })
  if (response.status === 204) return null
  const isJson = response.headers.get('Content-Type')?.includes('json')
  const data = await (isJson ? response.json() : response.text())
  if (!response.ok) throw Object.assign(new Error(data.error.message), { code: data.error.code })
  return data
}

const time = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN') : 'chưa có')

function line(parent, text, className = '') {
  const element = document.createElement('p')
  element.textContent = text
  element.className = className
  parent.append(element)
  return element
}

function loadPicker() {
  return new Promise((resolve, reject) => {
    if (window.google?.picker) return resolve()
    const script = document.createElement('script')
    script.src = 'https://apis.google.com/js/api.js'
    script.onload = () => window.gapi.load('picker', { callback: resolve, onerror: reject })
    script.onerror = () => reject(new Error('Không tải được Google Picker.'))
    document.head.append(script)
  })
}

/** Opens Google Picker with the view that `viewOf` makes. Returns the chosen IDs. */
async function openPicker(viewOf, title = '', multiple = false) {
  const [{ apiKey, appId }, { accessToken }] = await Promise.all([
    api('GET', '/api/config'),
    api('GET', '/api/drive/picker-token'),
    loadPicker(),
  ])
  const { picker } = window.google
  return new Promise((resolve) => {
    const builder = new picker.PickerBuilder()
    if (title) builder.setTitle(title)
    if (multiple) builder.enableFeature(picker.Feature.MULTISELECT_ENABLED)
    builder
      .addView(viewOf(new picker.DocsView().setMode(picker.DocsViewMode.LIST)))
      .setAppId(appId)
      .setDeveloperKey(apiKey)
      .setOAuthToken(accessToken)
      .setCallback((result) => {
        if (result.action === picker.Action.PICKED) resolve(result.docs.map((doc) => doc.id))
        if (result.action === picker.Action.CANCEL) resolve([])
      })
      .build()
      .setVisible(true)
  })
}

const pickNamed = async (name, title) =>
  (await openPicker((view) => view.setQuery(name), title))[0]

/** Shows just these files. */
const pickThese = (ids) =>
  openPicker((view) => view.setFileIds(ids.join(',')), 'Chọn tất cả các file bên dưới', true)

// ------ Classes

let classes = []
/** The files of each class, by class ID. */
const slots = new Map()
/** The plan waiting for confirmation: `{ fileId, modifiedTime }`. */
let chosen

function driveLink(parent, text, id) {
  const link = document.createElement('a')
  link.href = `https://drive.google.com/open?id=${encodeURIComponent(id)}`
  link.target = '_blank'
  link.rel = 'noreferrer'
  link.textContent = text
  line(parent, '').append(link)
}

const promptFor = (id) => `Dùng skill learning-weekly-planner-v2.
Mở file 00_Write_Map.json trên Google Drive có ID: ${id}
Làm theo QUY TẮC GHI FILE LEARNING OS và soạn kế hoạch tuần tiếp theo.
Ghi đè đúng file có sẵn. Không tạo file mới. Nếu không ghi đè được, dừng và báo.`

const issueText = ({ path, message }) => (path ? `${path}: ${message}` : message)

function button(parent, text, action, className = 'plain') {
  const element = document.createElement('button')
  element.textContent = text
  element.className = className
  element.addEventListener('click', async () => {
    element.disabled = true
    try {
      await action()
    } catch (error) {
      say(error.message, 'error')
    }
    element.disabled = false
  })
  parent.append(element, ' ')
  return element
}

function showSlots(card, files) {
  const list = document.createElement('details')
  list.className = 'slots'
  list.open = true
  const summary = document.createElement('summary')
  const count = (status) => files.filter((file) => file.status === status && file.in_plan).length
  const parts = [`${count('published')} đã đăng`, `${count('empty')} chưa soạn`]
  if (count('invalid')) parts.push(`${count('invalid')} có lỗi`)
  summary.textContent = `Trạng thái từng file: ${parts.join(', ')}`
  list.append(summary)
  for (const file of files) {
    driveLink(list, `${file.title} (${file.path.split('/').at(-1)})`, file.file_id)
    const isBad = ['invalid', 'missing'].includes(file.status)
    const notes = [file.in_plan ? STATUS[file.status] : STATUS.retired]
    if (file.published_at && (isBad || !file.in_plan || file.status === 'draft')) {
      notes.push(`học viên vẫn thấy bản đăng lúc ${time(file.published_at)}`)
    } else if (file.published_at) notes.push(time(file.published_at))
    if (file.auto_repaired) notes.push('đã tự sửa cú pháp')
    line(list, notes.join(', '), isBad ? 'error' : file.status === 'published' ? 'ok' : '')
    for (const issue of file.errors) line(list, issueText(issue), 'error')
  }
  card.append(list)
}

// ------ Moving an old class

/** Kept while the list is drawn again, so that a report stays. */
const panels = new Map()

const RESULTS = {
  copied: 'đã chép, máy chủ đang kiểm tra',
  kept: 'lớp mới đã có nội dung, giữ nguyên',
  waiting: 'file ở lớp mới vừa thay đổi, đang chờ máy chủ đọc. Bấm lại sau vài phút',
  not_in_plan: 'không có chỗ trong kế hoạch của lớp mới',
  not_found: 'chưa được chọn',
  failed: 'không chép được',
}

function movePanel(item) {
  if (panels.has(item.class_id)) return panels.get(item.class_id)
  const panel = document.createElement('details')
  panel.className = 'slots'
  panels.set(item.class_id, panel)
  const summary = document.createElement('summary')
  summary.textContent = 'Chuyển bài và tiến độ từ lớp cũ'
  panel.append(summary)
  line(panel, 'Dùng khi lớp này được lập từ kế hoạch của một lớp cũ có cùng mã lớp. App chỉ đọc file cũ, không sửa và không xóa.')
  line(panel, 'Bấm nút, chọn file 00_Registry_Index.json của lớp cũ, rồi chọn tất cả các file ở cửa sổ hiện ra sau đó. Làm lại nhiều lần không tạo kết quả trùng.')
  const report = document.createElement('div')
  button(panel, 'Chọn file của lớp cũ', async () => {
    say('Đang mở Google Picker...')
    const result = await moveClass({ item, api, pickNamed, pickThese, say, ask: (text) => confirm(text) })
    if (!result) return say('')
    showReport(report, result)
    say(result.isComplete ? 'Đã chuyển xong. Xem kết quả ở phần chuyển lớp cũ.' : 'Đã chạy xong, còn mục cần xem lại ở phần chuyển lớp cũ.', result.isComplete ? 'ok' : 'error')
  }, '')
  panel.append(report)
  button(panel, 'Xóa kết quả của người chưa vào lớp', async () => {
    if (!confirm('Xóa khỏi máy chủ kết quả đã nhập của những người chưa vào lớp? File ở lớp cũ vẫn được giữ.')) return
    await api('DELETE', `/api/classes/${item.class_id}/import/progress`)
    report.replaceChildren()
    say('Đã xóa.')
  })
  return panel
}

function showReport(report, { files, people, notes }) {
  report.replaceChildren()
  const copied = files.filter(({ result }) => result === 'copied').length
  line(report, `Nội dung: đã chép ${copied}/${files.length} file.`)
  if (copied) line(report, `Máy chủ kiểm tra mỗi phút một file, nên cần khoảng ${copied + 3} phút. Bạn có thể đóng trang.`)
  for (const { name, result, message } of files) {
    if (result === 'copied') continue
    line(report, `${name}: ${message ?? RESULTS[result]}`, ['kept', 'waiting'].includes(result) ? '' : 'error')
  }
  for (const note of notes) line(report, note)
  if (!people.length) return
  const table = document.createElement('table')
  const addRow = (cells, tag = 'td') => {
    const row = table.insertRow()
    for (const text of cells) {
      const cell = document.createElement(tag)
      cell.textContent = text
      row.append(cell)
    }
    return row
  }
  addRow(['Học viên', 'Lớp cũ', 'Lớp mới', 'Kết quả'], 'th')
  const counts = ({ attempts, lessons }) => `${attempts} lượt làm, ${lessons} buổi`
  for (const { email, before, after, joined, isMatch } of people) {
    const state = !isMatch ? 'Chưa khớp' : joined ? 'Khớp, đã nhận' : 'Khớp, chờ vào lớp'
    addRow([email, counts(before), counts(after), state]).className = isMatch ? '' : 'error'
  }
  report.append(table)
  line(report, 'Người đang chờ sẽ nhận lại kết quả khi vào lớp bằng link mời và đúng Gmail ở trên.')
}

async function loadSlots(id) {
  const files = await api('GET', `/api/classes/${id}/slots`)
  // The Worker alone writes these, so there is nothing to follow.
  const own = ['manifest', 'write_map', 'log:progress', 'log:feedback']
  slots.set(id, files.filter((file) => file.status === 'missing' || !own.includes(file.slot_key)))
}

async function reload() {
  const me = await api('GET', '/api/me')
  classes = me.classes
  // Learners never connected Drive.
  const isOwner = me.has_drive || classes.length > 0
  $('owned').hidden = $('disconnect').hidden = !isOwner
  if (!isOwner) $('signed-out').hidden = false
  const active = classes.filter((item) => item.status !== 'provisioning')
  await Promise.all(active.map((item) => loadSlots(item.class_id)))
  showClasses()
}

const isBusy = () => classes.some((item) => item.status !== 'paused' && (item.is_syncing || item.is_waiting))
let timer

/** Follows the schedule while it has something to do, unless the person is using a part below. */
function follow() {
  clearTimeout(timer)
  if (!isBusy()) return
  timer = setTimeout(() => {
    if (document.hidden) return
    const isReading = document.querySelector('#signed-in details[open]:not(.slots)')
    if (isReading) return follow()
    reload().catch((error) => say(error.message, 'error'))
  }, 15_000)
}

function showClasses() {
  follow()
  $('classes').replaceChildren()
  if (!classes.length) line($('classes'), 'Chưa có lớp nào.')
  for (const item of classes) {
    const card = document.createElement('article')
    const title = document.createElement('h2')
    title.textContent = item.title
    card.append(title)
    if (item.status === 'provisioning') {
      line(card, `Đang tạo file: ${item.created}/${item.files}`)
      const bar = document.createElement('progress')
      bar.max = item.files
      bar.value = item.created
      bar.setAttribute('aria-label', 'Tiến trình tạo file')
      card.append(bar)
      if (item.last_error) line(card, `Lần gần nhất gặp lỗi: ${item.last_error}`, 'error')
    } else {
      line(card, `Đã tạo đủ ${item.files} file.`, 'ok')
      driveLink(card, 'Mở thư mục lớp trên Drive', item.folder_id)
      line(card, 'Lệnh cho Gemini:')
      const prompt = document.createElement('pre')
      prompt.textContent = promptFor(item.write_map_id)
      card.append(prompt)
      line(card, `Quét gần nhất: ${time(item.last_scan_at)}. Máy chủ tự quét khoảng 15 phút một lần.`)
      if (item.status === 'paused') line(card, 'Lớp đang tạm dừng: máy chủ không đọc và không ghi file. Cho chạy tiếp ở phần Quản lý lớp trong app.')
      else line(
        card,
        item.is_syncing
          ? 'Danh sách cho Gemini đang được cập nhật, thường mất 2-4 phút. Trang tự báo khi xong; hãy chờ rồi mới gửi lệnh.'
          : `Danh sách cho Gemini đã cập nhật (bản ${item.map_revision}).`,
        item.is_syncing ? '' : 'ok',
      )
      if (item.is_waiting) line(card, 'Có file vừa được sửa. Máy chủ sẽ đọc sau vài phút.')
      if (item.last_error) line(card, `Lần gần nhất gặp lỗi: ${item.last_error}`, 'error')
      if (item.plan_issues.length) {
        line(card, 'Kế hoạch khóa vừa sửa có lỗi, lớp vẫn dùng kế hoạch cũ:', 'error')
        for (const issue of item.plan_issues) line(card, issueText(issue), 'error')
      }
      card.append(movePanel(item))
      if (slots.has(item.class_id)) showSlots(card, slots.get(item.class_id))
      button(card, 'Cập nhật ngay', async () => {
        await api('POST', `/api/classes/${item.class_id}/scan`)
        say('Máy chủ sẽ đọc file mới trong khoảng một phút. Trang tự cập nhật.')
        await reload()
      }, '')
    }
    const remove = document.createElement('button')
    remove.className = 'plain'
    remove.textContent = 'Xóa lớp online'
    remove.addEventListener('click', async () => {
      if (!confirm(`Xóa lớp "${item.title}" khỏi máy chủ? File trên Drive vẫn được giữ.`)) return
      try {
        await api('DELETE', `/api/classes/${item.class_id}`)
        classes = classes.filter(({ class_id }) => class_id !== item.class_id)
        showClasses()
      } catch (error) {
        say(error.message, 'error')
      }
    })
    card.append(remove)
    $('classes').append(card)
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Asks for one batch after another. The schedule takes over if this page is closed. */
async function createFiles(id) {
  let failures = 0
  while (classes.some((item) => item.class_id === id && item.status === 'provisioning')) {
    try {
      const next = await api('POST', `/api/classes/${id}/provision`)
      failures = 0
      classes = classes.map((item) => (item.class_id === id ? next : item))
      if (next.status !== 'provisioning') await loadSlots(id)
      showClasses()
    } catch (error) {
      if (error.code === 'not_found') return
      if (error.code === 'reconnect_required') $('signed-out').hidden = false
      // The schedule is working on it, or Drive needs a moment after a failure.
      if (error.code === 'reconnect_required' || (error.code !== 'busy' && ++failures === 3)) throw error
      await wait(10_000)
    }
  }
}

async function choosePlanForClass() {
  $('preview').hidden = true
  const fileId = await pickNamed('course_plan')
  if (!fileId) return
  const plan = await api('POST', '/api/classes/preview', { fileId })
  const text = $('preview-text')
  text.replaceChildren()
  chosen = { fileId, modifiedTime: plan.modified_time }
  $('confirm').hidden = !plan.ok || Boolean(plan.existing_class_id)
  $('preview').hidden = false
  if (!plan.ok) {
    line(text, 'Kế hoạch có lỗi. Nhờ Gemini sửa các chỗ sau rồi chọn lại file:', 'error')
    for (const issue of plan.issues) line(text, issueText(issue), 'error')
    return
  }
  line(text, `${plan.title}: ${plan.weeks} tuần, ${plan.lessons} buổi, ${plan.exercise_banks} bộ bài tập.`)
  line(text, plan.existing_class_id
    ? 'Bạn đã có lớp dùng kế hoạch này ở danh sách trên.'
    : `App sẽ tạo thư mục riêng với ${plan.files} file trong Drive của bạn.`)
}

async function confirmClass() {
  const created = await api('POST', '/api/classes', chosen)
  $('preview').hidden = true
  if (!classes.some((item) => item.class_id === created.class_id)) classes.push(created)
  showClasses()
  await createFiles(created.class_id)
}

/** Runs one action at a time and shows what went wrong. */
function onClick(id, busyText, action) {
  $(id).addEventListener('click', async () => {
    const button = $(id)
    button.disabled = true
    say(busyText)
    try {
      await action()
      if ($('message').textContent === busyText) say('')
    } catch (error) {
      say(error.message, 'error')
      if (error.code === 'reconnect_required') $('signed-out').hidden = false
    }
    button.disabled = false
  })
}

onClick('choose', 'Đang mở Google Picker...', choosePlanForClass)
onClick('confirm', 'Đang tạo lớp. Bạn có thể đóng trang, máy chủ sẽ làm tiếp.', confirmClass)
onClick('logout', '', async () => {
  await api('POST', '/api/auth/logout')
  location.reload()
})
onClick('disconnect', 'Đang ngắt...', async () => {
  if (!confirm('Ngắt kết nối? File trên Drive vẫn được giữ.')) return
  const { revoked } = await api('DELETE', '/api/drive/connect')
  $('signed-out').hidden = false
  if (!revoked) say('Đã xóa trên máy chủ, nhưng chưa báo được cho Google. Hãy gỡ quyền tại myaccount.google.com/permissions.', 'error')
})

const error = new URLSearchParams(location.search).get('error')
if (error) {
  say(ERRORS[error] ?? 'Không kết nối được.', 'error')
  history.replaceState(null, '', location.pathname)
}
try {
  const me = await api('GET', '/api/me')
  $('email').textContent = me.email
  $('signed-in').hidden = false
  await reload()
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reload().catch((error) => say(error.message, 'error'))
  })
  await Promise.all(classes.map(({ class_id }) => createFiles(class_id)))
} catch (failure) {
  if (failure.code !== 'unauthenticated') say(failure.message, 'error')
  $('signed-out').hidden = false
}
