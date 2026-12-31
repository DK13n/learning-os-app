import type { ReactNode } from 'react'
import { useLook, type Look } from '../lib/look'
import type { Wait } from '../lib/roadmap'

const marks: Record<Look, ReactNode[]> = {
  shapes: [
    <rect key={0} x={0} y={12} width={3} height={4} />,
    <rect key={1} x={4} y={8} width={3} height={8} />,
    <rect key={2} x={8} y={4} width={3} height={12} />,
    <rect key={3} x={12} y={0} width={3} height={16} />,
  ],
  notebook: [13, 9, 5, 1].map((y) => <path key={y} d={`M1 ${y - 1}h14v3H1z`} />),
  contour: [14, 10, 6, 2].map((y) => (
    <path key={y} d={`M1 ${y}q3.5-3 7 0t7 0`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
  )),
}

/** One to four marks for how long a lesson has waited. The words beside it say it too. */
export function WaitMark({ level }: { level: Wait['level'] }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden fill="currentColor" className="size-3 shrink-0">
      {marks[useLook()].map((mark, i) => (
        <g key={i} opacity={i < level ? 1 : 0.25}>
          {mark}
        </g>
      ))}
    </svg>
  )
}
