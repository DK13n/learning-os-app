import { RefreshCw, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { formatBytes } from '../lib/messages'
import { useCloudAccount } from '../services/cloud/account'
import { hasSession } from '../services/drive/progressSync'
import { needsSession, runSync, useAuthState, useSyncActivity } from '../lib/sync'
import { useClassroom, type ClassroomView } from '../lib/useClassroom'
import { clearCachedContent, removeClassroom } from '../services/cache/db'
import { AllowFiles } from './AllowFiles'
import { ClassroomBadges } from './ClassroomBadges'
import { GoogleConnectButton } from './GoogleConnect'
import { ClassNotifications, LearnerNotifications } from './NotificationSettings'
import { SyncStatus } from './SyncStatus'
import { LeaveClass } from './cloud/LeaveClass'
import { PlannedPanel } from './planned/PlannedPanel'
import { Button, buttonClass, ErrorNote, iconButtonClass, Section } from './ui'

/** Split pane beside the page on desktop, bottom sheet on mobile. */
export function ClassroomDetails() {
  const [params, setParams] = useSearchParams()
  const id = params.get('details')
  const view = useClassroom(id ?? '')
  const heading = useRef<HTMLHeadingElement>(null)
  const isOpen = Boolean(id && view)

  const close = () =>
    setParams(
      (current) => {
        current.delete('details')
        return current
      },
      { replace: true },
    )

  useEffect(() => {
    if (isOpen) heading.current?.focus()
  }, [isOpen, id])

  if (!id || !view) return null
  return (
    <>
      <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={close} aria-hidden />
      <aside
        aria-labelledby="details-title"
        onKeyDown={(e) => e.key === 'Escape' && close()}
        className="fixed inset-x-0 bottom-0 z-40 max-h-[85dvh] animate-sheet overflow-y-auto rounded-t-2xl border-line bg-card pb-[env(safe-area-inset-bottom)] motion-reduce:animate-none md:static md:z-auto md:max-h-none md:w-96 md:shrink-0 md:animate-none md:rounded-none md:border-l"
      >
        <header className="sticky top-0 flex items-start justify-between gap-2 bg-card py-3 pr-2 pl-5">
          <h2
            id="details-title"
            ref={heading}
            tabIndex={-1}
            className="mt-2 min-w-0 text-lg font-semibold break-words outline-none"
          >
            {view.classroom.title}
          </h2>
          <button type="button" onClick={close} aria-label="Đóng" className={iconButtonClass}>
            <X size={20} aria-hidden />
          </button>
        </header>
        <DetailsBody key={id} view={view} onRemoved={close} />
      </aside>
    </>
  )
}

function DetailsBody({ view, onRemoved }: { view: ClassroomView; onRemoved: () => void }) {
  const { classroom, bytes, unsent } = view
  const { id, mode, readOnly, problems } = classroom
  const { syncing } = useSyncActivity(id)
  const auth = useAuthState()
  const [confirming, setConfirming] = useState(false)
  const signedOut = auth !== 'connected'
  // Public content keeps syncing without a session.
  useCloudAccount()
  const blocked = mode === 'cloud' ? !hasSession(classroom) : mode === 'google' && signedOut

  return (
    <div className="space-y-6 px-5 pb-6">
      <ClassroomBadges view={view} />

      {classroom.cloud && (
        <Section title="Lớp học">
          {classroom.cloud.ownerName && (
            <p className="text-sm text-muted">Chủ lớp: {classroom.cloud.ownerName}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Link to={`/classrooms/${id}/feedback`} className={buttonClass('secondary')}>
              Góp ý{classroom.cloud.toReview ? ` (${classroom.cloud.toReview} chờ duyệt)` : ''}
            </Link>
            {classroom.cloud.role === 'owner' && (
              <Link to={`/classrooms/${id}/manage`} className={buttonClass('secondary')}>
                Quản lý lớp
              </Link>
            )}
          </div>
        </Section>
      )}

      {classroom.planned && (
        <Section title="Lớp riêng tư">
          <PlannedPanel classroom={classroom} />
          <Link to={`/classrooms/${id}/feedback`} className={buttonClass('secondary')}>
            Góp ý cho Gemini
          </Link>
        </Section>
      )}

      <Section title="Đồng bộ">
        <SyncStatus view={view} />
        <AllowFiles view={view} />
        {needsSession(classroom) && signedOut && <GoogleConnectButton />}
        {problems.map((problem) => (
          <ErrorNote key={problem.filename}>
            <p className="font-medium break-all">{problem.filename}</p>
            {problem.issues.map((issue, i) => (
              <p key={i}>
                {issue.path && <code>{issue.path}: </code>}
                {issue.message}
              </p>
            ))}
          </ErrorNote>
        ))}
        <Button
          variant="secondary"
          className="w-full"
          disabled={syncing || blocked}
          onClick={() => void runSync(id, { force: true })}
        >
          <RefreshCw size={16} aria-hidden className={syncing ? 'animate-spin' : ''} />
          Làm mới lớp học
        </Button>
        <p className="text-sm text-muted">Tải lại mọi file{mode === 'cloud' ? '' : ' và kiểm tra lại quyền ghi tiến độ'}.</p>
      </Section>

      <LearnerNotifications view={view} />
      <ClassNotifications view={view} />

      <Section title="Dung lượng trên máy">
        <p className="text-2xl font-semibold tabular-nums">{formatBytes(bytes)}</p>
        <Button
          variant="secondary"
          className="w-full"
          disabled={syncing}
          onClick={() => void clearCachedContent(id)}
        >
          Xóa nội dung đã tải
        </Button>
        <p className="text-sm text-muted">Tiến độ được giữ lại. Nội dung sẽ tải lại khi mở lớp.</p>
      </Section>

      {/* The owner's class comes back with the account, so there is nothing to remove here. */}
      {classroom.cloud ? (
        classroom.cloud.role === 'learner' && <LeaveClass view={view} onLeft={onRemoved} />
      ) : (
        <Section title="Gỡ lớp học">
          {confirming ? (
            <>
              <p className="text-sm">
                {readOnly
                  ? 'Tiến độ của lớp này chỉ lưu trên máy và sẽ mất vĩnh viễn.'
                  : unsent > 0
                    ? `${unsent} thay đổi chưa gửi lên Drive sẽ mất vĩnh viễn. Phần đã gửi vẫn còn trên Drive.`
                    : `Lớp học và tiến độ trên Drive không bị ảnh hưởng.${classroom.planned ? ' Bạn mở lại được trong Thêm lớp học.' : ''}`}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  className="flex-1"
                  disabled={syncing}
                  onClick={() => void removeClassroom(id).then(onRemoved)}
                >
                  Gỡ khỏi máy
                </Button>
                <Button variant="secondary" className="flex-1" onClick={() => setConfirming(false)}>
                  Giữ lại
                </Button>
              </div>
            </>
          ) : (
            <Button variant="secondary" className="w-full" onClick={() => setConfirming(true)}>
              <Trash2 size={16} aria-hidden />
              Gỡ lớp học
            </Button>
          )}
        </Section>
      )}
    </div>
  )
}
