import { useMemo, useState } from 'react'
import { checkDelta, type DeltaCheck } from '../../lib/labs/epsilonDelta'
import { readExpression } from '../../lib/labs/expression'
import { useDraft } from '../../lib/study'
import type { LabBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { Cross, curvePath, HEIGHT, Plane, PointLabel, scalesOf, WIDTH, type Scales } from '../plot/Plane'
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

type Block = LabBlock<'epsilon_delta'>

function statusText(check: DeltaCheck, limit: number, epsilon: number): string {
  if (check.status === 'undefined') return 'Hàm không có giá trị thực tại các điểm đã thử.'
  if (check.status === 'clear') return `Chưa thấy điểm vi phạm trong các điểm đã thử. ${NOTHING_FOUND}`
  const { x, error } = check.point
  const distance = `|${minus('f(x)', limit)}|`
  return check.status === 'edge'
    ? `Chạm biên gần x = ${short(x)}: ${distance} xấp xỉ bằng ε = ${short(epsilon)}. Hãy so sánh bằng tay.`
    : `Vi phạm tại x = ${Number(x.toPrecision(12))}: ${distance} ≈ ${short(error, epsilon)} > ε = ${short(epsilon)}.`
}

export function EpsilonDelta({ block }: { block: Block }) {
  const { params } = block
  const { a, limit, mode, holds, delta_expr: deltaExpr } = params
  const [epsilon, setEpsilon] = useState(params.epsilon.default)
  const [chosenDelta, setDelta] = useState(params.delta.default)
  const [useProof, setUseProof] = useState(false)

  const curve = useMemo(() => readExpression(params.expr, { x: a + params.delta.min }), [params, a])
  const proof = useMemo(
    () => (deltaExpr ? readExpression(deltaExpr, { epsilon: 1 }) : undefined),
    [deltaExpr],
  )
  const f = useMemo(() => (x: number) => curve.evaluate({ x }), [curve])
  const proofDelta = proof?.evaluate({ epsilon }) ?? NaN
  const proofFits = proofDelta > 0 && proofDelta <= params.delta.max
  const delta = useProof && proofFits ? proofDelta : chosenDelta
  const check = useMemo(
    () => checkDelta(f, { a, limit, includeCenter: mode === 'continuity' }, epsilon, delta),
    [f, a, limit, mode, epsilon, delta],
  )
  const status = statusText(check, limit, epsilon)
  useDraft(block.block_id, `ε = ${short(epsilon)}, δ = ${short(delta)}. ${status}`)

  const error = curve.error ?? proof?.error
  if (error) return <UnreadableExpression error={error} />

  const scales = scalesOf(params.x_domain, params.y_domain)
  const near = `|${minus('x', a)}| < ${short(delta)}`
  const statement = `${mode === 'limit' ? '0 < ' : ''}${near} \\implies |${minus('f(x)', limit)}| < ${short(epsilon)}`
  const violated = check.status === 'violated'

  return (
    <>
      <Plane scales={scales} label={block.alt_text}>
        <Bands scales={scales} a={a} limit={limit} epsilon={epsilon} delta={delta} />
        <Curve f={f} scales={scales} a={a} limit={limit} epsilon={epsilon} delta={delta} />
        {violated && <Violation x={check.point.x} f={f} scales={scales} />}
      </Plane>

      <div className="mt-3 overflow-x-auto overflow-y-hidden pb-2">
        <Markdown>{`${formula(params.expr, 'f(x)')}\n\nVới mọi $x$ thuộc miền xác định: $${statement}$`}</Markdown>
      </div>
      <Status text={status} bad={violated} />
      {violated && holds && useProof && proofFits && (
        <LessonError>δ của chứng minh vẫn để lọt điểm vi phạm này.</LessonError>
      )}

      <div className="mt-3 grid gap-x-6 gap-y-1 @2xl:grid-cols-2">
        <LabSlider name="ε" range={params.epsilon} value={epsilon} onChange={setEpsilon} />
        <LabSlider
          name="δ"
          range={params.delta}
          value={delta}
          onChange={(value) => {
            setUseProof(false)
            setDelta(value)
          }}
        />
      </div>
      {deltaExpr && (
        <ProofButton
          symbol="δ"
          expr={deltaExpr}
          on={useProof}
          fits={proofFits}
          onChange={(on) => {
            // Turning it off keeps the value on screen, so nothing jumps.
            setDelta(delta)
            setUseProof(on)
          }}
        />
      )}
    </>
  )
}

interface Shape {
  scales: Scales
  a: number
  limit: number
  epsilon: number
  delta: number
}

function Bands({ scales: { toX, toY }, a, limit, epsilon, delta }: Shape) {
  const [left, right] = [toX(a - delta), toX(a + delta)]
  const [top, bottom] = [toY(limit + epsilon), toY(limit - epsilon)]
  const blue = 'var(--chart-1)'
  const amber = 'var(--chart-4)'
  return (
    <>
      <rect x={0} width={WIDTH} y={top} height={bottom - top} fill={blue} opacity="0.16" />
      <rect x={left} width={right - left} y={0} height={HEIGHT} fill={amber} opacity="0.18" />
      {[top, bottom].map((y) => (
        <line key={y} x1={0} x2={WIDTH} y1={y} y2={y} stroke={blue} strokeWidth="1.5" strokeDasharray="8 5" />
      ))}
      {[left, right].map((x) => (
        <line key={x} x1={x} x2={x} y1={0} y2={HEIGHT} stroke={amber} strokeWidth="1.5" strokeDasharray="3 4" />
      ))}
      <PointLabel x={WIDTH - 2} y={top} text="L + ε" />
      <PointLabel x={right} y={0} text="a + δ" />
    </>
  )
}

function Curve({ f, scales, a, limit, epsilon, delta }: Shape & { f: (x: number) => number }) {
  const [xMin, xMax] = scales.x
  const gap = (xMax - xMin) * 1e-6
  const atCenter = f(a)
  // Two sides, so that a jump at a is not drawn as a vertical line.
  const sides: [number, number][] = [
    [xMin, a - gap],
    [a + gap, xMax],
  ]
  const near: [number, number][] = [
    [a - delta, a - gap],
    [a + gap, a + delta],
  ]
  const outside = (x: number) => {
    const y = f(x)
    return Math.abs(y - limit) >= epsilon ? y : NaN
  }
  const [before, after] = [f(a - gap), f(a + gap)]
  const isHole = !Number.isFinite(atCenter) && Math.abs(before - after) < (scales.y[1] - scales.y[0]) * 1e-3
  return (
    <>
      {sides.map((side) => (
        <path key={side[0]} d={curvePath(f, scales, side)} fill="none" stroke="var(--chart-1)" strokeWidth="2.5" strokeLinejoin="round" />
      ))}
      {near.map((side) => (
        <path key={side[0]} data-outside d={curvePath(outside, scales, side)} fill="none" stroke="var(--chart-8)" strokeWidth="6" strokeLinejoin="round" />
      ))}
      {(isHole || Number.isFinite(atCenter)) && (
        <circle
          cx={scales.toX(a)}
          cy={scales.toY(isHole ? before : atCenter)}
          r="5.5"
          fill={isHole ? 'var(--color-page)' : 'var(--chart-1)'}
          stroke={isHole ? 'var(--chart-1)' : 'var(--color-page)'}
          strokeWidth="2"
        />
      )}
    </>
  )
}

function Violation({ x, f, scales }: { x: number; f: (x: number) => number; scales: Scales }) {
  return <Cross x={scales.toX(x)} y={scales.toY(f(x))} />
}
