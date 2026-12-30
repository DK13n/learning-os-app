import { Flame, Plus, Settings, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { ClassroomBadges } from '../components/ClassroomBadges'
import { CloudSignIn, CreateOnline } from '../components/cloud/CloudAccount'
import { SyncStatus } from '../components/SyncStatus'
import { Button, buttonClass, ErrorNote, iconButtonClass } from '../components/ui'
import { errorMessage } from '../lib/messages'
import { withParam } from '../lib/panels'
import { courseCompletion } from '../lib/roadmap'
import { useClassroom, useClassrooms } from '../lib/useClassroom'
import { addDemoClassrooms } from '../services/drive/classroomSync'

export function HubPage() {
  const classrooms = useClassrooms()
  const { search } = useLocation()
  if (!classrooms) return null
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Lớp học</h1>
        <div className="flex gap-1">
          <Link to={withParam(search, 'add', '1')} className={buttonClass()}>
            <Plus size={18} aria-hidden />
            Thêm lớp học
          </Link>
          <Link to="/settings" aria-label="Cài đặt" className={`md:hidden ${iconButtonClass}`}>
            <Settings size={20} aria-hidden />
          </Link>
        </div>
      </div>
      {classrooms.length === 0 && (
        <p className="mt-6 max-w-prose text-muted">
          Learning OS mở lớp học lưu trên Google Drive thành bài học, bài tập và biểu đồ tiến độ. Bấm
          Thêm lớp học để tạo lớp riêng tư hoặc mở lớp bằng link.
        </p>
      )}
      {/* Sized by container: the details pane narrows this grid without changing the viewport. */}
      <div className="@container mt-6">
        <div className="grid gap-4 @2xl:grid-cols-2">
          {classrooms.map((c) => (
            <ClassroomCard key={c.id} id={c.id} />
          ))}
        </div>
      </div>
      <CloudSignIn />
      <CreateOnline />
      {!classrooms.some((c) => c.mode === 'demo') && <DemoBanner />}
      <Link
        to="/privacy"
        className="mt-6 inline-flex min-h-11 items-center text-sm text-muted underline"
      >
        Chính sách quyền riêng tư
      </Link>
    </>
  )
}

function ClassroomCard({ id }: { id: string }) {
  const view = useClassroom(id)
  const { search } = useLocation()
  if (!view) return null
  const { classroom, manifest, progress, streak } = view
  const completed = progress.summary.total_sessions_completed
  const { total, percent } = courseCompletion(manifest, completed)

  return (
    <article className="relative flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 hover:border-accent">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold break-words">
            <Link
              to={`/classrooms/${id}/roadmap`}
              className="after:absolute after:inset-0 after:rounded-2xl"
            >
              {classroom.title}
            </Link>
          </h2>
          {classroom.subtitle && <p className="text-sm text-muted">{classroom.subtitle}</p>}
        </div>
        <Link
          to={withParam(search, 'details', id)}
          aria-label={`Quản lý lớp ${classroom.title}`}
          className={`relative -mt-2 -mr-2 ${iconButtonClass}`}
        >
          <SlidersHorizontal size={18} aria-hidden />
        </Link>
      </div>
      <ClassroomBadges view={view} />
      <div>
        <div className="flex justify-between text-sm">
          <span>{total > 0 ? `${completed}/${total} buổi` : `${completed} buổi đã học`}</span>
          <span className="inline-flex items-center gap-1">
            <Flame size={16} aria-hidden className={streak ? 'text-orange-500' : 'text-muted'} />
            {streak} ngày liên tiếp
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Tiến độ khóa học"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-2 h-2 overflow-hidden rounded-full bg-soft"
        >
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${percent}%`, backgroundColor: classroom.themeColor }}
          />
        </div>
      </div>
      <div className="mt-auto">
        <SyncStatus view={view} />
      </div>
    </article>
  )
}

function DemoBanner() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const start = async () => {
    setBusy(true)
    setError(undefined)
    try {
      await addDemoClassrooms()
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }
  return (
    <section className="mt-6 rounded-2xl bg-accent-soft p-5">
      <h2 className="font-semibold">Dùng thử lớp mẫu</h2>
      <p className="mt-1 text-sm">
        Một lớp Tiếng Anh và một lớp Toán, Lập trình. Không cần đăng nhập, dùng được khi mất mạng.
      </p>
      <Button className="mt-4" disabled={busy} onClick={() => void start()}>
        Mở lớp mẫu
      </Button>
      {error !== undefined && (
        <div className="mt-3">
          <ErrorNote>{errorMessage(error)}</ErrorNote>
        </div>
      )}
    </section>
  )
}
