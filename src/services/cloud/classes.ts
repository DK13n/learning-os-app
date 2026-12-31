import type { NotificationConfig, RegisteredLearner } from '../../schemas'
import { removeClassroom, type Classroom } from '../cache/db'
import { cloudClassroomId, getCloudAccount, refreshAccount } from './account'
import { inClass } from './adapter'
import { cloud, CloudError } from './api'

/** What members and owners do with a class, apart from studying. */

export interface Invite {
  title: string
  owner_name: string | null
}
export const showInvite = (code: string) => cloud<Invite>(`/invites/${encodeURIComponent(code)}`)

/** Returns the ID of the classroom on this device. */
export async function joinClass(code: string): Promise<string> {
  const { class_id } = await cloud<{ class_id: string }>(
    `/invites/${encodeURIComponent(code)}/join`,
    { method: 'POST' },
  )
  await refreshAccount()
  return cloudClassroomId(class_id, getCloudAccount().userId)
}

/** Deletes the learner's results in the store and on this device. */
export async function leaveClass(classroom: Classroom): Promise<void> {
  try {
    await inClass(classroom, '/members/me', 'DELETE')
  } catch (error) {
    // The owner already removed them, or deleted the class.
    if (!(error instanceof CloudError && error.code === 'forbidden')) throw error
  }
  await removeClassroom(classroom.id)
}

export const setNotify = (classroom: Classroom, notify: boolean) =>
  inClass<void>(classroom, '/members/me', 'PATCH', { notify })

// ------ Feedback

export const categoryLabels = {
  too_easy: 'Quá dễ',
  too_hard: 'Quá khó',
  too_long: 'Quá dài',
  too_short: 'Quá ngắn',
  unclear: 'Khó hiểu',
  error: 'Có lỗi',
  want_more: 'Muốn thêm',
  liked: 'Thích',
  other: 'Khác',
}
export type FeedbackCategory = keyof typeof categoryLabels

export interface FeedbackDraft {
  feedback_id: string
  lesson_id?: string
  categories: FeedbackCategory[]
  comment?: string
}

export interface Feedback {
  feedback_id: string
  lesson_id: string | null
  categories: FeedbackCategory[]
  comment: string | null
  submitted_at: string
  state: 'pending' | 'approved' | 'not_selected' | 'applied' | 'fixing'
  /** The rest is for the owner. */
  review_status?: 'pending' | 'approved' | 'rejected'
  sender?: { user_id: string; name: string | null; email: string }
  reason?: string | null
}

export const sendFeedback = (classroom: Classroom, draft: FeedbackDraft) =>
  inClass<void>(classroom, '/feedback', 'POST', {
    ...draft,
    scope: draft.lesson_id ? 'lesson' : 'class',
  })
export const listFeedback = (classroom: Classroom) => inClass<Feedback[]>(classroom, '/feedback')

export async function reviewFeedback(
  classroom: Classroom,
  feedback_ids: string[],
  review_status: 'approved' | 'rejected',
): Promise<void> {
  await inClass(classroom, '/feedback', 'PATCH', { feedback_ids, review_status })
  // Brings the number shown in the class list up to date.
  await refreshAccount()
}

export interface Guideline {
  guideline_id: string
  rule: string
  rationale: string
  status: 'active' | 'retired'
  enabled: boolean
}
export const listGuidelines = (classroom: Classroom) =>
  inClass<Guideline[]>(classroom, '/guidelines')
export const switchGuideline = (classroom: Classroom, id: string, enabled: boolean) =>
  inClass<void>(classroom, `/guidelines/${encodeURIComponent(id)}`, 'PUT', { enabled })

// ------ For the owner

export interface Member extends RegisteredLearner {
  user_id: string
  /** Whether their bell shows this class. They decide, and so they do for `notify`. */
  bell: boolean
  joined_at: string
  last_active_at: string
  lessons_completed: number
  exercises_attempted: number
}
export const listMembers = async (classroom: Classroom) =>
  (await inClass<(Member & { name: string | null })[]>(classroom, '/members')).map(
    (member): Member => ({ ...member, name: member.name ?? undefined }),
  )
export const removeMember = (classroom: Classroom, userId: string) =>
  inClass<void>(classroom, `/members/${userId}`, 'DELETE')
export const createInvite = async (classroom: Classroom) =>
  (await inClass<{ url: string }>(classroom, '/invites', 'POST')).url

export interface ClassSettings {
  paused: boolean
  notification_config: NotificationConfig
}
export const getSettings = (classroom: Classroom) => inClass<ClassSettings>(classroom, '/settings')
export async function saveSettings(classroom: Classroom, change: Partial<ClassSettings>) {
  await inClass(classroom, '', 'PATCH', change)
  if (change.paused !== undefined) await refreshAccount()
}
