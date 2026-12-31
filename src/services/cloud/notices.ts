import { createStore } from '../../lib/store'
import type { Classroom } from '../cache/db'
import { cloudClassroomId, getCloudAccount } from './account'
import { inClass, linkOf } from './adapter'
import { cloud } from './api'

/** What the bell shows, across all online classes of whoever is signed in. */

export interface Notice {
  notice_id: string
  class_id: string
  class_title: string
  kind: 'message' | 'lesson' | 'join' | 'feedback'
  /** The message, the title of the lesson, who joined, or how much feedback waits. */
  body: string
  lesson_id: string | null
  created_at: string
}
interface Notices {
  /** Whose they are: several people may use this browser. */
  userId: string
  items: Notice[]
  read_at: string
  /** Classes this person turned the bell off for. */
  muted: string[]
}
const NONE: Notices = { userId: '', items: [], read_at: '', muted: [] }

// Kept in memory only, because the owner's contain other people's addresses.
const store = createStore<Notices>(NONE)

export function useNotices(userId: string): Notices {
  const notices = store.use()
  return notices.userId === userId ? notices : NONE
}

export const isUnread = ({ created_at }: Notice, readAt: string) => created_at > readAt

export async function refreshNotices(): Promise<void> {
  const { userId, isSignedIn } = getCloudAccount()
  if (!isSignedIn) return
  const answer = await cloud<Omit<Notices, 'userId'>>('/notices')
  // Someone else may have signed in meanwhile.
  if (getCloudAccount().userId === userId) store.set({ ...answer, userId })
}

/** Everything shown so far was seen. */
export async function markNoticesRead(): Promise<void> {
  const { items, read_at } = store.get()
  const newest = items[0]
  if (!newest || !isUnread(newest, read_at)) return
  store.set({ ...store.get(), read_at: newest.created_at })
  await cloud('/notices/read', { method: 'POST', body: { until: newest.created_at } })
}

/** Where a notice leads in the app. */
export function noticePath({ kind, class_id, lesson_id }: Notice, userId: string): string {
  const page = {
    message: 'roadmap',
    lesson: `lessons/${lesson_id}`,
    join: 'manage',
    feedback: 'feedback',
  }[kind]
  return `/classrooms/${cloudClassroomId(class_id, userId)}/${page}`
}

export async function setBell(classroom: Classroom, bell: boolean): Promise<void> {
  await inClass(classroom, '/members/me', 'PATCH', { bell })
  await refreshNotices()
}
export const hasBell = (classroom: Classroom, { muted }: Pick<Notices, 'muted'>) =>
  !muted.includes(linkOf(classroom).classId)

// ------ For the owner

export interface SentMessage {
  notice_id: string
  body: string
  created_at: string
  recipients: number
}
export const listMessages = (classroom: Classroom) => inClass<SentMessage[]>(classroom, '/notices')
/** Returns how many people get it. */
export const sendMessage = async (
  classroom: Classroom,
  message: { notice_id: string; body: string; user_ids?: string[] },
) => (await inClass<{ recipients: number }>(classroom, '/notices', 'POST', message)).recipients
export const deleteMessage = (classroom: Classroom, id: string) =>
  inClass<void>(classroom, `/notices/${id}`, 'DELETE')
