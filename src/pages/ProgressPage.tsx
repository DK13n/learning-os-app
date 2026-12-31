import { BookCheck, Gauge, PencilLine, Target, TriangleAlert, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { Tile } from '../components/Art'
import { ClassroomHeader, useOpenClassroom } from '../components/ClassroomHeader'
import { LogInspector } from '../components/LogInspector'
import { StreakCard } from '../components/Streak'
import { BarFill } from '../components/Effects'
import { Badge, buttonClass } from '../components/ui'
import { calendarWeeks, conceptMastery } from '../lib/dashboard'
import { DAILY_GOAL } from '../services/drive/progressMerge'
import { PASS_PCT } from '../lib/grading/score'
import { tagLabel, timeAgo } from '../lib/messages'
import { filterItems, pickSprint, practiceGroups, sessionPath } from '../lib/practice'
import { courseCompletion } from '../lib/roadmap'
import type { ClassroomView } from '../lib/useClassroom'

const CALENDAR_WEEKS = 5

export function ProgressPage() {
  const { id = '' } = useParams()
  const view = useOpenClassroom(id)
  if (view === undefined) return null
  if (view === null) return <Navigate replace to="/" />
  return (
    <>
      <ClassroomHeader view={view} title="Tiến độ" />
      <div className="mt-5">
        <StreakCard view={view} />
      </div>
      <Stats view={view} />
      {/* Sized by container: the details pane narrows this grid without changing the viewport. */}
      <div className="@container mt-6">
        <div className="grid items-start gap-6 @2xl:grid-cols-[1fr_20rem]">
          <Mastery view={view} />
          <Calendar view={view} />
        </div>
      </div>
      <LogInspector view={view} />
    </>
  )
}

function Stats({ view }: { view: ClassroomView }) {
  const { summary } = view.progress
  const completed = summary.total_sessions_completed
  const { total } = courseCompletion(view.manifest, completed)
  const tried = summary.total_exercises_attempted
  const stats = [
    [BookCheck, 'Buổi đã học', total ? `${completed}/${total}` : String(completed)],
    [PencilLine, 'Lượt làm bài', String(tried)],
    [Target, 'Điểm trung bình', tried ? `${Math.round(summary.average_accuracy_pct)}%` : 'Chưa có'],
    [Gauge, 'Độ khó đề xuất', `${summary.recommended_difficulty}/10`],
  ] as const
  return (
    <dl className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
      {stats.map(([Icon, label, value], i) => (
        <div key={label} className="flex flex-col panel p-4">
          <dt className="text-sm text-muted">
            <Tile tone={i + 1} className="mb-3">
              <Icon size={20} aria-hidden />
            </Tile>
            <span className="block">{label}</span>
          </dt>
          <dd className="display mt-0.5 text-2xl">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 panel p-4 md:p-5">
      <h2 className="title text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Mastery({ view }: { view: ClassroomView }) {
  const { id } = view.classroom
  const concepts = conceptMastery(view.progress)
  const items = practiceGroups(view.manifest, view.registry, view.banks, view.progress).flatMap(
    (g) => g.items,
  )
  const drill = filterItems(items, { show: 'weak' })
  const hasWeak = view.progress.summary.weak_concepts.length > 0
  return (
    <Panel title="Mức nắm vững theo chủ đề">
      {concepts.length === 0 && (
        <p className="mt-2 text-sm text-muted">Làm bài tập đầu tiên để thấy mức nắm vững ở đây.</p>
      )}
      {hasWeak && (
        <div className="mt-3 space-y-3 rounded-lg bg-warn-soft p-3 text-sm">
          <p>
            Cần ôn: {view.progress.summary.weak_concepts.map(tagLabel).join(', ')}.
            {!drill.length && ' Kho bài tập chưa có bài cho các chủ đề này.'}
          </p>
          {drill.length > 0 && (
            <Link to={sessionPath(id, pickSprint(drill))} className={buttonClass()}>
              <Zap size={16} aria-hidden />
              Luyện chủ đề yếu
            </Link>
          )}
        </div>
      )}
      <ul className="mt-3 space-y-1">
        {concepts.map(({ concept, score, attempts, lastPracticed, isWeak }) => {
          const canPractice = items.some((p) => p.item.concept_tags.includes(concept))
          return (
            <li key={concept} className="py-2">
              <div className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="min-w-0 font-medium break-words">{tagLabel(concept)}</span>
                {isWeak && (
                  <Badge tone="warn">
                    <TriangleAlert size={12} aria-hidden /> Cần ôn
                  </Badge>
                )}
                <span className="ml-auto font-semibold tabular-nums">{score}%</span>
              </div>
              <div aria-hidden className="bar relative mt-2">
                <BarFill percent={score} />
                <div
                  className="absolute inset-y-0 w-0.75 bg-ink"
                  style={{ left: `${PASS_PCT}%` }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-sm text-muted">
                <span>
                  {attempts} lượt, {timeAgo(lastPracticed)}
                </span>
                {canPractice && (
                  <Link
                    to={`/classrooms/${id}/practice?${new URLSearchParams({ concept })}`}
                    aria-label={`Luyện ${tagLabel(concept)}`}
                    className="-mr-2 inline-flex min-h-11 items-center px-2 font-medium text-accent-ink"
                  >
                    Luyện
                  </Link>
                )}
              </div>
            </li>
          )
        })}
      </ul>
      {concepts.length > 0 && (
        <p className="mt-2 text-sm text-muted">Vạch dọc là mức đạt {PASS_PCT}%.</p>
      )}
    </Panel>
  )
}

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

function Calendar({ view }: { view: ClassroomView }) {
  const weeks = calendarWeeks(view.progress, CALENDAR_WEEKS)
  const days = weeks.flat()
  const active = days.filter((d) => d.count > 0).length
  const full = days.filter((d) => d.metGoal).length
  return (
    <Panel title="Lịch học">
      <p className="mt-1 text-sm text-muted">
        {active} ngày có học trong {CALENDAR_WEEKS} tuần gần đây, {full} ngày đủ {DAILY_GOAL} bài để tính
        chuỗi
      </p>
      <table className="mt-3 w-full table-fixed text-center text-sm tabular-nums">
        <thead>
          <tr>
            {weekdays.map((day) => (
              <th key={day} scope="col" className="pb-1 font-normal text-muted">
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]!.date.getTime()}>
              {week.map(({ date, count, isToday, isFuture }) => {
                const label = date.toLocaleDateString('vi', { day: 'numeric', month: 'numeric' })
                const look = count
                  ? 'day-done'
                  : isFuture
                    ? 'text-muted opacity-50'
                    : 'bg-soft'
                return (
                  <td key={label} className="p-0.5">
                    <span
                      title={`${label}: ${count} hoạt động`}
                      aria-current={isToday ? 'date' : undefined}
                      className={`day flex h-9 items-center justify-center ${look} ${isToday ? 'outline-2 outline-offset-1 outline-ink' : ''}`}
                    >
                      {date.getDate()}
                      {count > 0 && <span className="sr-only"> ({count} hoạt động)</span>}
                    </span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="day-done size-3.5" /> Có học
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded border-2 border-ink" /> Hôm nay
        </span>
      </p>
    </Panel>
  )
}
