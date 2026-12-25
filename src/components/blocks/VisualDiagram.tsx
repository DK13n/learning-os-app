import DOMPurify from 'dompurify'
import { lazy, Suspense, useMemo } from 'react'
import type { VisualDiagramBlock } from '../../schemas'
import { ErrorNote } from '../ui'
import type { BlockProps } from './types'
import { Zoomable } from './Zoomable'

const MermaidDiagram = lazy(() => import('./MermaidDiagram'))
const ChartView = lazy(() => import('./ChartView'))

export function VisualDiagram({ block }: BlockProps<VisualDiagramBlock>) {
  return (
    <figure className="min-w-0 rounded-2xl border border-line bg-card p-4">
      {block.title && <h3 className="mb-3 font-semibold">{block.title}</h3>}
      <Suspense fallback={<p className="py-8 text-center text-sm text-muted">Đang tải hình</p>}>
        <Diagram block={block} />
      </Suspense>
      {block.caption && (
        <figcaption className="mt-3 text-center text-sm text-muted">{block.caption}</figcaption>
      )}
    </figure>
  )
}

function Diagram({ block }: { block: VisualDiagramBlock }) {
  const { diagram_engine: engine, code, chart_spec: chart, alt_text: alt } = block
  if (engine === 'chart_json' && chart) return <ChartView spec={chart} alt={alt} />
  if (engine === 'mermaid' && code) return <MermaidDiagram code={code} alt={alt} />
  if (engine === 'svg' && code) return <InlineSvg code={code} alt={alt} />
  return <ErrorNote>Hình này thiếu dữ liệu để vẽ. Mô tả: {alt}</ErrorNote>
}

function InlineSvg({ code, alt }: { code: string; alt: string }) {
  const clean = useMemo(
    () =>
      DOMPurify.sanitize(code, {
        USE_PROFILES: { svg: true, svgFilters: true },
        // A <style> inside inline SVG would restyle the whole app.
        FORBID_TAGS: ['style'],
      }),
    [code],
  )
  if (!clean.includes('<svg')) return <ErrorNote>Hình SVG không hợp lệ. Mô tả: {alt}</ErrorNote>
  return <Zoomable html={clean} alt={alt} />
}
