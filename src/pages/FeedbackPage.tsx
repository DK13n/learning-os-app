import { useParams, Navigate } from 'react-router'
import { FeedbackForm } from '../components/cloud/FeedbackForm'
import { ClassroomHeader, useOpenClassroom } from '../components/ClassroomHeader'
import { Badge, Button, ErrorNote } from '../components/ui'
import { errorMessage, timeAgo } from '../lib/messages'
import { useAction, useRemote } from '../lib/useRemote'
import type { ClassroomView } from '../lib/useClassroom'
import type { Classroom } from '../services/cache/db'
import { categoryLabels, reviewFeedback, type Feedback } from '../services/cloud/classes'
import {
  listFeedback,
  listGuidelines,
  ownsClass,
  switchGuideline,
  takesFeedback,
} from '../services/feedback'

const states: Record<Feedback['state'], { text: string; tone?: 'accent' | 'good' | 'warn' }> = {
  pending: { text: 'Chờ duyệt', tone: 'warn' },
  approved: { text: 'Đã duyệt, chờ Gemini xem', tone: 'accent' },
  applied: { text: 'Đã áp dụng', tone: 'good' },
  fixing: { text: 'Đang sửa bài', tone: 'accent' },
  not_selected: { text: 'Không được chọn' },
}

export function FeedbackPage() {
  const { id = '' } = useParams()
  const view = useOpenClassroom(id)
  if (view === undefined) return null
  if (!view || !takesFeedback(view.classroom)) return <Navigate replace to="/" />
  return <FeedbackView key={id} view={view} />
}

function FeedbackView({ view }: { view: ClassroomView }) {
  const { classroom } = view
  const { data: items, error, reload } = useRemote(() => listFeedback(classroom), classroom.id)
  const isOwner = ownsClass(classroom)
  const pending = items?.filter((item) => item.review_status === 'pending') ?? []
  const others = items?.filter((item) => item.review_status !== 'pending') ?? []
  const titleOf = (lessonId: string | null) =>
    lessonId
      ? (view.registry?.weeks.flatMap((w) => w.lessons).find((l) => l.lesson_id === lessonId)
          ?.title ?? lessonId)
      : 'Cả lớp'

  return (
    <>
      <ClassroomHeader view={view} title="Góp ý" />
      <div className="mt-8 max-w-2xl space-y-10">
        {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
        {isOwner && pending.length > 0 && (
          <Review classroom={classroom} items={pending} titleOf={titleOf} onDone={reload} />
        )}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">Góp ý về cả lớp</h2>
          <p className="text-sm text-muted">Để góp ý về một bài, hãy mở cuối bài học đó.</p>
          <FeedbackForm classroom={classroom} onSent={() => void reload()} />
        </section>
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">{isOwner ? 'Đã xử lý' : 'Góp ý của bạn'}</h2>
          {items && !others.length && <p className="text-sm text-muted">Chưa có góp ý nào.</p>}
          <ul className="space-y-3">
            {others.map((item) => (
              <Item key={item.feedback_id} item={item} title={titleOf(item.lesson_id)} />
            ))}
          </ul>
        </section>
        {isOwner && <Guidelines classroom={classroom} />}
      </div>
    </>
  )
}

function Item({ item, title, children }: { item: Feedback; title: string; children?: React.ReactNode }) {
  const { text, tone } = states[item.state]
  return (
    <li className="space-y-2 rounded-2xl border border-line bg-card p-4 text-sm break-words">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{title}</p>
        <Badge tone={tone}>{text}</Badge>
      </div>
      <p>{item.categories.map((category) => categoryLabels[category]).join(', ')}</p>
      {item.comment && <p className="whitespace-pre-wrap">{item.comment}</p>}
      <p className="text-muted">
        {item.sender && `${item.sender.name ?? item.sender.email}, `}
        {timeAgo(item.submitted_at)}
      </p>
      {item.reason && <p className="text-muted">Lý do của Gemini: {item.reason}</p>}
      {children}
    </li>
  )
}

function Review({
  classroom,
  items,
  titleOf,
  onDone,
}: {
  classroom: Classroom
  items: Feedback[]
  titleOf: (lessonId: string | null) => string
  onDone: () => Promise<void>
}) {
  const { busy, error, run } = useAction()
  const review = (list: Feedback[], status: 'approved' | 'rejected') =>
    run(async () => {
      await reviewFeedback(
        classroom,
        list.map((item) => item.feedback_id),
        status,
      )
      await onDone()
    })
  const counts = Object.entries(categoryLabels).flatMap(([category, label]) => {
    const count = items.filter((item) => item.categories.some((c) => c === category)).length
    return count ? `${label}: ${count}` : []
  })
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Chờ bạn duyệt ({items.length})</h2>
        {items.length > 1 && (
          <Button variant="secondary" disabled={busy} onClick={() => void review(items, 'approved')}>
            Duyệt tất cả
          </Button>
        )}
      </div>
      <p className="text-sm text-muted">{counts.join(' · ')}</p>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      <ul className="space-y-3">
        {items.map((item) => (
          <Item key={item.feedback_id} item={item} title={titleOf(item.lesson_id)}>
            <div className="flex gap-2">
              <Button disabled={busy} onClick={() => void review([item], 'approved')}>
                Duyệt
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void review([item], 'rejected')}
              >
                Từ chối
              </Button>
            </div>
          </Item>
        ))}
      </ul>
    </section>
  )
}

function Guidelines({ classroom }: { classroom: Classroom }) {
  const { data, error: missing, reload } = useRemote(() => listGuidelines(classroom), classroom.id)
  const { busy, error: failed, run } = useAction()
  const error = failed ?? missing
  const active = data?.filter((g) => g.status === 'active') ?? []
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Định hướng Gemini rút ra</h2>
        <p className="mt-1 text-sm text-muted">
          Áp dụng cho các bài soạn sau. Tắt mục bạn không muốn Gemini theo.
        </p>
      </div>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      {data && !active.length && <p className="text-sm text-muted">Chưa có định hướng nào.</p>}
      <ul className="space-y-3">
        {active.map((g) => (
          <li
            key={g.guideline_id}
            className="flex items-start justify-between gap-3 rounded-2xl border border-line bg-card p-4 text-sm"
          >
            <div className="min-w-0 space-y-1 break-words">
              <p className={g.enabled ? '' : 'text-muted line-through'}>{g.rule}</p>
              <p className="text-muted">{g.rationale}</p>
            </div>
            <Button
              variant="secondary"
              className="shrink-0"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await switchGuideline(classroom, g.guideline_id, !g.enabled)
                  await reload()
                })
              }
            >
              {g.enabled ? 'Tắt' : 'Bật lại'}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
