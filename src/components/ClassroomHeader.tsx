import { SlidersHorizontal } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { withParam } from '../lib/panels'
import { runSync, useSyncActivity } from '../lib/sync'
import { rememberClassroom, useClassroom, type ClassroomView } from '../lib/useClassroom'
import { AllowFiles } from './AllowFiles'
import { ClassroomBadges } from './ClassroomBadges'
import { SyncStatus } from './SyncStatus'
import { iconButtonClass } from './ui'

/** `useClassroom` for a main page: also syncs and makes this the classroom the tabs open. */
export function useOpenClassroom(id: string) {
  const view = useClassroom(id)
  const exists = Boolean(view)
  useEffect(() => {
    void runSync(id)
  }, [id])
  useEffect(() => {
    if (exists) rememberClassroom(id)
  }, [exists, id])
  return view
}

export function ClassroomHeader({ view, title }: { view: ClassroomView; title?: string }) {
  const { classroom } = view
  const { search } = useLocation()
  return (
    <header className="flex items-start gap-2">
      <div className="min-w-0 flex-1 space-y-3">
        <div>
          {title && <p className="text-sm break-words text-muted">{classroom.title}</p>}
          <h1 className="text-2xl font-bold break-words">{title ?? classroom.title}</h1>
        </div>
        <ClassroomBadges view={view} />
        <SyncStatus view={view} />
        <AllowFiles view={view} />
        {classroom.mode === 'public' && classroom.readOnly && (
          <Link
            to={withParam(search, 'details', classroom.id)}
            className="flex min-h-11 w-fit items-center text-sm font-medium text-accent-ink underline"
          >
            Lưu tiến độ lên lớp
          </Link>
        )}
      </div>
      <Link
        to={withParam(search, 'details', classroom.id)}
        aria-label="Quản lý lớp học"
        className={iconButtonClass}
      >
        <SlidersHorizontal size={20} aria-hidden />
      </Link>
    </header>
  )
}

export function NoContent({ id }: { id: string }) {
  const { syncing } = useSyncActivity(id)
  return (
    <div className="mt-8 space-y-3">
      <p className="text-muted">
        {syncing ? 'Đang tải nội dung lớp học.' : 'Máy này chưa có nội dung của lớp học.'}
      </p>
      {!syncing && (
        <button
          type="button"
          onClick={() => void runSync(id)}
          className="min-h-11 text-sm font-medium text-accent-ink underline"
        >
          Tải nội dung
        </button>
      )}
    </div>
  )
}
