import { useId, useMemo, useState, type PointerEvent } from 'react'
import { compileFunction, toLatex } from '../../lib/grading/math'
import type { MathGraphBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { curvePath, HEIGHT, Plane, PointLabel, scalesOf } from '../plot/Plane'
import { ErrorNote } from '../ui'

/** Heavy (mathjs): load through React.lazy. */

const short = (n: number) => (Number.isFinite(n) ? String(Number(n.toFixed(2))) : 'không xác định')

/** `f(x) = ax^2` for a short name, `Doanh thu: ax^2` for words, and code if it cannot be read. */
function legend({ label, expr }: MathGraphBlock['functions'][number]): string {
  if (label.includes('$')) return label
  const latex = toLatex(expr)
  if (!latex) return `**${label}** \`${expr}\``
  return /^[a-zA-Z]'?\d?(\([a-z]\))?$/.test(label) ? `$${label} = ${latex}$` : `**${label}**: $${latex}$`
}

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

  const scales = scalesOf(block.x_domain, block.y_domain)
  const { toX, toY } = scales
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

  const moveCursor = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = xMin + ((event.clientX - box.left) / box.width) * (xMax - xMin)
    setCursor(Math.min(xMax, Math.max(xMin, x)))
  }
  const failures = compiled.flatMap((f) => {
    const message = failure(f)
    return message ? [{ expr: f.expr, message }] : []
  })

  return (
    <figure className="@container panel p-4">
      {block.title && <h3 className="mb-3 font-semibold">{block.title}</h3>}
      <Plane
        scales={scales}
        label={`Đồ thị ${functions.map((f) => `${f.label} = ${f.expr}`).join(', ')}`}
        onPointerMove={moveCursor}
        onPointerDown={moveCursor}
        onPointerLeave={() => setCursor(undefined)}
      >
        <defs>
          <marker id={`${uid}-arrow`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0,0L10,5L0,10z" fill="var(--color-ink)" />
          </marker>
        </defs>
        {compiled.map((f, i) => (
          <path key={i} d={curvePath((x) => valueAt(f, x), scales)} fill="none" stroke={f.color} strokeWidth="2.5" strokeLinejoin="round" />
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
      </Plane>

      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {compiled.map((f, i) => (
          <li key={i} className="flex items-center gap-2">
            <span aria-hidden className="h-0.5 w-5" style={{ backgroundColor: f.color }} />
            <span className="tabular-nums">
              <Markdown inline>{legend(f)}</Markdown>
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
