import { ArrowLeft, ArrowRight, CheckCircle2, CircleDashed, Zap } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { BlockRenderer } from '../components/blocks/BlockRenderer'
import { Markdown } from '../components/Markdown'
import { Badge, Button, buttonClass } from '../components/ui'
import { PASS_PCT, type AttemptResult } from '../lib/grading/score'
import { meanScore } from '../lib/lessonProgress'
import { blockTypeLabels, tagLabel } from '../lib/messages'
import {
  exerciseTitle,
  pickSprint,
  practiceGroups,
  sessionPath,
  toBankAttempt,
  type PracticeItem,
} from '../lib/practice'
import { useProvideStudy } from '../lib/study'
import { useClassroom, type ClassroomView } from '../lib/useClassroom'
import { useStudyTime } from '../lib/useStudyTime'
import { recordAttempt, scheduleFlush } from '../services/drive/progressSync'

export function PracticeSessionPage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const view = useClassroom(id)
  if (view === undefined) return null
  if (view === null) return <Navigate replace to="/" />

  const all = practiceGroups(view.manifest, view.registry, view.banks, view.progress).flatMap(
    (g) => g.items,
  )
  const ids = params.getAll('ex')
  const queue = ids.flatMap((ex) => all.find((p) => p.item.exercise_id === ex) ?? [])
  const bankPath = `/classrooms/${id}/practice`
  return (
    <>
      <Link
        to={bankPath}
        className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={18} aria-hidden />
        Kho bài tập
      </Link>
      {queue.length > 0 ? (
        <Session key={ids.join()} view={view} queue={queue} all={all} bankPath={bankPath} />
      ) : (
        <p className="mt-6">Các bài này không còn trong kho bài tập.</p>
      )}
    </>
  )
}

function Session({
  view,
  queue,
  all,
  bankPath,
}: {
  view: ClassroomView
  queue: PracticeItem[]
  all: PracticeItem[]
  bankPath: string
}) {
  const { id } = view.classroom
  const navigate = useNavigate()
  const studyTime = useStudyTime()
  const lastMark = useRef(0)
  const [index, setIndex] = useState(0)
  /** Latest result of this run, by exercise. */
  const [results, setResults] = useState<Record<string, number>>({})
  const current = queue[index]
  const block = current?.item.block
  useProvideStudy(
    useMemo(
      () => ({ title: 'Luyện tập', objectives: [], blocks: block ? [block] : [] }),
      [block],
    ),
  )

  const attempted = (practice: PracticeItem, result: AttemptResult) => {
    const now = studyTime()
    void recordAttempt(id, toBankAttempt(practice, result, now - lastMark.current))
    lastMark.current = now
    scheduleFlush(id)
    setResults((r) => ({ ...r, [practice.item.exercise_id]: result.scorePct }))
  }
  const next = () => {
    setIndex(index + 1)
    document.querySelector('main')?.scrollTo(0, 0)
  }

  if (!current) {
    return (
      <Summary
        queue={queue}
        results={results}
        bankPath={bankPath}
        onAgain={() => void navigate(sessionPath(id, pickSprint(all)), { replace: true })}
      />
    )
  }
  const { item } = current
  const isDone = item.exercise_id in results
  const isLast = index === queue.length - 1
  return (
    <div className="mt-2 space-y-4">
      {queue.length > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <div
            role="progressbar"
            aria-label="Tiến độ lượt luyện"
            aria-valuenow={index}
            aria-valuemin={0}
            aria-valuemax={queue.length}
            className="h-2 flex-1 overflow-hidden rounded-full bg-line"
          >
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: `${((index + (isDone ? 1 : 0)) / queue.length) * 100}%` }}
            />
          </div>
          <span className="tabular-nums">
            Câu {index + 1}/{queue.length}
          </span>
        </div>
      )}
      <h1 className="sr-only">Luyện tập</h1>
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="accent">Độ khó {item.difficulty_level}/10</Badge>
        {item.concept_tags.map((tag) => (
          <Badge key={tag}>{tagLabel(tag)}</Badge>
        ))}
      </div>
      <BlockRenderer
        key={index}
        block={item.block}
        classroomContext={{
          classroomId: id,
          targetLang: view.manifest?.language.target_lang ?? 'en',
        }}
        previousScore={current.score}
        onAttempt={(result) => attempted(current, result)}
      />
      <Button variant={isDone ? 'primary' : 'secondary'} className="w-full md:w-auto" onClick={next}>
        {!isDone ? 'Bỏ qua' : isLast ? 'Xem kết quả' : 'Câu tiếp theo'}
        <ArrowRight size={16} aria-hidden />
      </Button>
    </div>
  )
}

function Summary({
  queue,
  results,
  bankPath,
  onAgain,
}: {
  queue: PracticeItem[]
  results: Record<string, number>
  bankPath: string
  onAgain: () => void
}) {
  const mean = meanScore(Object.values(results))
  return (
    <section className="mt-4 space-y-5">
      <div role="status" className="rounded-2xl bg-soft p-5">
        <h1 className="text-xl font-bold">Xong lượt luyện</h1>
        <p className="mt-1">
          {mean === null
            ? 'Bạn chưa làm câu nào.'
            : `Làm ${Object.keys(results).length}/${queue.length} câu, trung bình ${mean}%.`}
        </p>
      </div>
      <ul className="space-y-2">
        {queue.map(({ item }) => {
          const score = results[item.exercise_id]
          const passed = score !== undefined && score >= PASS_PCT
          const Icon = passed ? CheckCircle2 : CircleDashed
          return (
            <li
              key={item.exercise_id}
              className="flex items-start gap-3 rounded-lg border border-line bg-card p-3 text-sm"
            >
              <Icon
                size={18}
                aria-hidden
                className={`mt-0.5 shrink-0 ${passed ? 'text-good-ink' : 'text-muted'}`}
              />
              <span className="line-clamp-2 min-w-0 flex-1 break-words">
                <Markdown inline>
                  {exerciseTitle(item.block) ?? blockTypeLabels[item.block.block_type]}
                </Markdown>
              </span>
              <span className="tabular-nums">{score === undefined ? 'Bỏ qua' : `${score}%`}</span>
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onAgain}>
          <Zap size={16} aria-hidden />
          Luyện lượt mới
        </Button>
        <Link to={bankPath} className={buttonClass('secondary')}>
          Về kho bài tập
        </Link>
      </div>
    </section>
  )
}
