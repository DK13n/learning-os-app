/** For the tests; the page itself is plain JavaScript. */
interface Counts {
  attempts: number
  lessons: number
}
export interface MoveReport {
  files: { name: string; result: string; message?: string }[]
  people: { email: string; before: Counts; after: Counts; joined: boolean; isMatch: boolean }[]
  notes: string[]
  isComplete: boolean
}
export function moveClass(options: {
  item: { class_id: string; project_id: string }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- any route of the API
  api: (method: string, path: string, body?: object) => Promise<any>
  pickNamed: (name: string, title: string) => Promise<string | undefined>
  pickThese: (ids: string[]) => Promise<string[]>
  say: (text: string) => void
  ask: (text: string) => boolean
}): Promise<MoveReport | undefined>
