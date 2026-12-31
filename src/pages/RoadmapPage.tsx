import { ArrowRight, Check, Clock, Download, NotebookPen, Sparkles } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { Tile } from '../components/Art'
import { ClassroomHeader, NoContent, useOpenClassroom } from '../components/ClassroomHeader'
import { PlannedPanel } from '../components/planned/PlannedPanel'
import { StreakCard } from '../components/Streak'
import { Badge, buttonClass } from '../components/ui'
import { WaitMark } from '../components/WaitMark'
import { WaitScene } from '../components/WaitScene'
import { tagLabel, weekdayLabel } from '../lib/messages'
import { pickWeek, roadmapWeeks, type RoadmapSession, type Wait } from '../lib/roadmap'
import { useAuthState, useSyncActivity } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import type { RegistryIndex } from '../schemas'
import { countNotes } from '../services/cache/notes'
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
  const noteCounts = useLiveQuery(() => countNotes(id), [id])
  const joinedAt =
    view.learners.find((l) => l.email === view.learnerEmail)?.joined_at ?? view.classroom.addedAt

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
  const weeks = roadmapWeeks(registry, view.plans, view.progress, joinedAt)
  const sessions = weeks.find((w) => w.week === week)?.sessions ?? []
  const next = weeks.flatMap((w) => w.sessions).find((s) => s.wait)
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
      <WhatWaits weeks={weeks} classroomId={id} />
      <div role="group" aria-label="Chọn tuần" className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 py-1">
        {weeks.map(({ week: n, sessions: all }) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === week}
            onClick={() => selectWeek(n)}
            className="btn inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-4 text-sm font-medium aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
          >
            Tuần {n}
            <WeekState sessions={all} />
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
            isNext={session === next}
            notes={noteCounts?.get(session.lessonId) ?? 0}
            href={`/classrooms/${id}/lessons/${session.lessonId}`}
            isOffline={session.fileId !== null && view.cachedIds.has(session.fileId)}
          />
        ))}
      </ol>
    </>
  )
}

type Weeks = ReturnType<typeof roadmapWeeks>

/** What to learn first when lessons were left, in any week. */
function WhatWaits({ weeks, classroomId }: { weeks: Weeks; classroomId: string }) {
  const all = weeks.flatMap((w) => w.sessions)
  const waiting = all.filter((s) => s.wait)
  const [first] = waiting
  if (!first) {
    if (!all.some((s) => s.status === 'completed') || all.some((s) => s.status === 'published')) return null
    return (
      <p className="mt-6 flex items-center gap-2 text-sm font-medium text-good-ink">
        <Check size={18} aria-hidden />
        Bạn đã học hết các buổi đang có
      </p>
    )
  }
  const week = weeks.find((w) => w.sessions.includes(first))!.week
  const longest = waiting.map((s) => s.wait!).reduce((a, b) => (b.days > a.days ? b : a))
  return (
    <section
      aria-label="Buổi chưa học"
      data-wait={longest.level}
      className="waits relative mt-5 flex flex-wrap items-center gap-x-4 gap-y-3 panel p-4 md:p-5"
    >
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="text-lg font-semibold">{waiting.length} buổi đang chờ bạn</h2>
        <p className="mt-1 text-sm break-words">
          {longest.days > 0 && `Lâu nhất đã ${span(longest.days)}. `}
          Nên học trước: <b className="font-semibold">{first.title}</b> (tuần {week})
        </p>
      </div>
      <Link
        to={`/classrooms/${classroomId}/lessons/${first.lessonId}`}
        className={buttonClass()}
      >
        {first.isStarted ? 'Học tiếp' : 'Học buổi này'}
        <ArrowRight size={16} aria-hidden />
      </Link>
      <WaitScene level={longest.level} />
    </section>
  )
}

/** On the button of a week: how many lessons wait there, or that all of it is done. */
function WeekState({ sessions }: { sessions: RoadmapSession[] }) {
  const levels = sessions.flatMap((s) => s.wait?.level ?? [])
  const waiting = levels.length
  if (waiting > 0) {
    return (
      <span
        data-wait={Math.max(...levels)}
        className="wait-count inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums"
      >
        {waiting}
        <span className="sr-only"> buổi chưa học</span>
      </span>
    )
  }
  if (!sessions.length || sessions.some((s) => s.status !== 'completed')) return null
  return (
    <>
      <Check size={16} strokeWidth={3} aria-hidden />
      <span className="sr-only">đã học hết</span>
    </>
  )
}

const span = (days: number) => (days < 14 ? `${days} ngày` : `${Math.floor(days / 7)} tuần`)
const waitLabel = ({ days }: Wait) => (days === 0 ? 'Bị bỏ qua' : `Chờ ${span(days)}`)

function SessionState({ session: { status, wait, isStarted, isToday } }: { session: RoadmapSession }) {
  if (status === 'completed') return <Badge tone="good">Đã học</Badge>
  if (status === 'planned') return <Badge>Sắp có</Badge>
  return (
    <span className="flex flex-wrap gap-1.5">
      {isStarted && <Badge tone="accent">Đang học dở</Badge>}
      {wait ? (
        <span className="wait-badge badge inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold">
          <WaitMark level={wait.level} /> {waitLabel(wait)}
        </span>
      ) : (
        !isStarted && <Badge tone="accent">{isToday ? 'Học hôm nay' : 'Đã có bài'}</Badge>
      )}
    </span>
  )
}

function Session({
  number,
  session,
  isNext,
  notes,
  href,
  isOffline,
}: {
  number: number
  session: RoadmapSession
  /** The first lesson to catch up on. */
  isNext: boolean
  notes: number
  href: string
  isOffline: boolean
}) {
  const { status, title, day, minutes, objectives, tags, isRemedial, wait, isFresh } = session
  const isDone = status === 'completed'
  return (
    <li
      data-done={isDone || undefined}
      data-wait={wait?.level}
      data-next={isNext || undefined}
      className={`session relative flex gap-3 panel p-4 ${wait ? 'waits' : ''} ${session.fileId ? 'panel-link' : ''}`}
    >
      <Tile tone={number} className={`${status === 'planned' ? 'opacity-75' : ''} ${isDone ? 'tile-done' : ''} ${isFresh ? 'tile-fresh' : ''}`}>
        {isDone ? <Check size={20} strokeWidth={3} aria-hidden /> : number}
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
          <SessionState session={session} />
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
          {notes > 0 && (
            <span className="inline-flex items-center gap-1">
              <NotebookPen size={14} aria-hidden /> {notes} ghi chú
            </span>
          )}
        </p>
        {/* A finished lesson takes less room, so what is left stands out. */}
        {!isDone && objectives.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {objectives.map((objective) => (
              <li key={objective}>{objective}</li>
            ))}
          </ul>
        )}
        {!isDone && (isRemedial || tags.length > 0) && (
          <div className="flex flex-wrap gap-1.5">
            {isRemedial && <Badge tone="warn">Ôn tập</Badge>}
            {tags.map((tag) => (
              <Badge key={tag}>{tagLabel(tag)}</Badge>
            ))}
          </div>
        )}
      </div>
      {wait && <WaitScene level={wait.level} />}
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
