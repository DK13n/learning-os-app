import { createStore } from './store'

/** The artwork and colors of the app; each has a light and a dark version in index.css. */
export type Look = 'shapes' | 'notebook' | 'contour'

const KEY = 'learning-os.look'
const DEFAULT: Look = 'shapes'

export const looks: { value: Look; label: string; about: string }[] = [
  { value: 'shapes', label: 'Khối hình', about: 'Tươi và rõ ràng' },
  { value: 'notebook', label: 'Sổ tay', about: 'Nhẹ nhàng, gần gũi' },
  { value: 'contour', label: 'Địa hình', about: 'Trầm, dễ tập trung' },
]

const saved = localStorage.getItem(KEY)
const store = createStore<Look>(looks.find((l) => l.value === saved)?.value ?? DEFAULT)
export const useLook = store.use
// Replaces an unknown saved value, which has no colors.
document.documentElement.dataset.look = store.get()

/** index.html does the same before the first paint. */
export function setLook(look: Look): void {
  localStorage.setItem(KEY, look)
  document.documentElement.dataset.look = look
  store.set(look)
}

const classColors = ['#2563EB', '#0F9D76', '#D9480F', '#9333EA', '#C2255C', '#0E7490']

/** The color of a class: its own if it is a plain hex color, else one picked by its ID. */
export function classColor({ id, themeColor }: { id: string; themeColor?: string }): string {
  if (themeColor && /^#[0-9a-f]{6}$/i.test(themeColor)) return themeColor
  const sum = [...id].reduce((n, char) => (n * 31 + char.charCodeAt(0)) % 9973, 7)
  return classColors[sum % classColors.length]!
}
