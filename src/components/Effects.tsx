import { CheckCircle2 } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useLook, type Look } from '../lib/look'

/*
 * Short movements that answer something the learner did. Each look has its own, in index.css, which
 * also turns them off. They never take part in the layout or block a tap.
 */

/** Where each piece flies, in pixels from the middle of the tick. */
const flights: [x: number, y: number, fill: string, shape: ReactNode][] = [
  [-20, -14, '#ffc24b', <circle key={0} r={3.5} />],
  [2, -25, '#ff7f6b', <rect key={1} x={-3} y={-3} width={6} height={6} />],
  [22, -15, '#5e68e8', <path key={2} d="M0-4l4 7h-8z" />],
  [24, 9, '#ffc24b', <rect key={3} x={-3} y={-3} width={6} height={6} />],
  [3, 23, '#3cc4a4', <circle key={4} r={3.5} />],
  [-20, 12, '#ff7f6b', <path key={5} d="M0-4l4 7h-8z" />],
]

const bursts: Record<Look, ReactNode> = {
  // Building blocks pop out.
  shapes: flights.map(([x, y, fill, shape], i) => (
    <g key={i} fill={fill} className="burst-piece" style={{ '--x': `${x}px`, '--y': `${y}px` } as CSSProperties}>
      {shape}
    </g>
  )),
  // A teacher's pen circles the tick, and the circle stays.
  notebook: (
    <path
      d="M7-12C-5-17-15-8-13 2C-11 13 5 16 12 7C17-1 12-12-2-14"
      pathLength={1}
      className="burst-pen"
    />
  ),
  // Rings spread like a drop in water.
  contour: (
    <>
      <circle r={10} className="burst-ring" />
      <circle r={10} className="burst-ring burst-ring-late" />
    </>
  ),
}

/** The tick of a right answer. Mount it when the answer is graded. */
export function CorrectMark() {
  const look = useLook()
  return (
    <span className="relative inline-flex shrink-0">
      <CheckCircle2 size={18} aria-hidden className="correct-tick" />
      <svg
        key={look}
        viewBox="-24 -24 48 48"
        aria-hidden
        className="burst pointer-events-none absolute -top-[15px] -left-[15px] size-12 max-w-none overflow-visible"
      >
        {bursts[look]}
      </svg>
    </span>
  )
}

/** The filled part of a `bar`. When it grows, its edge shows in what way the look fills it. */
export function BarFill({ percent }: { percent: number }) {
  const [last, setLast] = useState({ percent, grew: false })
  if (last.percent !== percent) setLast({ percent, grew: percent > last.percent })
  return (
    <div className="bar-fill" style={{ width: `${percent}%` }}>
      {last.grew && <span key={percent} className="bar-edge" />}
    </div>
  )
}
