import mermaid from 'mermaid'
import { useEffect, useId, useState } from 'react'
import { useIsDark } from '../../lib/theme'
import { ErrorNote } from '../ui'
import { Zoomable } from './Zoomable'

/** Heavy: load through React.lazy. */
export default function MermaidDiagram({ code, alt }: { code: string; alt: string }) {
  const id = `mermaid-${useId().replace(/\W/g, '')}`
  const isDark = useIsDark()
  const [state, setState] = useState<{ svg?: string; error?: string }>({})

  useEffect(() => {
    let current = true
    // `strict` makes Mermaid sanitize labels and disable click handlers.
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: isDark ? 'dark' : 'default',
    })
    mermaid.render(id, code).then(
      ({ svg }) => current && setState({ svg }),
      (error: unknown) => current && setState({ error: String(error) }),
    )
    return () => {
      current = false
    }
  }, [id, code, isDark])

  if (state.error) {
    return (
      <ErrorNote>
        <p>Không vẽ được sơ đồ này. Mô tả: {alt}</p>
        <p className="mt-1 text-xs">{state.error}</p>
      </ErrorNote>
    )
  }
  if (!state.svg) return <p className="py-8 text-center text-sm text-muted">Đang vẽ sơ đồ</p>
  return <Zoomable html={state.svg} alt={alt} />
}
