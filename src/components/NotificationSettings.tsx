import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errorMessage } from '../lib/messages'
import { normalizeConfig } from '../lib/notifications'
import { useAuthState } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import { setNotify } from '../services/cloud/classes'
import { addClassroom, syncClassroom } from '../services/drive/classroomSync'
import { DriveError } from '../services/drive/errors'
import { hasFullAccess } from '../services/drive/googleAuth'
import { linkManifest, linkProgress } from '../services/drive/linkFiles'
import { openNotificationSettings, updateNotificationConfig } from '../services/drive/manifestSync'
import { syncLearnerProgress, syncsProgress } from '../services/drive/progressSync'
import { GoogleConnectButton } from './GoogleConnect'
import { ManageNotifications } from './ManageNotifications'
import { Button, ErrorNote, Section } from './ui'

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
  const { id, mode } = view.classroom
  const isCloud = mode === 'cloud'
  const [error, setError] = useState<unknown>()
  const notify = view.learners.find((l) => l.email === email)?.notify ?? true
  const config = view.manifest?.notification_config
  const isExcluded = config && normalizeConfig(config).excluded_emails.includes(email)

  const toggle = async () => {
    setError(undefined)
    try {
      if (isCloud) {
        await setNotify(view.classroom, !notify)
        await syncLearnerProgress(id)
      } else {
        await syncLearnerProgress(id, [{ kind: 'learner', learner: { email, notify: !notify } }])
      }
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
        <ErrorNote>
          {!isCloud && 'Lựa chọn đã lưu trên máy và sẽ được gửi sau. '}
          {errorMessage(error)}
        </ErrorNote>
      )}
      <p className="text-sm text-muted">
        {isCloud
          ? 'Chủ lớp và Gemini của chủ lớp thấy Gmail này.'
          : 'Gmail của bạn được ghi vào file tiến độ của lớp. Ai mở được thư mục lớp đều có thể thấy.'}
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
  // Classes of the online store have a page for this.
  const isConnected =
    view.classroom.mode !== 'cloud' && syncsProgress(view.classroom) && auth === 'connected'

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
  return (
    <ManageNotifications
      config={view.manifest.notification_config}
      learners={view.learners}
      onSave={(change) => updateNotificationConfig(id, change)}
    />
  )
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
