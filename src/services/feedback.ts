import type { Classroom } from './cache/db'
import * as cloud from './cloud/classes'
import type { Feedback, FeedbackDraft, Guideline } from './cloud/classes'

/** Feedback, kept in the online store or, for a private class, in its Drive folder. */

const planned = () => import('./planned/feedback')

/** Whether people can say what they think of this class. */
export const takesFeedback = (classroom: Classroom) =>
  classroom.mode === 'cloud' || classroom.planned !== undefined

/** Whether this person decides what Gemini gets to hear. */
export const ownsClass = (classroom: Classroom) =>
  classroom.planned !== undefined || classroom.cloud?.role === 'owner'

export const sendFeedback = async (classroom: Classroom, draft: FeedbackDraft): Promise<void> =>
  classroom.planned
    ? (await planned()).sendFeedback(classroom.id, draft)
    : cloud.sendFeedback(classroom, draft)

export const listFeedback = async (classroom: Classroom): Promise<Feedback[]> =>
  classroom.planned ? (await planned()).listFeedback(classroom.id) : cloud.listFeedback(classroom)

export const listGuidelines = async (classroom: Classroom): Promise<Guideline[]> =>
  classroom.planned
    ? (await planned()).listGuidelines(classroom.id)
    : cloud.listGuidelines(classroom)

export const switchGuideline = async (
  classroom: Classroom,
  id: string,
  enabled: boolean,
): Promise<void> =>
  classroom.planned
    ? (await planned()).switchGuideline(classroom.id, id, enabled)
    : cloud.switchGuideline(classroom, id, enabled)
