import { useEffect, useState, type ReactNode } from 'react'
import { calendarWeeks } from '../lib/dashboard'
import { celebrated } from '../lib/effects'
import { DAILY_GOAL, dayNumber } from '../services/drive/progressMerge'
import { useLook, type Look } from '../lib/look'
import type { ClassroomView } from '../lib/useClassroom'

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

/** Studying fills in the piece of that day, so a full week completes the row. */
const pieces: Record<Look, ReactNode[]> = {
  // Seven building blocks.
  shapes: [
    <circle key={0} cx={24} cy={24} r={20} />,
    <rect key={1} x={5} y={5} width={38} height={38} rx={3} />,
    <path key={2} d="M24 4l21 39H3z" />,
    <path key={3} d="M4 44V4a40 40 0 0 1 40 40z" />,
    <path key={4} d="M24 2l22 22-22 22L2 24z" />,
    <path key={5} d="M3 35a21 21 0 0 1 42 0v7H3z" />,
    <path key={6} d="M24 3l6 13 14 2-10 10 3 15-13-7-13 7 3-15L4 18l14-2z" />,
  ],
  // Stickers: sun, leaf, cloud, heart, lightning, flower, star.
  notebook: [
    <path key={0} d="M24 12a12 12 0 1 1-.1 0zM24 3v4M24 41v4M3 24h4M41 24h4M9 9l3 3M36 36l3 3M39 9l-3 3M12 36l-3 3" />,
    <path key={1} d="M8 41Q4 10 42 6Q44 40 14 36M8 41L30 18" />,
    <path key={2} d="M13 37a9 9 0 0 1-1-18a13 13 0 0 1 25 1a9 9 0 0 1-1 17z" />,
    <path key={3} d="M24 42C4 28 5 10 15 9q7 0 9 8q2-8 9-8c10 1 11 19-9 33z" />,
    <path key={4} d="M28 3L9 27h12l-4 18 22-26H26z" />,
    <path key={5} d="M24 14a7.5 7.5 0 1 1 10 10a7.5 7.5 0 1 1-10 10a7.5 7.5 0 1 1-10-10a7.5 7.5 0 1 1 10-10zM24 20a4 4 0 1 0 .1 0z" />,
    <path key={6} d="M24 4l6 13 14 2-10 9 3 15-13-7-13 7 3-15L4 19l14-2z" />,
  ],
  // A climb: every day is a higher peak.
  contour: [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const top = 24 - day * 3
    return <path key={day} d={`M2 45L${17 + (day % 3) * 3} ${top}l${7 + (day % 2) * 3} 9 5-4L46 45z`} />
  }),
}

const fills = ['#ffc24b', '#ff7f6b', '#8fb8ff', '#3cc4a4', '#ff9ec2', '#ffc24b', '#ff7f6b']

/** Today's piece moves into place the first time it is seen filled in. */
function TodayPiece({ classId, today, ...piece }: { classId: string; today: number; day: number; isDone: boolean }) {
  const [last] = useState(() => celebrated.get()[classId])
  const isNew = piece.isDone && last !== today
  useEffect(() => {
    if (isNew) celebrated.update({ [classId]: today })
  }, [isNew, classId, today])
  return <DayPiece {...piece} isNew={isNew} />
}

function DayPiece({ day, isDone, isNew = false }: { day: number; isDone: boolean; isNew?: boolean }) {
  const look = useLook()
  const fill = look === 'contour' ? 'var(--color-progress)' : fills[day]
  return (
    <svg viewBox="-2 -2 52 52" aria-hidden className={`size-9 overflow-visible sm:size-11 ${isNew ? 'piece-new' : ''}`}>
      <g
        className={isDone ? 'text-ink' : 'text-muted'}
        fill={isDone ? fill : 'var(--color-soft)'}
        stroke="currentColor"
        strokeWidth={look === 'shapes' ? (isDone ? 0 : 2) : 2}
        strokeOpacity={isDone ? 0.85 : 0.55}
        strokeDasharray={isDone ? undefined : '4 4'}
        strokeLinejoin="round"
        strokeLinecap="round"
        transform={look === 'notebook' ? `rotate(${(day % 3) * 6 - 6} 24 24)` : undefined}
      >
        {pieces[look][day]}
      </g>
      {isDone && look === 'shapes' && (
        <path className="piece-tick" pathLength={1} d="M16 27l6 6 11-13" fill="none" stroke="#1b2050" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      )}
      {isDone && look === 'contour' && (
        // A flag on the summit.
        <g className="piece-flag" transform={`translate(${17 + (day % 3) * 3} ${24 - day * 3})`}>
          <path d="M0 1v-14l11 4-11 4" fill="#ffb066" stroke="#e8893a" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        </g>
      )}
    </svg>
  )
}

const flames: Record<Look, ReactNode> = {
  shapes: (
    <>
      <path d="M8 40a24 24 0 0 0 48 0V12L40 28 32 4 20 26 8 18z" fill="#ff7f6b" />
      <path d="M32 64a24 24 0 0 0 24-24V12L40 28 32 4z" fill="#0b0d2e" fillOpacity={0.16} />
      <path d="M18 46a14 14 0 0 0 28 0L32 26z" fill="#ffc24b" />
      <circle cx={32} cy={48} r={6} fill="#fff" />
    </>
  ),
  notebook: (
    <g stroke="#8a4a10" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round">
      <path d="M32 4c4 12 22 18 21 37c-1 14-11 20-21 20s-21-7-21-20c0-9 6-13 9-20q3 7 6 8c3-8 1-16 6-25z" fill="#ffb74a" />
      <path d="M32 34q11 9 9 18t-9 9t-9-9t9-18z" fill="#fff0b3" />
      <path d="M17 41q0-5 3-8M57 18l4-4M6 22l-3-4M56 28h5" fill="none" />
    </g>
  ),
  contour: (
    <g fill="none" strokeLinejoin="round" strokeWidth={2}>
      <path d="M33 3c3 14 22 20 21 38c-1 13-11 20-22 20s-22-7-22-20c0-10 7-14 10-22q3 6 6 8c3-8 2-16 7-24z" fill="#ffb066" fillOpacity={0.25} stroke="#e8893a" />
      <path d="M33 17c3 9 14 15 13 26c-1 9-7 13-14 13s-14-4-14-13c0-6 3-9 5-14q3 5 6 5c2-6 1-11 4-17z" fill="#ffb066" fillOpacity={0.45} stroke="#e8893a" />
      <path d="M33 32c2 5 7 8 6 13q-1 6-7 6t-7-6c0-5 6-7 8-13z" fill="#e8893a" stroke="#e8893a" />
    </g>
  ),
}

/** The flame of the look, gray until there is a streak. */
export function Flame({ isLit, className }: { isLit: boolean; className: string }) {
  return (
    <svg viewBox="0 0 64 66" aria-hidden className={`shrink-0 ${isLit ? '' : 'opacity-45 grayscale'} ${className}`}>
      {flames[useLook()]}
    </svg>
  )
}

/** Days in a row, how far today is, and which days of this week reached the daily goal. */
export function StreakCard({ view }: { view: ClassroomView }) {
  const { classroom, streak, progress } = view
  const week = calendarWeeks(progress, 1)[0]!
  const today = week.find((d) => d.isToday)!
  const left = DAILY_GOAL - today.exercises
  return (
    <section aria-label="Chuỗi ngày học" className="@container panel p-4 md:p-5">
      <div className="flex flex-col gap-4 @xl:flex-row @xl:items-center">
        <div className="flex items-center gap-3 @xl:w-56">
          <Flame isLit={streak > 0} className="size-16" />
          <div className="min-w-0">
            <p className="flex items-baseline gap-1.5">
              <span className="display text-4xl leading-none tabular-nums">{streak}</span>
              <span className="font-medium">ngày liên tiếp</span>
            </p>
            <p className="mt-1 text-sm text-muted">
              {today.metGoal
                ? 'Hôm nay đã đủ bài'
                : `Làm ${today.exercises ? 'thêm ' : ''}${left} bài tập hôm nay để ${streak > 0 ? 'giữ' : 'bắt đầu'} chuỗi`}
            </p>
          </div>
        </div>
        <ol className="grid flex-1 grid-cols-7 gap-1">
          {week.map(({ date, metGoal, isToday }, day) => (
            <li
              key={date.getTime()}
              aria-current={isToday ? 'date' : undefined}
              className={`flex flex-col items-center gap-1 rounded-lg py-1.5 text-xs ${isToday ? 'bg-accent-soft font-semibold text-accent-ink' : 'text-muted'}`}
            >
              {isToday ? (
                <TodayPiece
                  key={`${classroom.id}/${dayNumber(date.getTime())}`}
                  classId={classroom.id}
                  today={dayNumber(date.getTime())}
                  day={day}
                  isDone={metGoal}
                />
              ) : (
                <DayPiece day={day} isDone={metGoal} />
              )}
              {weekdays[day]}
              <span className="sr-only">{metGoal ? ', đã đủ bài' : ', chưa đủ bài'}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
