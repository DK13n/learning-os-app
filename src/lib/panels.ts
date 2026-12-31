import { useLocation, useNavigate } from 'react-router'

/** Overlays live in the URL so the phone's back button closes them. */
export function withParam(search: string, key: 'details' | 'add' | 'tool', value: string): string {
  const params = new URLSearchParams(search)
  // The two side panes take turns.
  if (key === 'details') params.delete('tool')
  if (key === 'tool') params.delete('details')
  params.set(key, value)
  return `?${params}`
}

export type Tool = 'dictionary' | 'translate' | 'tutor' | 'reference' | 'notes'

/** Opens the study toolbox at a tool, or switches to it when the toolbox is open. */
export function useOpenTool() {
  const navigate = useNavigate()
  const { search } = useLocation()
  return (tool: Tool) =>
    void navigate(
      { search: withParam(search, 'tool', tool) },
      { replace: new URLSearchParams(search).has('tool') },
    )
}
