import { BookOpenCheck, CircleQuestionMark, Plus, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { Hero } from '../components/Art'
import { ClassroomBadges } from '../components/ClassroomBadges'
import { CloudSignIn, CreateOnline } from '../components/cloud/CloudAccount'
import { Flame } from '../components/Streak'
import { SyncStatus } from '../components/SyncStatus'
import { BarFill } from '../components/Effects'
import { Button, buttonClass, ErrorNote, iconButtonClass } from '../components/ui'
import { classColor } from '../lib/look'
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
        <h1 className="text-2xl font-bold">Tất cả lớp</h1>
        <Link to={withParam(search, 'add', '1')} className={buttonClass()}>
          <Plus size={18} aria-hidden />
          Thêm lớp học
        </Link>
      </div>
      {classrooms.length === 0 && (
        <Hero className="mt-6 rounded-2xl p-6 md:p-8">
          <p className="text-xl font-semibold">Bắt đầu với lớp đầu tiên</p>
          <p className="mt-2 text-sm">
            Learning OS mở lớp học lưu trên Google Drive thành bài học, bài tập và biểu đồ tiến độ.
            Bấm Thêm lớp học để tạo hoặc mở lớp của bạn.
          </p>
        </Hero>
      )}
      {/* Sized by container: the details pane narrows this grid without changing the viewport. */}
      <div className="@container mt-6">
        <div className="grid gap-6 @2xl:grid-cols-2">
          {classrooms.map((c) => (
            <ClassroomCard key={c.id} id={c.id} />
          ))}
        </div>
      </div>
      <section className="panel mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="title text-lg font-semibold">Tự tạo lớp với AI</h2>
          <p className="mt-1 text-sm">
            Tải bộ skill, cài vào Gemini và đặt lịch soạn bài. Có hình minh họa từng bước.
          </p>
        </div>
        <Link to="/guide" className={buttonClass('secondary')}>
          <BookOpenCheck size={18} aria-hidden />
          Xem hướng dẫn
        </Link>
      </section>
      <section className="panel mt-6 flex flex-wrap items-center gap-x-4 gap-y-3 p-5">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="title text-lg font-semibold">Mới dùng Learning OS?</h2>
          <p className="mt-1 text-sm">Xem app có những chức năng gì và dùng thế nào.</p>
        </div>
        <Link to="/guide/features" className={buttonClass('secondary')}>
          <CircleQuestionMark size={18} aria-hidden />
          Hướng dẫn dùng app
        </Link>
      </section>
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
    <article className="relative flex flex-col overflow-hidden panel panel-link has-[h2_a:focus-visible]:outline-2 has-[h2_a:focus-visible]:outline-accent">
      <Hero color={classColor(classroom)} className="h-28" />
      <div className="flex flex-1 flex-col gap-4 p-5">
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
              <Flame isLit={streak > 0} className="size-5" />
              {streak} ngày liên tiếp
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Tiến độ khóa học"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2 bar"
          >
            <BarFill percent={percent} />
          </div>
        </div>
        <div className="mt-auto">
          <SyncStatus view={view} />
        </div>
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
    <section className="panel mt-6 p-5">
      <h2 className="title text-lg font-semibold">Dùng thử lớp mẫu</h2>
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
