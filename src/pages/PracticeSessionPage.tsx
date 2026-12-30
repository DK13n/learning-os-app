import { ArrowLeft, ArrowRight, CheckCircle2, CircleDashed, RotateCcw, Shuffle } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { Hero } from '../components/Art'
import { BlockRenderer } from '../components/blocks/BlockRenderer'
import { Markdown } from '../components/Markdown'
import { Badge, Button, buttonClass } from '../components/ui'
import { PASS_PCT, type AttemptResult } from '../lib/grading/score'
import { meanScore } from '../lib/lessonProgress'
import { blockTypeLabels, tagLabel } from '../lib/messages'
import {
  exerciseTitle,
  pickRandom,
  practiceGroups,
  randomChoice,
  sessionPath,
  toBankAttempt,
  type PracticeItem,
} from '../lib/practice'
import { useProvideStudy } from '../lib/study'
import { useClassroom, type ClassroomView } from '../lib/useClassroom'
import { playSound } from '../lib/sound'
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
  const from = params.get('from') ?? ''
  const origin = new URLSearchParams(from)
  const bankPath = `/classrooms/${id}/practice${from && `?${from}`}`
  const round = Number(params.get('round'))
  /** Numbered, so that the same exercises again still start a new round. */
  const nextRound = (next: string[]) => `${sessionPath(id, next, from)}&round=${round + 1}`
  const backLabel = origin.has('set') ? 'Về bộ đề' : 'Về trang luyện tập'
  return (
    <>
      <Link
        to={bankPath}
        className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={18} aria-hidden />
        {backLabel}
      </Link>
      {queue.length > 0 ? (
        <Session
          key={`${round}/${ids.join()}`}
          view={view}
          queue={queue}
          summary={(results) => (
            <Summary
              queue={queue}
              results={results}
              bankPath={bankPath}
              backLabel={backLabel}
              // Whatever is still below the pass mark, or was skipped.
              retryPath={nextRound}
              nextRandom={() => {
                if (!origin.has('size')) return undefined
                const { items, size } = randomChoice(origin, all)
                return nextRound(pickRandom(items, size))
              }}
            />
          )}
        />
      ) : (
        <p className="mt-6">Các bài này không còn trong kho bài tập.</p>
      )}
    </>
  )
}

function Session({
  view,
  queue,
  summary,
}: {
  view: ClassroomView
  queue: PracticeItem[]
  summary: (results: Record<string, number>) => ReactNode
}) {
  const { id } = view.classroom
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
    if (index === queue.length - 1 && Object.keys(results).length) playSound('complete')
    setIndex(index + 1)
    document.querySelector('main')?.scrollTo(0, 0)
  }

  if (!current) return summary(results)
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
            className="bar flex-1"
          >
            <div
              className="bar-fill"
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
  backLabel,
  retryPath,
  nextRandom,
}: {
  queue: PracticeItem[]
  results: Record<string, number>
  bankPath: string
  backLabel: string
  retryPath: (exerciseIds: string[]) => string
  /** A new draw, when this round was a random one. */
  nextRandom: () => string | undefined
}) {
  const mean = meanScore(Object.values(results))
  const left = queue
    .map((p) => p.item.exercise_id)
    .filter((id) => (results[id] ?? 0) < PASS_PCT)
  // Drawn once, or the link would change with every render.
  const [randomPath] = useState(nextRandom)
  return (
    <section className="mt-4 space-y-5">
      <Hero role="status" className="rounded-2xl p-5 md:p-6">
        <h1 className="text-2xl font-bold">Xong lượt luyện</h1>
        <p className="mt-1">
          {mean === null
            ? 'Bạn chưa làm câu nào.'
            : `Làm ${Object.keys(results).length}/${queue.length} câu, đạt ${queue.length - left.length}, trung bình ${mean}%.`}
        </p>
      </Hero>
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
        {left.length > 0 && (
          <Link to={retryPath(left)} replace className={buttonClass()}>
            <RotateCcw size={16} aria-hidden />
            Làm lại {left.length} câu chưa đạt
          </Link>
        )}
        {randomPath && (
          <Link
            to={randomPath}
            replace
            className={buttonClass(left.length ? 'secondary' : 'primary')}
          >
            <Shuffle size={16} aria-hidden />
            Lượt ngẫu nhiên mới
          </Link>
        )}
        <Link
          to={bankPath}
          className={buttonClass(left.length || randomPath ? 'secondary' : 'primary')}
        >
          {backLabel}
        </Link>
      </div>
    </section>
  )
}
