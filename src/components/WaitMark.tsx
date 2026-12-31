import type { ReactNode } from 'react'
import { useLook, type Look } from '../lib/look'

const marks: Record<Look, ReactNode[]> = {
  shapes: [
    <rect key={0} x={1} y={10} width={4} height={5} />,
    <rect key={1} x={6} y={6} width={4} height={9} />,
    <rect key={2} x={11} y={1} width={4} height={14} />,
  ],
  notebook: [2, 7, 12].map((x) => <path key={x} d={`M${x - 1} 1h4v13l-2-3-2 3z`} />),
  contour: [13, 8, 3].map((y) => (
    <path key={y} d={`M1 ${y}q3.5-3 7 0t7 0`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
  )),
}

/** One to three marks for how long a lesson has waited. The words beside it say it too. */
export function WaitMark({ level }: { level: 1 | 2 | 3 }) {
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
