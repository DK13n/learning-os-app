import { Check, Clock, Download, Sparkles } from 'lucide-react'
import { useEffect } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { Tile } from '../components/Art'
import { ClassroomHeader, NoContent, useOpenClassroom } from '../components/ClassroomHeader'
import { PlannedPanel } from '../components/planned/PlannedPanel'
import { StreakCard } from '../components/Streak'
import { Badge } from '../components/ui'
import { tagLabel, weekdayLabel } from '../lib/messages'
import { pickWeek, weekSessions, type SessionCard } from '../lib/roadmap'
import { useAuthState, useSyncActivity } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import type { RegistryIndex } from '../schemas'
import { prefetchWeek } from '../services/drive/classroomSync'
import { DriveError } from '../services/drive/errors'

export function RoadmapPage() {
  const { id = '' } = useParams()
  const view = useOpenClassroom(id)
  if (view === undefined) return null
  if (view === null) return <Navigate replace to="/" />
  const { registry } = view
  return (
    <>
      <ClassroomHeader view={view} />
      <div className="mt-5">
        <StreakCard view={view} />
      </div>
      {view.classroom.planned && (
        <details
          open={!registry?.weeks.length}
          className="mt-6 max-w-2xl"
        >
          <summary className="min-h-11 w-fit cursor-pointer py-3 font-medium">
            Soạn bài với Gemini
          </summary>
          <PlannedPanel classroom={view.classroom} />
        </details>
      )}
      {registry ? <Weeks view={view} registry={registry} /> : <NoContent id={id} />}
    </>
  )
}

function Weeks({ view, registry }: { view: ClassroomView; registry: RegistryIndex }) {
  const { id } = view.classroom
  const [params, setParams] = useSearchParams()
  const { syncing } = useSyncActivity(id)
  const auth = useAuthState()
  const week = pickWeek(registry, Number(params.get('week')))
  const { revision } = registry

  useEffect(() => {
    if (week === undefined || syncing) return
    // Silent by design: a lesson that could not be fetched is fetched again when it is needed.
    prefetchWeek(id, week).catch((error: unknown) => {
      if (!(error instanceof DriveError)) console.error(error)
    })
  }, [id, week, revision, syncing, auth])

  if (week === undefined) {
    return <p className="mt-8 text-muted">Lớp học chưa có kế hoạch tuần nào.</p>
  }

  const plan = view.plans.find((p) => p.week_number === week)
  const title = plan?.title ?? registry.weeks.find((w) => w.week_number === week)?.title
  const sessions = weekSessions(week, plan, registry, view.progress)
  const done = sessions.filter((s) => s.status === 'completed').length
  const selectWeek = (n: number) =>
    setParams(
      (current) => {
        current.set('week', String(n))
        return current
      },
      { replace: true },
    )

  return (
    <>
      <div role="group" aria-label="Chọn tuần" className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 py-1">
        {registry.weeks.map(({ week_number: n }) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === week}
            onClick={() => selectWeek(n)}
            className="btn min-h-11 shrink-0 rounded-lg border border-line bg-card px-4 text-sm font-medium aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
          >
            Tuần {n}
          </button>
        ))}
      </div>

      <section className="mt-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="title text-xl font-semibold break-words">{title ?? `Tuần ${week}`}</h2>
          {plan && <Badge tone="accent">Độ khó {plan.difficulty_level}/10</Badge>}
        </div>
        <p className="mt-1 text-sm text-muted">
          {plan?.date_range?.start && plan.date_range.end && (
            <>
              {formatDate(plan.date_range.start)} đến {formatDate(plan.date_range.end)},{' '}
            </>
          )}
          hoàn thành {done}/{sessions.length} buổi
        </p>
        {plan ? (
          <div className="mt-4 space-y-3 rounded-2xl bg-soft p-4">
            <p className="flex gap-2 text-sm">
              <Sparkles size={16} aria-hidden className="mt-0.5 shrink-0 text-accent-ink" />
              <span className="min-w-0 break-words">
                <span className="sr-only">Ghi chú điều chỉnh: </span>
                {plan.adaptation_notes}
              </span>
            </p>
            {plan.remedial_focus.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                <span>Cần ôn thêm:</span>
                {plan.remedial_focus.map((concept) => (
                  <Badge key={concept} tone="warn">
                    {tagLabel(concept)}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted">Chưa tải được kế hoạch chi tiết của tuần này.</p>
        )}
      </section>

      <ol className="trail mt-6 space-y-5">
        {sessions.map((session, i) => (
          <Session
            number={i + 1}
            key={session.lessonId}
            session={session}
            href={`/classrooms/${id}/lessons/${session.lessonId}`}
            isOffline={session.fileId !== null && view.cachedIds.has(session.fileId)}
          />
        ))}
      </ol>
    </>
  )
}

const statuses = {
  planned: { label: 'Sắp có', tone: 'neutral' },
  published: { label: 'Đã có bài', tone: 'accent' },
  completed: { label: 'Đã học', tone: 'good' },
} as const

function Session({
  number,
  session,
  href,
  isOffline,
}: {
  number: number
  session: SessionCard
  href: string
  isOffline: boolean
}) {
  const { status, title, day, minutes, objectives, tags, isRemedial } = session
  return (
    <li
      className={`relative flex gap-3 panel p-4 ${session.fileId ? 'panel-link' : ''}`}
    >
      <Tile tone={number} className={status === 'planned' ? 'opacity-75' : ''}>
        {status === 'completed' ? <Check size={20} strokeWidth={3} aria-hidden /> : number}
      </Tile>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 font-semibold break-words">
            {session.fileId ? (
              <Link to={href} className="after:absolute after:inset-0 after:rounded-2xl">
                {title}
              </Link>
            ) : (
              title
            )}
          </h3>
          <Badge tone={statuses[status].tone}>{statuses[status].label}</Badge>
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          {day && <span>{weekdayLabel(day)}</span>}
          {minutes !== undefined && (
            <span className="inline-flex items-center gap-1">
              <Clock size={14} aria-hidden /> {minutes} phút
            </span>
          )}
          {isOffline && (
            <span className="inline-flex items-center gap-1">
              <Download size={14} aria-hidden /> Đã tải
            </span>
          )}
        </p>
        {objectives.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {objectives.map((objective) => (
              <li key={objective}>{objective}</li>
            ))}
          </ul>
        )}
        {(isRemedial || tags.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {isRemedial && <Badge tone="warn">Ôn tập</Badge>}
            {tags.map((tag) => (
              <Badge key={tag}>{tagLabel(tag)}</Badge>
            ))}
          </div>
        )}
      </div>
    </li>
  )
}

/** Plan dates are plain calendar days, so they are read as local time, not UTC. */
function formatDate(isoDay: string): string {
  const date = new Date(`${isoDay.slice(0, 10)}T00:00`)
  return Number.isNaN(date.getTime())
    ? isoDay
    : date.toLocaleDateString('vi', { day: 'numeric', month: 'numeric' })
}
