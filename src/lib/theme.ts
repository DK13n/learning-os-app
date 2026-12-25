import { createStore } from './store'

export type Theme = 'light' | 'dark' | 'system'

const KEY = 'learning-os.theme'
const systemDark = matchMedia('(prefers-color-scheme: dark)')

const darkStore = createStore(document.documentElement.classList.contains('dark'))
/** For renderers that need concrete colors instead of CSS variables. */
export const useIsDark = darkStore.use

const store = createStore((localStorage.getItem(KEY) ?? 'system') as Theme)
export const useTheme = store.use

function apply() {
  const theme = store.get()
  const dark = theme === 'system' ? systemDark.matches : theme === 'dark'
  document.documentElement.classList.toggle('dark', dark)
  darkStore.set(dark)
}
systemDark.addEventListener('change', apply)

export function setTheme(theme: Theme): void {
  if (theme === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, theme)
  store.set(theme)
  apply()
}
