import { useEffect, useState, type ReactNode } from 'react'
import { blockTypeLabels, errorMessage, formatDateTime, tagLabel, weekdayLabel } from '../lib/messages'
import { useAuthState } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import type { FileProblem } from '../services/cache/db'
import { useCloudAccount } from '../services/cloud/account'
import { hasSession, syncsProgress } from '../services/drive/progressSync'
import { fetchLogs } from '../services/drive/classroomSync'
import { Badge, ErrorNote } from './ui'

const RECENT = 10

/** Read-only look at the files in 04_Logs. */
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
  const [problems, setProblems] = useState<FileProblem[]>([])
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
    if (problem) {
      return (
        <ErrorNote>
          {problem.issues.map((issue, i) => (
            <p key={i}>
              {issue.path && <code>{issue.path}: </code>}
              {issue.message}
            </p>
          ))}
        </ErrorNote>
      )
    }
    if (error !== undefined) return <ErrorNote>{errorMessage(error)}</ErrorNote>
    return <p className="text-muted">Chưa tải file này.</p>
  }
  return (
    <section className="mt-6">
      <h2 className="font-semibold">Nhật ký lớp học</h2>
      <p className="mt-1 text-sm text-muted">
        {mode === 'cloud'
          ? 'Ứng dụng chỉ hiện tiến độ của bạn. Chủ lớp xem được tiến độ của mọi thành viên.'
          : classroom.planned
            ? 'Các file trong thư mục 04_Logs.'
            : 'Các file trong thư mục 04_Logs. Ứng dụng chỉ ghi vào learner_progress.json và chỉ hiện phần của bạn.'}
      </p>
      <div className="mt-3 space-y-3">
        <ProgressLog view={view} />
        {isAllowed && (
          <>
            <LogFile name="Kiểm định chất lượng" filename="qa_audit_log.json">
              {logs.qa ? (
                <Rows
                  empty="Chưa có lượt kiểm định nào."
                  rows={[...logs.qa.entries]
                    .sort((a, b) => Date.parse(b.audited_at) - Date.parse(a.audited_at))
                    .slice(0, RECENT)
                    .map((e) => ({
                      key: e.audit_id,
                      title: e.target_id,
                      detail: [formatDateTime(e.audited_at), e.verifier_note].filter(Boolean).join('. '),
                      value: `${e.total_score}/100`,
                      badge: decisions[e.decision],
                    }))}
                />
              ) : (
                absent('qa_audit_log.json')
              )}
            </LogFile>
            <LogFile name="Nội dung đã soạn" filename="content_ledger.json">
              {logs.ledger ? (
                <Facts
                  facts={[
                    ['Tuần đã soạn', logs.ledger.covered_weeks.join(', ') || 'Chưa có'],
                    ['Bài học', logs.ledger.lessons_index.length],
                    ['Bài tập', logs.ledger.exercises_index.length],
                    ['Cập nhật', formatDateTime(logs.ledger.updated_at)],
                  ]}
                />
              ) : (
                absent('content_ledger.json')
              )}
            </LogFile>
            <LogFile name="Lịch soạn bài của Gemini" filename="pipeline_config.json">
              {logs.pipeline ? (
                <>
                  <Facts
                    facts={[
                      ['Trạng thái', pipelineStatus[logs.pipeline.status]],
                      ['Cập nhật', formatDateTime(logs.pipeline.updated_at)],
                    ]}
                  />
                  <Rows
                    empty="Chưa có lịch chạy nào."
                    rows={logs.pipeline.scheduled_tasks.map((t) => ({
                      key: t.task_id,
                      title: t.name,
                      detail: [t.cadence, t.days?.map(weekdayLabel).join(', ')].filter(Boolean).join(', '),
                      value: t.enabled ? 'Đang bật' : 'Đang tắt',
                    }))}
                  />
                </>
              ) : (
                absent('pipeline_config.json')
              )}
            </LogFile>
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
  pending_orchestration: 'Chờ thiết lập',
  active: 'Đang chạy',
  paused: 'Tạm dừng',
}

function ProgressLog({ view }: { view: ClassroomView }) {
  const { classroom, progress, registry, unsent } = view
  const titles = new Map(
    registry?.weeks.flatMap((w) => w.lessons).map((l) => [l.lesson_id, l.title]),
  )
  const isSynced = syncsProgress(classroom)
  return (
    <LogFile name="Tiến độ của bạn" filename="learner_progress.json" open>
      <Facts
        facts={
          isSynced
            ? [
                [
                  classroom.mode === 'cloud' ? 'Đồng bộ với kho online' : 'Đồng bộ với Drive',
                  classroom.progressSyncedAt
                    ? formatDateTime(classroom.progressSyncedAt)
                    : 'Chưa lần nào',
                ],
                ['Chờ gửi', unsent ? `${unsent} thay đổi` : 'Không có'],
                ['Phiên bản', progress.revision],
              ]
            : [['Nơi lưu', 'Chỉ trên máy này']]
        }
      />
      <h4 className="mt-4 font-medium">Buổi học</h4>
      <Rows
        empty="Chưa học buổi nào."
        rows={[...progress.lesson_logs]
          .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
          .slice(0, RECENT)
          .map((log) => ({
            key: log.lesson_id,
            title: titles.get(log.lesson_id) ?? log.lesson_id,
            detail: [
              formatDateTime(log.completed_at ?? log.started_at),
              `${Math.max(1, Math.round(log.time_spent_seconds / 60))} phút`,
              log.confidence_rating && `tự tin ${log.confidence_rating}/5`,
            ]
              .filter(Boolean)
              .join(', '),
            value: log.status === 'completed' ? 'Đã học' : 'Đang học',
          }))}
      />
      <h4 className="mt-4 font-medium">Lượt làm bài gần đây</h4>
      <Rows
        empty="Chưa làm bài tập nào."
        rows={progress.exercise_attempts
          .slice(-RECENT)
          .reverse()
          .map((a) => ({
            key: a.attempt_id,
            title: `${blockTypeLabels[a.block_type]}: ${a.concept_tags.map(tagLabel).join(', ')}`,
            detail: formatDateTime(a.attempted_at),
            value: `${Math.round(a.score_pct)}%`,
          }))}
      />
    </LogFile>
  )
}

function LogFile({
  name,
  filename,
  open,
  children,
}: {
  name: string
  filename: string
  open?: boolean
  children: ReactNode
}) {
  return (
    <details open={open} className="rounded-2xl border border-line bg-card px-4 text-sm">
      <summary className="min-h-11 cursor-pointer py-3">
        <h3 className="inline font-medium">{name}</h3>{' '}
        <span className="break-all text-muted">{filename}</span>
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
            <p className="break-words text-muted">{detail}</p>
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
