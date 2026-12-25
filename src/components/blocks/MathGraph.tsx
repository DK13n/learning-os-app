import { useId, useMemo, useState, type PointerEvent } from 'react'
import { compileFunction } from '../../lib/grading/math'
import type { MathGraphBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { ErrorNote } from '../ui'

/** Heavy (mathjs): load through React.lazy. */

const WIDTH = 600
const HEIGHT = 420
const SAMPLES = 600
/** In drawing units, which shrink with the plot: larger on narrow screens to stay readable. */
const TICK_TEXT = 'text-[23px] @lg:text-[14px]'
const LABEL_TEXT = 'text-[25px] @lg:text-[15px]'

function ticks(min: number, max: number): number[] {
  const rough = (max - min) / 8
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!
  const first = Math.ceil(min / step)
  const count = Math.floor(max / step) - first
  return Array.from({ length: count + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)))
}

const short = (n: number) => (Number.isFinite(n) ? String(Number(n.toFixed(2))) : 'không xác định')

export default function MathGraph({ block }: { block: MathGraphBlock }) {
  const { functions, points = [], vectors = [], sliders = [] } = block
  const [xMin, xMax] = block.x_domain
  const [yMin, yMax] = block.y_domain
  const uid = useId().replace(/\W/g, '')
  const [params, setParams] = useState(() =>
    Object.fromEntries(sliders.map((s) => [s.param, s.default])),
  )
  const [cursor, setCursor] = useState<number>()

  const compiled = useMemo(
    () =>
      functions.map((f, i) => {
        const base = { label: f.label, expr: f.expr, color: f.color ?? `var(--chart-${(i % 8) + 1})` }
        try {
          return { ...base, evaluate: compileFunction(f.expr) }
        } catch (error) {
          return { ...base, error: String(error) }
        }
      }),
    [functions],
  )

  if (!(xMax > xMin && yMax > yMin)) return <ErrorNote>Khoảng tọa độ của đồ thị không hợp lệ.</ErrorNote>

  const toX = (x: number) => ((x - xMin) / (xMax - xMin)) * WIDTH
  const toY = (y: number) => HEIGHT - ((y - yMin) / (yMax - yMin)) * HEIGHT
  const valueAt = (f: (typeof compiled)[number], x: number): number => {
    if (!('evaluate' in f)) return NaN
    try {
      return f.evaluate({ ...params, x })
    } catch {
      return NaN
    }
  }
  const failure = (f: (typeof compiled)[number]): string | undefined => {
    if ('error' in f) return f.error
    try {
      f.evaluate({ ...params, x: (xMin + xMax) / 2 })
    } catch (error) {
      return String(error)
    }
  }

  const pathOf = (f: (typeof compiled)[number]) => {
    const height = yMax - yMin
    let path = ''
    let previous: number | undefined
    for (let i = 0; i <= SAMPLES; i++) {
      const x = xMin + ((xMax - xMin) * i) / SAMPLES
      const y = valueAt(f, x)
      // A gap, or a jump taller than the plot that changes sides, is an asymptote: lift the pen.
      const drawable = Number.isFinite(y) && Math.abs(y) < height * 1e4
      const jumped =
        previous !== undefined && Math.abs(y - previous) > height && y * previous < 0
      if (drawable) {
        path += `${previous === undefined || jumped ? 'M' : 'L'}${toX(x).toFixed(1)},${toY(y).toFixed(1)}`
      }
      previous = drawable ? y : undefined
    }
    return path
  }

  const moveCursor = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = xMin + ((event.clientX - box.left) / box.width) * (xMax - xMin)
    setCursor(Math.min(xMax, Math.max(xMin, x)))
  }
  const axisX = Math.min(HEIGHT, Math.max(0, toY(0)))
  const axisY = Math.min(WIDTH, Math.max(0, toX(0)))
  const failures = compiled.flatMap((f) => {
    const message = failure(f)
    return message ? [{ expr: f.expr, message }] : []
  })

  return (
    <figure className="@container rounded-2xl border border-line bg-card p-4">
      {block.title && <h3 className="mb-3 font-semibold">{block.title}</h3>}
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`Đồ thị ${functions.map((f) => `${f.label} = ${f.expr}`).join(', ')}`}
        className="block w-full touch-pan-y rounded-lg bg-page select-none"
        onPointerMove={moveCursor}
        onPointerDown={moveCursor}
        onPointerLeave={() => setCursor(undefined)}
      >
        <defs>
          <marker id={`${uid}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,0L10,5L0,10z" fill="var(--color-ink)" />
          </marker>
        </defs>
        {ticks(xMin, xMax).map((x) => (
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
        {ticks(yMin, yMax).map((y) => (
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

        {compiled.map((f, i) => (
          <path key={i} d={pathOf(f)} fill="none" stroke={f.color} strokeWidth="2.5" strokeLinejoin="round" />
        ))}
        {vectors.map((v, i) => (
          <g key={i}>
            <line
              x1={toX(v.from[0])}
              y1={toY(v.from[1])}
              x2={toX(v.to[0])}
              y2={toY(v.to[1])}
              stroke="var(--color-ink)"
              strokeWidth="2"
              markerEnd={`url(#${uid}-arrow)`}
            />
            {v.label && <PointLabel x={toX(v.to[0])} y={toY(v.to[1])} text={v.label} />}
          </g>
        ))}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={toX(p.x)} cy={toY(p.y)} r="5.5" fill="var(--color-ink)" stroke="var(--color-page)" strokeWidth="2" />
            {p.label && <PointLabel x={toX(p.x)} y={toY(p.y)} text={p.label} />}
          </g>
        ))}
        {cursor !== undefined && (
          <>
            <line x1={toX(cursor)} x2={toX(cursor)} y1={0} y2={HEIGHT} stroke="var(--color-muted)" strokeDasharray="4 4" />
            {compiled.map((f, i) => {
              const y = valueAt(f, cursor)
              return (
                Number.isFinite(y) && (
                  <circle key={i} cx={toX(cursor)} cy={toY(y)} r="5" fill={f.color} stroke="var(--color-page)" strokeWidth="2" />
                )
              )
            })}
          </>
        )}
      </svg>

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {compiled.map((f, i) => (
          <li key={i} className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-5" style={{ backgroundColor: f.color }} />
            <span className="tabular-nums">
              <Markdown inline>{f.label.includes('$') ? f.label : `**${f.label}** \`${f.expr}\``}</Markdown>
              {cursor !== undefined && ` tại x = ${short(cursor)}: ${short(valueAt(f, cursor))}`}
            </span>
          </li>
        ))}
      </ul>
      {failures.map((f) => (
        <div key={f.expr} className="mt-3">
          <ErrorNote>
            Không vẽ được <code>{f.expr}</code>. {f.message}
          </ErrorNote>
        </div>
      ))}

      {sliders.length > 0 && (
        <div className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {sliders.map((s) => (
            <label key={s.param} className="flex items-center gap-3 text-sm">
              <span className="w-16 shrink-0 font-medium tabular-nums">
                {s.param} = {params[s.param]}
              </span>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={params[s.param]}
                onChange={(e) => setParams({ ...params, [s.param]: Number(e.target.value) })}
                className="h-11 min-w-0 flex-1 accent-accent"
              />
            </label>
          ))}
        </div>
      )}
      {block.caption && <figcaption className="mt-3 text-sm text-muted">{block.caption}</figcaption>}
    </figure>
  )
}

/** Keeps the label inside the plot and readable over lines. */
function PointLabel({ x, y, text }: { x: number; y: number; text: string }) {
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
