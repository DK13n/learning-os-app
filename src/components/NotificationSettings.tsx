import { Check, Copy, Plus, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { errorMessage } from '../lib/messages'
import { addRecipient, normalizeConfig, recipients, removeRecipient } from '../lib/notifications'
import { useAuthState } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import { normalizeEmail, type NotificationConfig, type ProjectManifest } from '../schemas'
import { addClassroom, syncClassroom } from '../services/drive/classroomSync'
import { DriveError } from '../services/drive/errors'
import { hasFullAccess } from '../services/drive/googleAuth'
import { linkManifest, linkProgress } from '../services/drive/linkFiles'
import { openNotificationSettings, updateNotificationConfig } from '../services/drive/manifestSync'
import { syncLearnerProgress, syncsProgress } from '../services/drive/progressSync'
import { GoogleConnectButton } from './GoogleConnect'
import { fieldClass } from './settings/field'
import { Badge, Button, ErrorNote, iconButtonClass, Section } from './ui'

/** What the learner can do about progress sync and study alerts, given how they are connected. */
export function LearnerNotifications({ view }: { view: ClassroomView }) {
  const { classroom, learnerEmail } = view
  const auth = useAuthState()
  if (classroom.mode === 'demo') return null
  if (syncsProgress(classroom)) {
    return learnerEmail ? <AlertSwitch view={view} email={learnerEmail} /> : null
  }
  if (!hasFullAccess()) return <LinkProgress view={view} />
  if (auth === 'connected' && learnerEmail) return <ViewerHelp view={view} email={learnerEmail} />
  return (
    <Section title="Đồng bộ tiến độ và nhắc bài">
      <p className="text-sm text-muted">
        Tiến độ đang chỉ lưu trên máy này. Đăng nhập Google để đồng bộ lên Drive của lớp và tự động
        nhận email nhắc bài mới theo lịch học.
      </p>
      <GoogleConnectButton
        label="Đăng nhập Google"
        after={async () => void (await addClassroom(classroom.id, 'google'))}
      />
    </Section>
  )
}

/** For sessions that reach only chosen files: signs in if needed, then lets the learner choose. */
function LinkProgress({ view }: { view: ClassroomView }) {
  const { id, progressFileId } = view.classroom
  const auth = useAuthState()
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  const [error, setError] = useState<unknown>()

  const link = async () => {
    setBusy(true)
    setError(undefined)
    try {
      setDenied(!(await linkProgress(id)))
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  if (denied && view.learnerEmail) return <ViewerHelp view={view} email={view.learnerEmail} />
  return (
    <Section title="Đồng bộ tiến độ và nhắc bài">
      <p className="text-sm text-muted">
        Tiến độ đang chỉ lưu trên máy này. Đăng nhập Google rồi chọn file tiến độ của lớp để đồng bộ
        lên Drive và tự động nhận email nhắc bài mới. Bạn chỉ cần chọn một lần.
      </p>
      {auth === 'connected' ? (
        <Button className="w-full" disabled={busy} onClick={() => void link()}>
          {busy ? 'Đang chờ Google' : 'Chọn file tiến độ'}
        </Button>
      ) : (
        <GoogleConnectButton label="Đăng nhập Google" after={link} />
      )}
      {error !== undefined && (
        <>
          <ErrorNote>{errorMessage(error)}</ErrorNote>
          <p className="text-sm text-muted">
            Nếu cửa sổ Google không hiện file nào, hãy{' '}
            <a
              href={`https://drive.google.com/open?id=${progressFileId}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-accent-ink underline"
            >
              mở file tiến độ
            </a>{' '}
            một lần bằng cùng tài khoản, rồi bấm chọn lại.
          </p>
        </>
      )}
    </Section>
  )
}

function AlertSwitch({ view, email }: { view: ClassroomView; email: string }) {
  const { id } = view.classroom
  const [error, setError] = useState<unknown>()
  const notify = view.learners.find((l) => l.email === email)?.notify ?? true
  const config = view.manifest?.notification_config
  const isExcluded = config && normalizeConfig(config).excluded_emails.includes(email)

  const toggle = async () => {
    setError(undefined)
    try {
      await syncLearnerProgress(id, [{ kind: 'learner', learner: { email, notify: !notify } }])
    } catch (e) {
      setError(e)
    }
  }
  return (
    <Section title="Nhắc bài qua Gmail">
      <p className="text-sm break-all text-muted">{email}</p>
      <button
        type="button"
        role="switch"
        aria-checked={notify}
        onClick={() => void toggle()}
        className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm font-medium"
      >
        Nhận Gmail nhắc bài mới
        <span
          aria-hidden
          className={`flex h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${notify ? 'justify-end bg-accent' : 'bg-muted'}`}
        >
          <span className="size-5 rounded-full bg-white" />
        </span>
      </button>
      {isExcluded && (
        <p className="text-sm text-muted">Chủ lớp đang tắt email nhắc bài cho địa chỉ này.</p>
      )}
      {error !== undefined && (
        <ErrorNote>Lựa chọn đã lưu trên máy và sẽ được gửi sau. {errorMessage(error)}</ErrorNote>
      )}
      <p className="text-sm text-muted">
        Gmail của bạn được ghi vào file tiến độ của lớp. Ai mở được thư mục lớp đều có thể thấy.
      </p>
    </Section>
  )
}

function ViewerHelp({ view, email }: { view: ClassroomView; email: string }) {
  const [copied, setCopied] = useState(false)
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const { id, mode } = view.classroom
  const recheck = () =>
    run(async () => {
      // A folder already opened with this account needs a forced sync to look again.
      if (mode === 'google' || !hasFullAccess()) await syncClassroom(id, { force: true })
      else await addClassroom(id, 'google')
      setChecked(true)
    })
  return (
    <Section title="Đồng bộ tiến độ và nhắc bài">
      <p className="text-sm text-muted">
        Tài khoản <span className="break-all text-ink">{email}</span> chỉ có quyền xem, nên tiến độ
        đang lưu trên máy này. Hãy gửi Gmail của bạn cho chủ lớp để được cấp quyền Người chỉnh sửa cho
        file tiến độ.
      </p>
      <Button
        className="w-full"
        onClick={() =>
          void navigator.clipboard.writeText(email).then(
            () => setCopied(true),
            // The address is on screen and can be copied by hand.
            () => setCopied(false),
          )
        }
      >
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        <span aria-live="polite">{copied ? 'Đã copy Gmail' : 'Copy Gmail gửi chủ lớp'}</span>
      </Button>
      <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void recheck()}>
        {busy ? 'Đang kiểm tra' : 'Kiểm tra lại quyền'}
      </Button>
      {checked && !busy && (
        <p role="status" className="text-sm text-muted">
          Tài khoản này vẫn chưa có quyền chỉnh sửa.
        </p>
      )}
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </Section>
  )
}

/** Appears once Drive confirms that this account may edit the manifest. */
export function ClassNotifications({ view }: { view: ClassroomView }) {
  const { id } = view.classroom
  const isOwner = view.learners.some((l) => l.email === view.learnerEmail && l.role === 'owner')
  const auth = useAuthState()
  const [canManage, setCanManage] = useState<boolean>()
  const isConnected = syncsProgress(view.classroom) && auth === 'connected'

  useEffect(() => {
    if (!isConnected) return
    let stale = false
    const load = async () => {
      const allowed = await openNotificationSettings(id)
      if (!stale) setCanManage(allowed)
      // Shows learners who joined since the last sync.
      if (allowed) await syncLearnerProgress(id)
    }
    load().catch(() => undefined)
    return () => {
      stale = true
    }
  }, [id, isConnected])

  if (canManage === undefined || !isConnected || !view.manifest) return null
  if (!canManage) {
    // The owner's session may simply not reach the manifest yet.
    if (!isOwner || hasFullAccess()) return null
    return <LinkManifest id={id} onLinked={() => setCanManage(true)} />
  }
  return <ManageNotifications view={view} manifest={view.manifest} />
}

function LinkManifest({ id, onLinked }: { id: string; onLinked: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const link = async () => {
    setBusy(true)
    setError(undefined)
    try {
      if (await linkManifest(id)) return onLinked()
      setError(new DriveError('forbidden', 'This account may not edit the manifest'))
    } catch (e) {
      setError(e)
    }
    setBusy(false)
  }
  return (
    <Section title="Quản lý thông báo của lớp">
      <p className="text-sm text-muted">
        Bạn là chủ lớp. Hãy chọn file 00_Project_Manifest.json để sửa danh sách người nhận email.
      </p>
      <Button variant="secondary" className="w-full" disabled={busy} onClick={() => void link()}>
        {busy ? 'Đang chờ Google' : 'Chọn file cài đặt lớp'}
      </Button>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </Section>
  )
}

function ManageNotifications({
  view,
  manifest,
}: {
  view: ClassroomView
  manifest: ProjectManifest
}) {
  const { learners } = view
  const config = manifest.notification_config
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [email, setEmail] = useState('')
  const [url, setUrl] = useState(config.app_url || window.location.origin)
  const [invalid, setInvalid] = useState<'email' | 'url'>()

  const owner = learners.find((l) => l.role === 'owner')?.email
  const save = async (change: (config: NotificationConfig) => NotificationConfig) => {
    setBusy(true)
    setError(undefined)
    try {
      await updateNotificationConfig(view.classroom.id, (latest) => {
        const main = normalizeEmail(latest.recipient_email) ?? owner
        return change(normalizeConfig({ ...latest, recipient_email: main }))
      })
      return true
    } catch (e) {
      setError(e)
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async (event: FormEvent) => {
    event.preventDefault()
    const valid = normalizeEmail(email)
    setInvalid(valid ? undefined : 'email')
    if (valid && (await save((c) => addRecipient(c, valid)))) setEmail('')
  }
  const saveUrl = async (event: FormEvent) => {
    event.preventDefault()
    const text = url.trim().replace(/\/+$/, '')
    const isValid = !text || (URL.canParse(text) && /^https?:\/\//i.test(text))
    setInvalid(isValid ? undefined : 'url')
    if (isValid) await save((c) => ({ ...c, app_url: text }))
  }

  const list = recipients(config, learners)
  const isSaved = (config.app_url ?? '') === url.trim().replace(/\/+$/, '')
  return (
    <Section title="Quản lý thông báo của lớp">
      {!config.enabled && (
        <p className="text-sm text-muted">Email nhắc bài của lớp đang tắt trong manifest.</p>
      )}
      {!normalizeEmail(config.recipient_email) && (
        <p className="text-sm text-muted">Người nhận chính là tài khoản đang chạy Gemini.</p>
      )}
      <ul aria-label="Người nhận email nhắc bài" className="divide-y divide-line">
        {list.map((person) => (
          <li key={person.email} className="flex items-center gap-2 py-1 text-sm">
            <div className="min-w-0 flex-1">
              {person.name && <p className="break-words">{person.name}</p>}
              <p className="break-all text-muted">{person.email}</p>
              {person.status === 'off' && <Badge>Tự tắt nhắc bài</Badge>}
              {person.status === 'excluded' && <Badge tone="warn">Đã gỡ</Badge>}
            </div>
            {person.status === 'excluded' ? (
              <button
                type="button"
                disabled={busy}
                aria-label={`Thêm lại ${person.email}`}
                onClick={() => void save((c) => addRecipient(c, person.email))}
                className={iconButtonClass}
              >
                <Plus size={18} aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                aria-label={`Gỡ ${person.email}`}
                onClick={() => void save((c) => removeRecipient(c, person.email, learners))}
                className={iconButtonClass}
              >
                <X size={18} aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      <form noValidate onSubmit={(e) => void add(e)} className="space-y-2">
        <label className="block text-sm font-medium">
          Thêm người nhận
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ten@gmail.com"
            aria-invalid={invalid === 'email'}
            className={`${fieldClass} mt-1`}
          />
        </label>
        {invalid === 'email' && <ErrorNote>Email không đúng định dạng.</ErrorNote>}
        <Button type="submit" variant="secondary" disabled={busy || !email.trim()}>
          Thêm email
        </Button>
      </form>
      <form noValidate onSubmit={(e) => void saveUrl(e)} className="space-y-2">
        <label className="block text-sm font-medium">
          Địa chỉ web app trong email
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={invalid === 'url'}
            className={`${fieldClass} mt-1`}
          />
        </label>
        {invalid === 'url' && (
          <ErrorNote>Địa chỉ phải bắt đầu bằng http:// hoặc https://.</ErrorNote>
        )}
        {/^https?:\/\/(localhost|127\.)/i.test(url.trim()) && (
          <p className="text-sm text-muted">
            Địa chỉ localhost chỉ mở được trên máy này. Hãy nhập địa chỉ đã triển khai.
          </p>
        )}
        <Button type="submit" variant="secondary" disabled={busy || isSaved}>
          {isSaved ? 'Đã lưu địa chỉ' : 'Lưu địa chỉ'}
        </Button>
      </form>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </Section>
  )
}
