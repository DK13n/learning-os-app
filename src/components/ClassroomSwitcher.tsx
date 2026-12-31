import { BookOpenCheck, Check, ChevronsUpDown, CircleQuestionMark, LayoutGrid, Plus } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { classKind } from '../lib/classKind'
import { withParam } from '../lib/panels'
import type { Classroom } from '../services/cache/db'
import { ClassMark } from './Art'
import { Popover } from './Popover'

const rowClass = 'flex min-h-11 items-center gap-3 rounded-lg px-2 py-1.5 text-sm hover:bg-soft'

/** Chooses the class that every page shows. Switching stays on the same kind of page. */
export function ClassroomSwitcher({
  classrooms,
  current,
  section,
  iconOnly = false,
}: {
  classrooms: Classroom[]
  current?: Classroom
  section: string
  iconOnly?: boolean
}) {
  const { search } = useLocation()
  const name = current?.title ?? 'Chọn lớp học'
  return (
    <Popover
      label={current ? `Đang mở lớp ${name}, ${classKind(current).label.toLowerCase()}. Đổi lớp` : name}
      width={300}
      className={`flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg text-left text-sm font-semibold hover:bg-soft ${iconOnly ? 'w-11 justify-center' : 'w-full px-2'}`}
      button={
        <>
          {current ? (
            <ClassMark classroom={current} />
          ) : (
            <LayoutGrid size={20} aria-hidden className="shrink-0 text-muted" />
          )}
          {!iconOnly && (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate">{name}</span>
                {current && <KindLabel classroom={current} />}
              </span>
              <ChevronsUpDown size={16} aria-hidden className="shrink-0 text-muted" />
            </>
          )}
        </>
      }
    >
      <nav aria-label="Đổi lớp học" className="p-1.5">
        {classrooms.map((c) => (
          <Link
            key={c.id}
            to={`/classrooms/${c.id}/${section}`}
            aria-current={c.id === current?.id ? 'true' : undefined}
            className={rowClass}
          >
            <ClassMark classroom={c} />
            <span className="min-w-0 flex-1">
              <span className="block break-words">{c.title}</span>
              <KindLabel classroom={c} />
            </span>
            {c.id === current?.id && (
              <Check size={16} aria-hidden className="shrink-0 text-accent-ink" />
            )}
          </Link>
        ))}
        {classrooms.length > 0 && <hr className="my-1.5 border-line" />}
        <Link to={withParam(search, 'add', '1')} className={rowClass}>
          <Plus size={18} aria-hidden className="mx-1.5 shrink-0 text-muted" />
          Thêm lớp học
        </Link>
        <Link to="/classrooms" className={rowClass}>
          <LayoutGrid size={18} aria-hidden className="mx-1.5 shrink-0 text-muted" />
          Tất cả lớp
        </Link>
        <Link to="/guide/features" className={rowClass}>
          <CircleQuestionMark size={18} aria-hidden className="mx-1.5 shrink-0 text-muted" />
          Hướng dẫn dùng app
        </Link>
        <Link to="/guide" className={rowClass}>
          <BookOpenCheck size={18} aria-hidden className="mx-1.5 shrink-0 text-muted" />
          Hướng dẫn tạo lớp
        </Link>
      </nav>
    </Popover>
  )
}

function KindLabel({ classroom }: { classroom: Classroom }) {
  return (
    <span className="block truncate text-xs font-normal text-muted">
      {classKind(classroom).label}
    </span>
  )
}
