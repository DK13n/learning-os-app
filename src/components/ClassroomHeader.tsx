import { useEffect } from 'react'
import { classColor } from '../lib/look'
import { runSync, useSyncActivity } from '../lib/sync'
import { useClassroom, type ClassroomView } from '../lib/useClassroom'
import { Hero } from './Art'
import { ClassroomBadges } from './ClassroomBadges'
import { Flame } from './Streak'
import { SyncStatus } from './SyncStatus'

/** `useClassroom` for a main page: also syncs. */
export function useOpenClassroom(id: string) {
  useEffect(() => {
    void runSync(id)
  }, [id])
  return useClassroom(id)
}

/** Without a title it is the front page of the class, which also shows the details. */
export function ClassroomHeader({ view, title }: { view: ClassroomView; title?: string }) {
  const { classroom, streak } = view
  const about = title ? classroom.title : classroom.subtitle
  return (
    <header className="space-y-3">
      <Hero color={classColor(classroom)} className="flex min-h-28 items-center rounded-2xl p-5 md:min-h-32 md:p-6">
        {about && <p className="text-sm break-words">{about}</p>}
        <h1 className="text-2xl font-bold break-words md:text-3xl">{title ?? classroom.title}</h1>
        {/* Pages without the streak card. */}
        {title === 'Luyện tập' && streak > 0 && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-sm">
            <Flame isLit className="size-5" />
            {streak} ngày liên tiếp
          </p>
        )}
      </Hero>
      {!title && <ClassroomBadges view={view} />}
      <SyncStatus view={view} />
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
