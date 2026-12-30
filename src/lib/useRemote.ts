import { useCallback, useEffect, useState } from 'react'

/** Loads something that is not kept on this device. `key` says when to load anew. */
export function useRemote<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ data?: T; error?: unknown }>({})
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo -- `key` stands for `load`
  const loader = useCallback(load, [key])
  /** Keeps what is shown until the new answer is there. */
  const reload = useCallback(
    () =>
      loader().then(
        (data) => setState({ data }),
        (error: unknown) => setState((current) => ({ ...current, error })),
      ),
    [loader],
  )
  useEffect(() => void reload(), [reload])
  return { ...state, reload }
}

/** Runs one action at a time and keeps its failure for display. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true)
    setError(undefined)
    try {
      await action()
      return true
    } catch (e) {
      setError(e)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}
