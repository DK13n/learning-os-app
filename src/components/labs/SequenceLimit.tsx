import { useMemo, useState } from 'react'
import { readExpression } from '../../lib/labs/expression'
import { checkCauchy, checkLimit, tailRange, termsOf, type TailCheck } from '../../lib/labs/sequence'
import { useDraft } from '../../lib/study'
import type { LabBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { Cross, HEIGHT, Plane, PointLabel, scalesOf, WIDTH, type Scales } from '../plot/Plane'
import {
  formula,
  LabSlider,
  LessonError,
  minus,
  NOTHING_FOUND,
  ProofButton,
  short,
  Status,
  UnreadableExpression,
} from './controls'

type Block = LabBlock<'sequence_limit'>
type Params = Block['params']

const BLUE = 'var(--chart-1)'
const AMBER = 'var(--chart-4)'
const GREEN = 'var(--chart-6)'

/** Partial sums are s_n, so that a_n stays the name of the term. */
const nameOf = ({ accumulate }: Params) => (accumulate ? 's' : 'a')

function statusText(check: TailCheck, params: Params, epsilon: number): string {
  if (check.status === 'undefined') return `Số hạng thứ ${check.at} không có giá trị thực.`
  const last = params.n_max
  if (check.status === 'clear') {
    return `Chưa thấy vi phạm từ N đến n = ${last}. App chưa xem các số hạng sau đó. ${NOTHING_FOUND}`
  }
  const name = nameOf(params)
  const [m, n] = check.at
  const pair = params.view === 'cauchy'
  const place = pair ? `m = ${m}, n = ${n}` : `n = ${m}`
  const distance = pair
    ? `|${name}ₘ - ${name}ₙ|`
    : `|${minus(`${name}ₙ`, params.view === 'limit' ? params.limit : 0)}|`
  if (check.status === 'edge') {
    return `Chạm biên tại ${place}: ${distance} xấp xỉ bằng ε = ${short(epsilon)}. Hãy so sánh bằng tay.`
  }
  const more = check.count > 1 ? ` Còn ${check.count - 1} số hạng khác vi phạm đến n = ${last}.` : ''
  return `Vi phạm tại ${place}: ${distance} ≈ ${short(check.error, epsilon)} > ε = ${short(epsilon)}.${more}`
}

function statementOf(params: Params, epsilon: number, from: number): string {
  const name = nameOf(params)
  if (params.view === 'limit') {
    return `Với mọi $n \\ge ${from}$: $|${minus(`${name}_n`, params.limit)}| < ${short(epsilon)}$`
  }
  if (params.view === 'cauchy') {
    return `Với mọi $m, n \\ge ${from}$: $|${name}_m - ${name}_n| < ${short(epsilon)}$`
  }
  return `Phần đuôi gồm các $${name}_n$ với $n \\ge ${from}$`
}

function definition({ expr, accumulate }: Params): string {
  if (!accumulate) return formula(expr, 'a_n')
  const term = formula(expr.replace(/\bn\b/g, 'k'))
  return term.startsWith('$') ? `$s_n = \\sum_{k=1}^{n} ${term.slice(1)}` : `$s_n$ là tổng của \`${expr}\``
}

export function SequenceLimit({ block }: { block: Block }) {
  const { params } = block
  const claim = params.view === 'limsup' ? undefined : params
  const [epsilon, setEpsilon] = useState(claim?.epsilon.default ?? 1)
  const [chosenFrom, setFrom] = useState(1)
  const [useProof, setUseProof] = useState(false)
  const range = { min: 1, max: Math.floor(params.n_max / 2), step: 1, default: 1 }

  const term = useMemo(() => readExpression(params.expr, { n: 1 }), [params])
  const terms = useMemo(
    () => termsOf((n) => term.evaluate({ n }), params.n_max, params.accumulate),
    [term, params],
  )
  const proofExpr = claim?.n_expr
  const proof = useMemo(
    () => (proofExpr ? readExpression(proofExpr, { epsilon: 1 }) : undefined),
    [proofExpr],
  )
  // Any N at least as large as the one in the proof is as good, so rounding up is safe.
  const proofFrom = Math.max(1, Math.ceil(proof?.evaluate({ epsilon }) ?? NaN))
  const proofFits = proofFrom <= range.max
  const from = useProof && proofFits ? proofFrom : chosenFrom

  const check = useMemo((): TailCheck => {
    if (params.view === 'limit') return checkLimit(terms, params.limit, epsilon, from)
    if (params.view === 'cauchy') return checkCauchy(terms, epsilon, from)
    const gap = terms.findIndex((value) => !Number.isFinite(value)) + 1
    return gap ? { status: 'undefined', at: gap } : { status: 'clear' }
  }, [params, terms, epsilon, from])
  const { high, low } = tailRange(terms, from)
  const [top, bottom] = [terms[high - 1]!, terms[low - 1]!]
  const status =
    params.view === 'limsup' && check.status === 'clear'
      ? `Tính đến n = ${params.n_max}: số lớn nhất của phần đuôi ≈ ${short(top)}, số nhỏ nhất ≈ ${short(bottom)}.`
      : statusText(check, params, epsilon)
  useDraft(block.block_id, `${claim ? `ε = ${short(epsilon)}, ` : ''}N = ${from}. ${status}`)

  const error = term.error ?? proof?.error
  if (error) return <UnreadableExpression error={error} />

  // Room on the left for the numbers of the axis, and on the right for the last term.
  const scales = scalesOf([-0.07 * params.n_max, 1.03 * params.n_max], params.y_domain)
  const violated = check.status === 'violated'
  const isOutside = (value: number, n: number) =>
    n >= from && params.view === 'limit' && Math.abs(value - params.limit) >= epsilon

  return (
    <>
      <Plane scales={scales} label={block.alt_text}>
        <rect
          x={scales.toX(from) - 3}
          width={WIDTH}
          y={0}
          height={HEIGHT}
          fill={AMBER}
          opacity="0.14"
        />
        <line x1={scales.toX(from) - 3} x2={scales.toX(from) - 3} y1={0} y2={HEIGHT} stroke={AMBER} strokeWidth="2" strokeDasharray="3 4" />
        {params.view === 'limit' && (
          <Band scales={scales} low={params.limit - epsilon} high={params.limit + epsilon} label="L + ε" />
        )}
        {params.view === 'cauchy' && check.status !== 'undefined' && (
          <Band scales={scales} low={bottom} high={bottom + epsilon} label="cao ε" />
        )}
        {params.view === 'limsup' && check.status !== 'undefined' && (
          <>
            <Level scales={scales} y={params.limsup} label="limsup" dashed />
            <Level scales={scales} y={params.liminf} label="liminf" dashed />
            <Level scales={scales} y={top} from={from} />
            <Level scales={scales} y={bottom} from={from} />
          </>
        )}
        <Dots terms={terms} scales={scales} from={from} isOutside={isOutside} />
        {(check.status === 'violated' || check.status === 'edge') &&
          check.at.map((n) => <Cross key={n} x={scales.toX(n)} y={scales.toY(terms[n - 1]!)} size={7} />)}
        <PointLabel x={scales.toX(from) - 3} y={0} text="N" />
      </Plane>

      <div className="mt-3 overflow-x-auto overflow-y-hidden pb-2">
        <Markdown>{`${definition(params)}\n\n${statementOf(params, epsilon, from)}`}</Markdown>
      </div>
      <Status text={status} bad={violated} />
      {violated && claim?.holds && useProof && proofFits && (
        <LessonError>N của chứng minh vẫn để lọt vi phạm này.</LessonError>
      )}

      <div className="mt-3 grid gap-x-6 gap-y-1 @2xl:grid-cols-2">
        {claim && <LabSlider name="ε" range={claim.epsilon} value={epsilon} onChange={setEpsilon} />}
        <LabSlider
          name="N"
          range={range}
          value={from}
          onChange={(value) => {
            setUseProof(false)
            setFrom(value)
          }}
        />
      </div>
      {proofExpr && (
        <ProofButton
          symbol="N"
          expr={proofExpr}
          on={useProof}
          fits={proofFits}
          onChange={(on) => {
            setFrom(from)
            setUseProof(on)
          }}
        />
      )}
    </>
  )
}

function Band({ scales: { toY }, low, high, label }: { scales: Scales; low: number; high: number; label: string }) {
  const [top, bottom] = [toY(high), toY(low)]
  return (
    <>
      <rect x={0} width={WIDTH} y={top} height={bottom - top} fill={BLUE} opacity="0.16" />
      {[top, bottom].map((y) => (
        <line key={y} x1={0} x2={WIDTH} y1={y} y2={y} stroke={BLUE} strokeWidth="1.5" strokeDasharray="8 5" />
      ))}
      <PointLabel x={WIDTH - 2} y={top} text={label} />
    </>
  )
}

/** A horizontal line: solid over the tail for what was computed, dashed for the true value. */
function Level({
  scales: { toX, toY },
  y,
  from,
  label,
  dashed,
}: {
  scales: Scales
  y: number
  from?: number
  label?: string
  dashed?: boolean
}) {
  return (
    <>
      <line
        x1={from ? toX(from) : 0}
        x2={WIDTH}
        y1={toY(y)}
        y2={toY(y)}
        stroke={dashed ? GREEN : AMBER}
        strokeWidth={dashed ? 2 : 3}
        strokeDasharray={dashed ? '8 5' : undefined}
      />
      {label && <PointLabel x={WIDTH - 2} y={toY(y)} text={label} />}
    </>
  )
}

function Dots({
  terms,
  scales: { toX, toY },
  from,
  isOutside,
}: {
  terms: number[]
  scales: Scales
  from: number
  isOutside: (value: number, n: number) => boolean
}) {
  const radius = Math.min(5, Math.max(2, 200 / terms.length))
  return terms.map((value, i) => {
    const y = toY(value)
    // Far outside the plot there is nothing to see, and SVG dislikes huge numbers.
    if (!(y > -50 && y < HEIGHT + 50)) return null
    const outside = isOutside(value, i + 1)
    return (
      <circle
        key={i}
        cx={toX(i + 1)}
        cy={y}
        r={outside ? radius + 1 : radius}
        fill={outside ? 'var(--chart-8)' : BLUE}
        opacity={i + 1 < from ? 0.35 : 1}
      />
    )
  })
}
