import { useCallback, useEffect, useRef } from 'react'

/** Counts seconds while the page is visible, so a forgotten tab does not count as studying. */
export function useStudyTime(): () => number {
  const total = useRef(0)
  const since = useRef<number>(undefined)

  useEffect(() => {
    const update = () => {
      const now = performance.now()
      if (since.current !== undefined) total.current += now - since.current
      since.current = document.hidden ? undefined : now
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      update()
      since.current = undefined
    }
  }, [])

  return useCallback(() => {
    const running = since.current === undefined ? 0 : performance.now() - since.current
    return Math.round((total.current + running) / 1000)
  }, [])
}
