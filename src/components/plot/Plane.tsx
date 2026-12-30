import type { ReactNode, SVGProps } from 'react'

/** The coordinate plane shared by graphs and models. */

export const WIDTH = 600
export const HEIGHT = 420
const SAMPLES = 600
/** In drawing units, which shrink with the plot: larger on narrow screens to stay readable. */
const TICK_TEXT = 'text-[23px] @lg:text-[14px]'
const LABEL_TEXT = 'text-[25px] @lg:text-[15px]'

export type Interval = [number, number]

export interface Scales {
  x: Interval
  y: Interval
  toX(x: number): number
  toY(y: number): number
}

export const scalesOf = (x: Interval, y: Interval): Scales => ({
  x,
  y,
  toX: (value) => ((value - x[0]) / (x[1] - x[0])) * WIDTH,
  toY: (value) => HEIGHT - ((value - y[0]) / (y[1] - y[0])) * HEIGHT,
})

function ticks([min, max]: Interval): number[] {
  const rough = (max - min) / 8
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!
  const first = Math.ceil(min / step)
  const count = Math.floor(max / step) - first
  return Array.from({ length: count + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)))
}

/** The curve over `[from, to]`, all of the plane by default, without points where `f` is NaN. */
export function curvePath(
  f: (x: number) => number,
  { x: domain, y: [yMin, yMax], toX, toY }: Scales,
  [from, to]: Interval = domain,
): string {
  const height = yMax - yMin
  let path = ''
  let previous: number | undefined
  for (let i = 0; i <= SAMPLES; i++) {
    const x = from + ((to - from) * i) / SAMPLES
    const y = f(x)
    // A gap, or a jump taller than the plot that changes sides, is an asymptote: lift the pen.
    const drawable = Number.isFinite(y) && Math.abs(y) < height * 1e4
    const jumped = previous !== undefined && Math.abs(y - previous) > height && y * previous < 0
    if (drawable) {
      path += `${previous === undefined || jumped ? 'M' : 'L'}${toX(x).toFixed(1)},${toY(y).toFixed(1)}`
    }
    previous = drawable ? y : undefined
  }
  return path
}

export function Plane({
  scales,
  label,
  children,
  ...events
}: { scales: Scales; label: string; children: ReactNode } & Pick<
  SVGProps<SVGSVGElement>,
  'onClick' | 'onPointerMove' | 'onPointerDown' | 'onPointerLeave'
>) {
  const { toX, toY } = scales
  const axisX = Math.min(HEIGHT, Math.max(0, toY(0)))
  const axisY = Math.min(WIDTH, Math.max(0, toX(0)))
  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
      className="block w-full touch-pan-y rounded-lg bg-page select-none"
      {...events}
    >
      {ticks(scales.x).map((x) => (
        <g key={x}>
          <line x1={toX(x)} x2={toX(x)} y1={0} y2={HEIGHT} stroke="var(--color-line)" />
          {x !== 0 && toX(x) > 12 && toX(x) < WIDTH - 12 && (
            <text
              x={toX(x)}
              y={axisX}
              dy={axisX > HEIGHT - 32 ? '-0.4em' : '1.2em'}
              textAnchor="middle"
              className={TICK_TEXT}
              fill="var(--color-muted)"
            >
              {x}
            </text>
          )}
        </g>
      ))}
      {ticks(scales.y).map((y) => (
        <g key={y}>
          <line x1={0} x2={WIDTH} y1={toY(y)} y2={toY(y)} stroke="var(--color-line)" />
          {toY(y) > 12 && toY(y) < HEIGHT - 6 && (
            <text
              x={axisY < 34 ? axisY + 6 : axisY - 6}
              y={toY(y)}
              dy={y === 0 ? '1.2em' : '0.35em'}
              textAnchor={axisY < 34 ? 'start' : 'end'}
              className={TICK_TEXT}
              fill="var(--color-muted)"
            >
              {y}
            </text>
          )}
        </g>
      ))}
      <line x1={0} x2={WIDTH} y1={axisX} y2={axisX} stroke="var(--color-muted)" strokeWidth="1.5" />
      <line x1={axisY} x2={axisY} y1={0} y2={HEIGHT} stroke="var(--color-muted)" strokeWidth="1.5" />
      {children}
    </svg>
  )
}

/** Keeps the label inside the plot and readable over lines. */
export function PointLabel({ x, y, text }: { x: number; y: number; text: string }) {
  const left = x > WIDTH * 0.7
  return (
    <text
      x={left ? x - 10 : x + 10}
      y={y}
      dy={y < 40 ? '1.4em' : '-0.6em'}
      textAnchor={left ? 'end' : 'start'}
      className={LABEL_TEXT}
      fontWeight="600"
      fill="var(--color-ink)"
      stroke="var(--color-page)"
      strokeWidth="4"
      paintOrder="stroke"
    >
      {text}
    </text>
  )
}

/** Marks a point by shape as well as color; at the edge of the plot if the point lies outside. */
export function Cross({ x, y, size = 8 }: { x: number; y: number; size?: number }) {
  const cy = Math.min(HEIGHT - size - 2, Math.max(size + 2, y))
  return (
    <path
      d={`M${x - size},${cy - size}l${2 * size},${2 * size}M${x + size},${cy - size}l${-2 * size},${2 * size}`}
      stroke="var(--color-ink)"
      strokeWidth="3.5"
      strokeLinecap="round"
    />
  )
}
