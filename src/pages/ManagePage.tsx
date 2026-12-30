import { Check, Copy, Pause, Play } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Navigate, useParams } from 'react-router'
import { ClassroomHeader, useOpenClassroom } from '../components/ClassroomHeader'
import { ManageNotifications } from '../components/ManageNotifications'
import { Badge, Button, buttonClass, ErrorNote } from '../components/ui'
import { errorMessage, timeAgo } from '../lib/messages'
import { useAction, useRemote } from '../lib/useRemote'
import type { ClassroomView } from '../lib/useClassroom'
import type { Classroom } from '../services/cache/db'
import {
  createInvite,
  getSettings,
  listMembers,
  removeMember,
  saveSettings,
  type ClassSettings,
  type Member,
} from '../services/cloud/classes'

/** For the owner of a class in the online store. */
export function ManagePage() {
  const { id = '' } = useParams()
  const view = useOpenClassroom(id)
  if (view === undefined) return null
  if (view?.classroom.cloud?.role !== 'owner') return <Navigate replace to="/" />
  return <ManageView key={id} view={view} />
}

function ManageView({ view }: { view: ClassroomView }) {
  const { classroom } = view
  const members = useRemote(() => listMembers(classroom), classroom.id)
  const settings = useRemote(() => getSettings(classroom), classroom.id)
  const error = members.error ?? settings.error
  return (
    <>
      <ClassroomHeader view={view} title="Quản lý lớp" />
      <div className="mt-8 max-w-2xl space-y-10">
        {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
        <Invite classroom={classroom} />
        {members.data && (
          <Members classroom={classroom} members={members.data} onChange={members.reload} />
        )}
        {settings.data && (
          <>
            <Running classroom={classroom} settings={settings.data} onChange={settings.reload} />
            {members.data && (
              <ManageNotifications
                config={settings.data.notification_config}
                learners={members.data}
                canSwitchOff
                onSave={async (change) => {
                  // Another device may have changed them since this page opened.
                  const { notification_config } = await getSettings(classroom)
                  await saveSettings(classroom, { notification_config: change(notification_config) })
                  await settings.reload()
                }}
              />
            )}
          </>
        )}
        <Part title="File của lớp">
          <p className="text-sm text-muted">
            Xem trạng thái từng file, lấy lệnh cho Gemini hoặc tạo lớp mới.
          </p>
          <a href="/owner/" className={buttonClass('secondary')}>
            Mở trang file và tạo lớp
          </a>
        </Part>
      </div>
    </>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Invite({ classroom }: { classroom: Classroom }) {
  const { busy, error, run } = useAction()
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  const create = () =>
    run(async () => {
      setCopied(false)
      setUrl(await createInvite(classroom))
    })
  return (
    <Part title="Mời học viên">
      <p className="text-sm text-muted">
        Tạo link mới sẽ vô hiệu link cũ. Ứng dụng không hiện lại link đã tạo, nên hãy chép ngay.
      </p>
      {url && (
        <div className="space-y-3 rounded-lg bg-soft p-3 text-sm">
          <p className="break-all">{url}</p>
          <Button
            onClick={() =>
              void navigator.clipboard.writeText(url).then(
                () => setCopied(true),
                // The link is on screen and can be copied by hand.
                () => setCopied(false),
              )
            }
          >
            {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
            <span aria-live="polite">{copied ? 'Đã chép link' : 'Chép link'}</span>
          </Button>
        </div>
      )}
      <Button variant={url ? 'secondary' : 'primary'} disabled={busy} onClick={() => void create()}>
        Tạo link mời mới
      </Button>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </Part>
  )
}

function Members({
  classroom,
  members,
  onChange,
}: {
  classroom: Classroom
  members: Member[]
  onChange: () => Promise<void>
}) {
  const { busy, error, run } = useAction()
  const [leaving, setLeaving] = useState('')
  const remove = (userId: string) =>
    run(async () => {
      await removeMember(classroom, userId)
      setLeaving('')
      await onChange()
    })
  return (
    <Part title={`Thành viên (${members.length})`}>
      <ul className="divide-y divide-line rounded-2xl border border-line bg-card px-4 text-sm">
        {members.map((member) => (
          <li key={member.user_id} className="space-y-2 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 break-words">
                <p className="font-medium">
                  {member.name ?? member.email} {member.role === 'owner' && <Badge>Chủ lớp</Badge>}
                </p>
                {member.name && <p className="break-all text-muted">{member.email}</p>}
                <p className="text-muted">
                  {member.lessons_completed} buổi, {member.exercises_attempted} lượt bài tập, hoạt động{' '}
                  {timeAgo(member.last_active_at)}
                </p>
              </div>
              {member.role === 'learner' && leaving !== member.user_id && (
                <Button variant="secondary" onClick={() => setLeaving(member.user_id)}>
                  Cho rời lớp
                </Button>
              )}
            </div>
            {leaving === member.user_id && (
              <div className="space-y-3 rounded-lg bg-soft p-3">
                <p>Kết quả học và góp ý của người này sẽ bị xóa vĩnh viễn khỏi kho online.</p>
                <div className="flex gap-2">
                  <Button variant="danger" disabled={busy} onClick={() => void remove(member.user_id)}>
                    Xóa và cho rời lớp
                  </Button>
                  <Button variant="secondary" onClick={() => setLeaving('')}>
                    Giữ lại
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </Part>
  )
}

function Running({
  classroom,
  settings: { paused },
  onChange,
}: {
  classroom: Classroom
  settings: ClassSettings
  onChange: () => Promise<void>
}) {
  const { busy, error, run } = useAction()
  const Icon = paused ? Play : Pause
  return (
    <Part title="Cập nhật bài từ Gemini">
      <p className="text-sm text-muted">
        {paused
          ? 'Đang tạm dừng: máy chủ không đọc file mới và không ghi file cho Gemini. Học viên vẫn học và gửi kết quả như thường.'
          : 'Đang chạy: máy chủ đọc file mới khoảng 15 phút một lần. Tạm dừng không tắt các tác vụ theo lịch bạn đã đặt trong Gemini.'}
      </p>
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await saveSettings(classroom, { paused: !paused })
            await onChange()
          })
        }
      >
        <Icon size={16} aria-hidden />
        {paused ? 'Cho chạy tiếp' : 'Tạm dừng'}
      </Button>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </Part>
  )
}
