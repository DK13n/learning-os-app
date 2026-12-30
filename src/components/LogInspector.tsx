import { ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { blockTypeLabels, errorMessage, tagLabel, timeAgo } from '../lib/messages'
import { auditTitle, lessonTitle, taskTime, taskTitle } from '../lib/plainNames'
import { practiceGroups } from '../lib/practice'
import { useAuthState } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import type { FileProblem as Problem } from '../services/cache/db'
import { useCloudAccount } from '../services/cloud/account'
import { hasSession } from '../services/drive/progressSync'
import { fetchLogs } from '../services/drive/classroomSync'
import { FileProblem } from './FileProblem'
import { Badge, ErrorNote } from './ui'

const RECENT = 10

/** What was studied, and for the owner how the lessons are made. */
export function LogInspector({ view }: { view: ClassroomView }) {
  const { classroom, registry, logs } = view
  const { id, mode } = classroom
  const revision = registry?.revision
  const auth = useAuthState()
  useCloudAccount()
  // The store shows the agents' files to the owner only.
  const isAllowed = classroom.cloud?.role !== 'learner'
  const isReachable =
    isAllowed && (mode === 'cloud' ? hasSession(classroom) : mode !== 'google' || auth === 'connected')
  const [problems, setProblems] = useState<Problem[]>([])
  const [error, setError] = useState<unknown>()

  useEffect(() => {
    if (revision === undefined || !isReachable) return
    let current = true
    fetchLogs(id).then(
      (found) => {
        if (!current) return
        setProblems(found)
        setError(undefined)
      },
      (e: unknown) => current && setError(e),
    )
    return () => {
      current = false
    }
  }, [id, revision, isReachable])

  /** What to say about a file that is not on this device. */
  const absent = (filename: string) => {
    const problem = problems.find((p) => p.filename === filename)
    if (problem) return <FileProblem problem={problem} />
    if (error !== undefined) return <ErrorNote>{errorMessage(error)}</ErrorNote>
    return <p className="text-muted">Chưa có thông tin.</p>
  }
  const groups = new Map(
    practiceGroups(view.manifest, registry, view.banks, view.progress).map((g) => [g.slug, g.title]),
  )
  return (
    <section className="mt-8">
      <h2 className="title text-lg font-semibold">Nhật ký lớp học</h2>
      {mode === 'cloud' && (
        <p className="mt-1 text-sm text-muted">
          Bạn chỉ thấy tiến độ của mình. Chủ lớp xem được tiến độ của mọi thành viên.
        </p>
      )}
      <div className="mt-3 space-y-4">
        <Activity view={view} />
        {isAllowed && (
          <>
            <Log name="Bài đã soạn">
              {logs.ledger ? (
                <Facts
                  facts={[
                    ['Tuần', logs.ledger.covered_weeks.join(', ') || 'Chưa có'],
                    ['Bài học', logs.ledger.lessons_index.length],
                    ['Bài tập', logs.ledger.exercises_index.length],
                  ]}
                />
              ) : (
                absent('content_ledger.json')
              )}
            </Log>
            <Log name="Kiểm định chất lượng">
              {logs.qa ? (
                <Rows
                  empty="Chưa có lượt kiểm định nào."
                  rows={[...logs.qa.entries]
                    .sort((a, b) => Date.parse(b.audited_at) - Date.parse(a.audited_at))
                    .slice(0, RECENT)
                    .map((e) => ({
                      key: e.audit_id,
                      title: auditTitle(e, registry, groups),
                      // The note matters only when something was wrong.
                      detail: [timeAgo(e.audited_at), e.decision !== 'PASS' && e.verifier_note]
                        .filter(Boolean)
                        .join('. '),
                      value: `${e.total_score}/100`,
                      badge: decisions[e.decision],
                    }))}
                />
              ) : (
                absent('qa_audit_log.json')
              )}
            </Log>
            <Log name="Lịch soạn bài">
              {logs.pipeline ? (
                <>
                  {logs.pipeline.status !== 'active' && (
                    <p className="text-muted">{pipelineStatus[logs.pipeline.status]}</p>
                  )}
                  <Rows
                    empty="Chưa đặt lịch nào."
                    rows={logs.pipeline.scheduled_tasks.map((t) => ({
                      key: t.task_id,
                      title: taskTitle(t, classroom.title),
                      detail: taskTime(t),
                      value: t.enabled ? 'Đang bật' : 'Đang tắt',
                    }))}
                  />
                </>
              ) : (
                absent('pipeline_config.json')
              )}
            </Log>
          </>
        )}
      </div>
    </section>
  )
}

const decisions = {
  PASS: <Badge tone="good">Đạt</Badge>,
  REVISED_PASS: <Badge tone="accent">Đạt sau khi sửa</Badge>,
  REJECTED: <Badge tone="warn">Bị loại</Badge>,
}
const pipelineStatus = {
  pending_orchestration: 'Lịch chưa được thiết lập xong.',
  paused: 'Lịch đang tạm dừng.',
}

/** The learner's own latest lessons and exercises. */
function Activity({ view: { progress, registry } }: { view: ClassroomView }) {
  return (
    <Log name="Hoạt động gần đây" open>
      <h4 className="font-medium">Buổi học</h4>
      <Rows
        empty="Chưa học buổi nào."
        rows={[...progress.lesson_logs]
          .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
          .slice(0, RECENT)
          .map((log) => ({
            key: log.lesson_id,
            title: lessonTitle(registry, log.lesson_id),
            detail: `${timeAgo(log.completed_at ?? log.started_at)}, học ${Math.max(1, Math.round(log.time_spent_seconds / 60))} phút`,
            value: log.status === 'completed' ? 'Đã học' : 'Đang học',
          }))}
      />
      <h4 className="mt-4 font-medium">Bài tập</h4>
      <Rows
        empty="Chưa làm bài tập nào."
        rows={progress.exercise_attempts
          .slice(-RECENT)
          .reverse()
          .map((a) => ({
            key: a.attempt_id,
            title: [blockTypeLabels[a.block_type], a.concept_tags.map(tagLabel).join(', ')]
              .filter(Boolean)
              .join(': '),
            detail: timeAgo(a.attempted_at),
            value: `${Math.round(a.score_pct)}%`,
          }))}
      />
    </Log>
  )
}

function Log({ name, open, children }: { name: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="panel px-4 text-sm">
      <summary className="flex min-h-12 cursor-pointer items-center gap-2">
        <ChevronRight size={18} aria-hidden className="fold shrink-0 text-muted" />
        <h3 className="font-medium">{name}</h3>
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  )
}

function Facts({ facts }: { facts: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {facts.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

interface Row {
  key: string
  title: string
  detail: string
  value: string
  badge?: ReactNode
}

function Rows({ rows, empty }: { rows: Row[]; empty: string }) {
  if (!rows.length) return <p className="mt-1 text-muted">{empty}</p>
  return (
    <ul className="mt-1 divide-y divide-line">
      {rows.map(({ key, title, detail, value, badge }) => (
        <li key={key} className="flex items-start gap-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="break-words">{title}</p>
            {detail && <p className="break-words text-muted">{detail}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 tabular-nums">
            {value}
            {badge}
          </div>
        </li>
      ))}
    </ul>
  )
}
