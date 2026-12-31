import { useSyncExternalStore } from 'react'
import { createSavedStore } from './store'

/** How much moves: index.css reads it from `data-effects`. */
export type Effects = 'full' | 'light' | 'off'
const all: Effects[] = ['full', 'light', 'off']

const store = createSavedStore<{ level: Effects }>('learning-os.effects', { level: 'full' })
const levelOf = (level: Effects): Effects => (all.includes(level) ? level : 'full')
export const useEffects = () => levelOf(store.use().level)

const apply = () => {
  document.documentElement.dataset.effects = levelOf(store.get().level)
}
apply()

export function setEffects(level: Effects): void {
  store.update({ level })
  apply()
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)')
/** The device asks for less motion, which wins over the level chosen here. */
export const useReducedMotion = () =>
  useSyncExternalStore(
    (listener) => {
      const query = calm()
      query.addEventListener('change', listener)
      return () => query.removeEventListener('change', listener)
    },
    () => calm().matches,
  )

/** The last day whose goal was celebrated, by class, so that each day is celebrated once. */
export const celebrated = createSavedStore<Record<string, number>>('learning-os.celebrated', {})
