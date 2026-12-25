import { useSyncExternalStore } from 'react'

/** A value shared between components that live far apart. */
export function createStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  const get = () => value
  const set = (next: T) => {
    value = next
    listeners.forEach((listener) => listener())
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  return { get, set, use: () => useSyncExternalStore(subscribe, get) }
}

/** A store of settings that survives restarts, kept only in this browser. */
export function createSavedStore<T extends object>(key: string, initial: T) {
  let saved: Partial<T> = {}
  try {
    saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>
  } catch {
    // Unreadable settings fall back to the defaults.
  }
  const store = createStore<T>({ ...initial, ...saved })
  const update = (changes: Partial<T>) => {
    store.set({ ...store.get(), ...changes })
    localStorage.setItem(key, JSON.stringify(store.get()))
  }
  return { get: store.get, use: store.use, update }
}
