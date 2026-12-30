import { useEffect, useState } from 'react'
import { errorMessage } from '../lib/messages'
import { normalizeConfig } from '../lib/notifications'
import { useAuthState } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import { setNotify } from '../services/cloud/classes'
import { openNotificationSettings, updateNotificationConfig } from '../services/drive/manifestSync'
import { syncLearnerProgress, syncsProgress } from '../services/drive/progressSync'
import { ManageNotifications } from './ManageNotifications'
import { ErrorNote, Section } from './ui'

/** Whether this learner wants study alerts. */
export function LearnerNotifications({ view }: { view: ClassroomView }) {
  const { classroom, learnerEmail } = view
  if (!syncsProgress(classroom) || !learnerEmail) return null
  return <AlertSwitch view={view} email={learnerEmail} />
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

/** Appears once Drive confirms that this account may edit the manifest. */
export function ClassNotifications({ view }: { view: ClassroomView }) {
  const { id } = view.classroom
  const auth = useAuthState()
  const [canManage, setCanManage] = useState(false)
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

  if (!canManage || !isConnected || !view.manifest) return null
  return (
    <ManageNotifications
      config={view.manifest.notification_config}
      learners={view.learners}
      onSave={(change) => updateNotificationConfig(id, change)}
    />
  )
}
