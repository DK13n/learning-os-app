import { useMemo, useState, type MouseEvent } from 'react'
import { readExpression } from '../../lib/labs/expression'
import { checkUniform, inDomain, pointwiseN, samplePoints } from '../../lib/labs/functionSequence'
import { useDraft } from '../../lib/study'
import type { LabBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { Cross, curvePath, HEIGHT, Plane, PointLabel, scalesOf, type Interval, type Scales } from '../plot/Plane'
import { Button } from '../ui'
import {
  formula,
  LabSlider,
  LessonError,
  NOTHING_FOUND,
  short,
  Status,
  UnreadableExpression,
} from './controls'

type Block = LabBlock<'function_sequence'>
type Fn = (x: number) => number

const BLUE = 'var(--chart-1)'
const RED = 'var(--chart-8)'
const X_STEPS = 100

export function FunctionSequence({ block }: { block: Block }) {
  const { params } = block
  const { domain, n_max: nMax, sup_expr: supExpr } = params
  const width = domain.to - domain.from
  const xStep = width / X_STEPS
  const xRange = {
    min: domain.from + (domain.open_from ? xStep : 0),
    max: domain.to - (domain.open_to ? xStep : 0),
    step: xStep,
    default: domain.from + width / 2,
  }
  const [mode, setMode] = useState<'pointwise' | 'uniform'>('pointwise')
  const [epsilon, setEpsilon] = useState(params.epsilon.default)
  const [n, setN] = useState(1)
  const [x0, setX0] = useState(xRange.default)

  const read = useMemo(
    () => ({
      term: readExpression(params.expr, { n: 1, x: domain.from + width / 2 }),
      limit: readExpression(params.limit_expr, { x: domain.from + width / 2 }),
      sup: supExpr ? readExpression(supExpr, { n: 1 }) : undefined,
      points: samplePoints(domain),
    }),
    [params, supExpr, domain, width],
  )
  const f: Fn = (x) => read.limit.evaluate({ x })
  const termAt = (k: number): Fn => (x) => read.term.evaluate({ n: k, x })
  const fn = termAt(n)
  const check = useMemo(
    () =>
      checkUniform(
        (x) => read.term.evaluate({ n, x }),
        (x) => read.limit.evaluate({ x }),
        domain,
        read.points,
        epsilon,
      ),
    [read, domain, n, epsilon],
  )
  const from = useMemo(() => {
    const y = read.limit.evaluate({ x: x0 })
    return pointwiseN((k) => Math.abs(read.term.evaluate({ n: k, x: x0 }) - y), nMax, epsilon)
  }, [read, x0, nMax, epsilon])

  const sup = read.sup?.evaluate({ n })
  const uniform = mode === 'uniform'
  const status = uniform ? uniformStatus() : pointwiseStatus()
  const place = uniform ? '' : `, x₀ = ${short(x0)}`
  useDraft(block.block_id, `ε = ${short(epsilon)}, n = ${n}${place}. ${status}`)

  function pointwiseStatus(): string {
    const here = `Tại x₀ = ${short(x0)}`
    if (!Number.isFinite(fn(x0) - f(x0))) return `${here}, hàm không có giá trị thực.`
    return from === undefined
      ? `${here}: đến n = ${nMax} sai số vẫn chưa nhỏ hơn ε = ${short(epsilon)}. Có thể cần n lớn hơn.`
      : `${here}: sai số nhỏ hơn ε = ${short(epsilon)} với mọi n từ N = ${from} đến ${nMax}. ${NOTHING_FOUND}`
  }
  function uniformStatus(): string {
    if (check.status === 'undefined') return 'Hàm không có giá trị thực tại các điểm đã thử.'
    const x = Number(check.x.toPrecision(12))
    const largest =
      sup === undefined
        ? `Sai số lớn nhất tìm được ≈ ${short(check.largest)}, chỉ là cận dưới của sup.`
        : `sup |fₙ(x) - f(x)| = ${short(sup)}.`
    if (check.status === 'clear') {
      return `Với n = ${n}, chưa thấy điểm nào ra khỏi ống trong các điểm đã thử. ${largest} ${NOTHING_FOUND}`
    }
    if (check.status === 'edge') {
      return `Với n = ${n}, chạm biên ống gần x = ${short(x)}. Hãy so sánh bằng tay. ${largest}`
    }
    return `Với n = ${n}, đồ thị ra khỏi ống tại x = ${x}: |fₙ(x) - f(x)| ≈ ${short(check.error, epsilon)} > ε = ${short(epsilon)}. ${largest}`
  }

  const error = read.term.error ?? read.limit.error ?? read.sup?.error
  if (error) return <UnreadableExpression error={error} />

  const pad = width * 0.05
  const scales = scalesOf([domain.from - pad, domain.to + pad], params.y_domain)
  const violated = uniform && check.status === 'violated'
  const supTooSmall =
    sup !== undefined && check.status !== 'undefined' && check.largest > sup + 1e-9 * Math.max(1, Math.abs(sup))
  const pickX = (event: MouseEvent<SVGSVGElement>) => {
    if (uniform) return
    const box = event.currentTarget.getBoundingClientRect()
    const x = scales.x[0] + ((event.clientX - box.left) / box.width) * (scales.x[1] - scales.x[0])
    const steps = Math.round((x - domain.from) / xStep)
    setX0(Number(Math.min(xRange.max, Math.max(xRange.min, domain.from + steps * xStep)).toFixed(10)))
  }
  const statement = uniform
    ? `Hội tụ đều: $\\exists N\\ \\forall n \\ge N\\ \\forall x:\\ |f_n(x) - f(x)| < ${short(epsilon)}$. Một $N$ dùng cho mọi $x$.`
    : `Hội tụ điểm: $\\forall x_0\\ \\exists N\\ \\forall n \\ge N:\\ |f_n(x_0) - f(x_0)| < ${short(epsilon)}$. $N$ được phép phụ thuộc $x_0$.`

  return (
    <>
      <div role="group" aria-label="Kiểu hội tụ" className="mb-3 flex flex-wrap gap-2">
        <Button variant={uniform ? 'secondary' : 'primary'} aria-pressed={!uniform} onClick={() => setMode('pointwise')}>
          Hội tụ điểm
        </Button>
        <Button variant={uniform ? 'primary' : 'secondary'} aria-pressed={uniform} onClick={() => setMode('uniform')}>
          Hội tụ đều
        </Button>
      </div>
      <Plane scales={scales} label={block.alt_text} onClick={pickX}>
        <Tube f={f} scales={scales} domain={domain} epsilon={epsilon} />
        {[1, Math.round(n / 4), Math.round(n / 2)]
          .filter((k, i, all) => k >= 1 && k < n && all.indexOf(k) === i)
          .map((k) => (
            <path key={k} d={curvePath(termAt(k), scales, inside(domain))} fill="none" stroke={BLUE} strokeWidth="1.5" opacity="0.3" />
          ))}
        <path d={curvePath(fn, scales, inside(domain))} fill="none" stroke={BLUE} strokeWidth="2.5" strokeLinejoin="round" />
        {uniform && (
          <path
            d={curvePath((x) => (Math.abs(fn(x) - f(x)) >= epsilon ? fn(x) : NaN), scales, inside(domain))}
            fill="none"
            stroke={RED}
            strokeWidth="6"
          />
        )}
        {[domain.from, domain.to].map((x) => (
          <End key={x} x={x} f={fn} scales={scales} open={!inDomain(x, domain)} />
        ))}
        {uniform && check.status === 'violated' && <Cross x={scales.toX(check.x)} y={scales.toY(fn(check.x))} />}
        {!uniform && (
          <>
            <line x1={scales.toX(x0)} x2={scales.toX(x0)} y1={0} y2={HEIGHT} stroke="var(--chart-4)" strokeWidth="2" strokeDasharray="3 4" />
            <PointLabel x={scales.toX(x0)} y={0} text="x₀" />
            {Number.isFinite(fn(x0)) && (
              <circle cx={scales.toX(x0)} cy={scales.toY(fn(x0))} r="6" fill="var(--color-ink)" stroke="var(--color-page)" strokeWidth="2" />
            )}
          </>
        )}
      </Plane>

      <div className="mt-3 overflow-x-auto overflow-y-hidden pb-2">
        <Markdown>{`${formula(params.expr, 'f_n(x)')}, ${formula(params.limit_expr, 'f(x)')}\n\n${statement}`}</Markdown>
      </div>
      <Status text={status} bad={violated} />
      {supTooSmall && (
        <LessonError>{`với n = ${n} đã có sai số ${short(check.largest)}, lớn hơn sup mà bài đưa ra.`}</LessonError>
      )}

      <div className="mt-3 grid gap-x-6 gap-y-1 @2xl:grid-cols-2">
        <LabSlider name="ε" range={params.epsilon} value={epsilon} onChange={setEpsilon} />
        <LabSlider name="n" range={{ min: 1, max: nMax, step: 1, default: 1 }} value={n} onChange={setN} />
        {!uniform && <LabSlider name="x₀" range={xRange} value={x0} onChange={setX0} />}
      </div>
    </>
  )
}

/** Just inside the ends, where a function may jump or be undefined; `End` draws the ends. */
const inside = ({ from, to }: { from: number; to: number }): Interval => {
  const gap = (to - from) * 1e-6
  return [from + gap, to - gap]
}

function Tube({
  f,
  scales: { toX, toY },
  domain,
  epsilon,
}: {
  f: Fn
  scales: Scales
  domain: Block['params']['domain']
  epsilon: number
}) {
  const [from, to] = inside(domain)
  const points = Array.from({ length: 201 }, (_, i) => from + ((to - from) * i) / 200)
    .map((x) => ({ x, y: f(x) }))
    .filter(({ y }) => Number.isFinite(y))
  const line = (shift: number) => points.map(({ x, y }) => `${toX(x).toFixed(1)},${toY(y + shift).toFixed(1)}`)
  const [upper, lower] = [line(epsilon), line(-epsilon)]
  const green = 'var(--chart-6)'
  return (
    <>
      <polygon points={[...upper, ...lower.toReversed()].join(' ')} fill={green} opacity="0.16" />
      {[upper, lower].map((edge, i) => (
        <polyline key={i} points={edge.join(' ')} fill="none" stroke={green} strokeWidth="1.5" strokeDasharray="8 5" />
      ))}
      <polyline points={line(0).join(' ')} fill="none" stroke={green} strokeWidth="2.5" />
    </>
  )
}

/** A full dot at an end that belongs to the domain, an empty one where it does not. */
function End({ x, f, scales, open }: { x: number; f: Fn; scales: Scales; open: boolean }) {
  const y = scales.toY(f(x))
  if (!Number.isFinite(y)) return null
  return (
    <circle
      cx={scales.toX(x)}
      cy={y}
      r="5"
      fill={open ? 'var(--color-page)' : BLUE}
      stroke={open ? BLUE : 'var(--color-page)'}
      strokeWidth="2"
    />
  )
}
