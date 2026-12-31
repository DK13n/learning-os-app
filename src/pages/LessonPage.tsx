import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, BadgeCheck, CheckCircle2, Clock, NotebookPen, Star } from 'lucide-react'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { BlockRenderer } from '../components/blocks/BlockRenderer'
import { FeedbackForm } from '../components/cloud/FeedbackForm'
import type { ClassroomContext } from '../components/blocks/types'
import { FileProblem } from '../components/FileProblem'
import { BarFill } from '../components/Effects'
import { Badge, Button, buttonClass, ErrorNote } from '../components/ui'
import type { AttemptResult } from '../lib/grading/score'
import {
  isInteractive,
  latestScores,
  lessonExercises,
  meanScore,
  toLessonAttempt,
} from '../lib/lessonProgress'
import { errorMessage } from '../lib/messages'
import { useOpenTool } from '../lib/panels'
import { useProvideStudy } from '../lib/study'
import { playSound } from '../lib/sound'
import { runSync } from '../lib/sync'
import { rememberClassroom, useClassroom, type ClassroomView } from '../lib/useClassroom'
import { useStudyTime } from '../lib/useStudyTime'
import type { Block, Lesson, LessonLog } from '../schemas'
import { countNotes } from '../services/cache/notes'
import { prefetchWeek } from '../services/drive/classroomSync'
import { recordAttempt, recordLessonLog, scheduleFlush } from '../services/drive/progressSync'
import { takesFeedback } from '../services/feedback'

const sectionTypes: Record<string, string> = {
  warmup: 'Khởi động',
  concept: 'Kiến thức',
  worked_example: 'Ví dụ mẫu',
  guided_practice: 'Luyện tập có hướng dẫn',
  summary: 'Tổng kết',
}

export function LessonPage() {
  const { id = '', lessonId = '' } = useParams()
  const view = useClassroom(id)
  if (view === undefined) return null
  if (view === null) return <Navigate replace to="/" />
  const lesson = view.lessons.find((l) => l.lesson_id === lessonId)
  return (
    <>
      <Link
        to={`/classrooms/${id}/roadmap${lesson ? `?week=${lesson.week_number}` : ''}`}
        className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={18} aria-hidden />
        {view.classroom.title}
      </Link>
      {lesson ? (
        <LessonView key={lessonId} view={view} lesson={lesson} />
      ) : (
        <MissingLesson key={lessonId} view={view} lessonId={lessonId} />
      )}
    </>
  )
}

/** The lesson is not on this device yet: fetch it, then the live query shows it. */
function MissingLesson({ view, lessonId }: { view: ClassroomView; lessonId: string }) {
  const { id, problems } = view.classroom
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>()
  const week = view.registry?.weeks.find((w) => w.lessons.some((l) => l.lesson_id === lessonId))
  const weekNumber = week?.week_number

  useEffect(() => {
    let current = true
    const load = weekNumber === undefined ? runSync(id) : prefetchWeek(id, weekNumber)
    load
      .catch((e: unknown) => current && setError(e))
      .finally(() => current && setLoading(false))
    return () => {
      current = false
    }
  }, [id, weekNumber])

  const problem = problems.find((p) => p.filename === `${lessonId}_lesson.json`)
  if (loading) return <p className="mt-6 text-muted">Đang tải bài học.</p>
  return (
    <div className="mt-6 space-y-3">
      <p>Chưa mở được bài học này.</p>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      {problem && <FileProblem problem={problem} />}
    </div>
  )
}

function LessonView({ view, lesson }: { view: ClassroomView; lesson: Lesson }) {
  const { classroom, progress, manifest } = view
  const { lesson_id: lessonId } = lesson
  const studyTime = useStudyTime()
  const openTool = useOpenTool()
  const notes = useLiveQuery(() => countNotes(classroom.id), [classroom.id])?.get(lessonId) ?? 0
  const lastMark = useRef(0)
  const log = progress.lesson_logs.find((l) => l.lesson_id === lessonId)
  /** What was stored when the page opened; this visit is added on top of it. */
  const [opened] = useState(() => ({
    at: new Date().toISOString(),
    seconds: log?.time_spent_seconds ?? 0,
  }))
  const scores = latestScores(progress, lessonId)
  const exercises = lessonExercises(lesson)
  const done = exercises.filter((e) => scores.has(e.block_id)).length
  const context: ClassroomContext = {
    classroomId: classroom.id,
    targetLang: manifest?.language.target_lang ?? 'en',
  }

  useProvideStudy(
    useMemo(
      () => ({
        title: lesson.title,
        objectives: lesson.learning_objectives,
        blocks: [...lesson.sections.flatMap((s) => s.blocks), ...lesson.inline_exercises],
      }),
      [lesson],
    ),
  )

  const logEntry = (extra: Partial<LessonLog>): LessonLog => ({
    lesson_id: lessonId,
    week_number: lesson.week_number,
    status: 'in_progress',
    started_at: opened.at,
    time_spent_seconds: opened.seconds + studyTime(),
    ...extra,
  })
  const saveVisit = useEffectEvent(() => {
    if (studyTime() < 10) return
    void recordLessonLog(classroom.id, logEntry({}))
    scheduleFlush(classroom.id)
  })
  useEffect(() => {
    rememberClassroom(classroom.id)
    return () => saveVisit()
  }, [classroom.id])

  const attempted = (block: Block, result: AttemptResult) => {
    if (!isInteractive(block)) return
    const now = studyTime()
    const attempt = toLessonAttempt(lesson, block, result, now - lastMark.current)
    lastMark.current = now
    void recordAttempt(classroom.id, attempt)
    scheduleFlush(classroom.id)
  }
  const complete = async (confidence: number) => {
    playSound('complete')
    const mean = meanScore(
      exercises.flatMap((e) => (scores.has(e.block_id) ? [scores.get(e.block_id)!] : [])),
    )
    await recordLessonLog(
      classroom.id,
      logEntry({
        status: 'completed',
        completed_at: new Date().toISOString(),
        inline_accuracy_pct: mean,
        confidence_rating: confidence,
      }),
    )
    scheduleFlush(classroom.id, 0)
  }

  const renderBlock = (block: Block, i: number) => (
    <BlockRenderer
      key={`${block.block_id}-${i}`}
      block={block}
      classroomContext={context}
      previousScore={scores.get(block.block_id)}
      onAttempt={(result) => attempted(block, result)}
    />
  )
  return (
    <article>
      {exercises.length > 0 && (
        <div className="sticky top-0 z-20 -mx-4 border-b border-line bg-page px-4 py-2">
          <div className="flex items-center gap-3 text-sm">
            <div
              role="progressbar"
              aria-label="Bài tập đã làm"
              aria-valuenow={done}
              aria-valuemin={0}
              aria-valuemax={exercises.length}
              className="bar flex-1"
            >
              <BarFill percent={(done / exercises.length) * 100} />
            </div>
            <span className="tabular-nums">
              {done}/{exercises.length} bài tập
            </span>
          </div>
        </div>
      )}

      <header className="mt-6 space-y-3">
        <h1 className="text-2xl font-bold break-words">{lesson.title}</h1>
        {lesson.subtitle && <p className="text-muted">{lesson.subtitle}</p>}
        <div className="flex flex-wrap gap-1.5">
          <Badge>
            <Clock size={12} aria-hidden /> {lesson.estimated_minutes} phút
          </Badge>
          <Badge tone="accent">Độ khó {lesson.difficulty_level}/10</Badge>
          <Badge tone="good">
            <BadgeCheck size={12} aria-hidden /> Đã kiểm định
          </Badge>
          {log?.status === 'completed' && (
            <Badge tone="good">
              <CheckCircle2 size={12} aria-hidden /> Đã học
            </Badge>
          )}
        </div>
        <Button variant="secondary" onClick={() => openTool('notes')}>
          <NotebookPen size={16} aria-hidden />
          {notes ? `Sổ tay (${notes} ghi chú)` : 'Ghi vào sổ tay'}
        </Button>
        {lesson.learning_objectives.length > 0 && (
          <div className="rounded-2xl bg-soft p-4 text-sm">
            <h2 className="font-semibold">Sau bài này bạn sẽ</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {lesson.learning_objectives.map((objective) => (
                <li key={objective}>{objective}</li>
              ))}
            </ul>
          </div>
        )}
      </header>

      {lesson.sections.map((section) => (
        <section key={section.section_id} className="mt-10 space-y-5">
          <div>
            <p className="text-sm text-muted">{sectionTypes[section.section_type]}</p>
            <h2 className="title text-xl font-semibold break-words">{section.title}</h2>
          </div>
          {section.blocks.map(renderBlock)}
        </section>
      ))}

      {lesson.inline_exercises.length > 0 && (
        <section className="mt-10 space-y-5">
          <h2 className="title text-xl font-semibold">Bài tập</h2>
          {lesson.inline_exercises.map(renderBlock)}
        </section>
      )}

      {lesson.references.length > 0 && <References references={lesson.references} />}
      <CompleteLesson
        log={log}
        skipped={exercises.length - done}
        backTo={`/classrooms/${classroom.id}/roadmap?week=${lesson.week_number}`}
        isOnline={classroom.mode === 'cloud'}
        onComplete={complete}
      />
      {takesFeedback(classroom) && (
        <details className="mt-6 panel px-5">
          <summary className="min-h-11 cursor-pointer py-3 font-medium">Góp ý về bài này</summary>
          <div className="pb-5">
            <FeedbackForm classroom={classroom} lessonId={lessonId} />
          </div>
        </details>
      )}
    </article>
  )
}

function References({ references }: { references: Lesson['references'] }) {
  return (
    <details className="mt-10 panel px-4">
      <summary className="min-h-11 cursor-pointer py-3 font-medium">
        Nguồn tham khảo ({references.length})
      </summary>
      <ul className="space-y-3 pb-4 text-sm">
        {references.map((ref, i) => (
          <li key={i}>
            {ref.url && /^https?:\/\//i.test(ref.url) ? (
              <a
                href={ref.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-ink underline"
              >
                {ref.title}
              </a>
            ) : (
              <span className="font-medium">{ref.title}</span>
            )}
            {ref.source && <span className="block text-muted">{ref.source}</span>}
            {ref.note && <span className="block text-muted">{ref.note}</span>}
          </li>
        ))}
      </ul>
    </details>
  )
}

const confidenceLabels = ['Chưa hiểu', 'Còn mơ hồ', 'Tạm ổn', 'Khá chắc', 'Rất chắc']

function CompleteLesson({
  log,
  skipped,
  backTo,
  isOnline,
  onComplete,
}: {
  log?: LessonLog
  skipped: number
  backTo: string
  /** A class of the online store, which always takes results. */
  isOnline: boolean
  onComplete: (confidence: number) => Promise<void>
}) {
  const [confidence, setConfidence] = useState(log?.confidence_rating ?? 0)
  const [saved, setSaved] = useState(false)
  if (saved) {
    return (
      <section role="status" className="mt-10 rounded-2xl bg-good-soft p-5">
        <h2 className="font-semibold text-good-ink">Đã hoàn thành buổi học</h2>
        <p className="mt-1 text-sm">
          {isOnline
            ? 'Kết quả đã được lưu trên máy và tự gửi khi có mạng.'
            : 'Kết quả đã được lưu trên máy và sẽ tự đồng bộ nếu lớp cho phép.'}
        </p>
        <Link to={backTo} className={`mt-4 ${buttonClass()}`}>
          Về lộ trình
        </Link>
      </section>
    )
  }
  return (
    <section className="mt-10 panel p-5">
      <fieldset>
        <legend className="font-semibold">Bạn nắm bài này chắc đến đâu?</legend>
        <div className="mt-3 flex gap-1">
          {confidenceLabels.map((label, i) => (
            <label
              key={label}
              title={label}
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-lg hover:bg-soft has-focus-visible:outline-2 has-focus-visible:outline-accent"
            >
              <input
                type="radio"
                name="confidence"
                className="sr-only"
                aria-label={`${i + 1}: ${label}`}
                checked={confidence === i + 1}
                onChange={() => setConfidence(i + 1)}
              />
              <Star
                size={26}
                aria-hidden
                className={i < confidence ? 'fill-amber-400 text-amber-500' : 'text-muted'}
              />
            </label>
          ))}
        </div>
        <p className="mt-1 min-h-5 text-sm text-muted">{confidenceLabels[confidence - 1]}</p>
      </fieldset>
      {skipped > 0 && (
        <p className="mt-2 text-sm text-muted">Còn {skipped} bài tập chưa làm. Bạn vẫn có thể hoàn thành buổi học.</p>
      )}
      <Button
        className="mt-4"
        disabled={!confidence}
        onClick={() => void onComplete(confidence).then(() => setSaved(true))}
      >
        {log?.status === 'completed' ? 'Cập nhật kết quả' : 'Hoàn thành buổi học'}
      </Button>
    </section>
  )
}
