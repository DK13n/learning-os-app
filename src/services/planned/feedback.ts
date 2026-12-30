import type { Feedback, FeedbackCategory, FeedbackDraft, Guideline } from '../cloud/classes'
import type { Inbox } from './inbox'
import type { PlannedClass } from './state'
import { alone, PlannedSync } from './sync'

/** Feedback in a private class. All of it is the owner's own, so nobody has to approve it. */

async function stateOf(classroomId: string): Promise<PlannedClass> {
  return (await PlannedSync.load(classroomId)).state
}

const change = (classroomId: string, edit: (inbox: Inbox) => Inbox) =>
  alone(classroomId, async () => {
    const sync = await PlannedSync.load(classroomId)
    try {
      await sync.changeInbox(edit)
      await sync.writeMap()
    } finally {
      await sync.save()
    }
  })

export const sendFeedback = (classroomId: string, draft: FeedbackDraft): Promise<void> =>
  change(classroomId, (inbox) => {
    // Sent again after its answer was lost.
    if (inbox.items.some((item) => item.feedback_id === draft.feedback_id)) return inbox
    const item = {
      ...draft,
      from: 'owner' as const,
      scope: draft.lesson_id ? ('lesson' as const) : ('class' as const),
      submitted_at: new Date().toISOString(),
    }
    return { ...inbox, items: [...inbox.items, item] }
  })

export async function listFeedback(classroomId: string): Promise<Feedback[]> {
  const { inbox, guidelines } = await stateOf(classroomId)
  const decisions = new Map(guidelines?.decisions.map((d) => [d.feedback_id, d]))
  const outcome = (id: string): Feedback['state'] => {
    const found = decisions.get(id)
    if (!found) return 'approved'
    if (found.decision === 'rejected') return 'not_selected'
    return found.decision === 'fix_lesson' && found.fix_status !== 'done' ? 'fixing' : 'applied'
  }
  return (inbox?.items ?? [])
    .map((item) => ({
      feedback_id: item.feedback_id,
      lesson_id: item.lesson_id ?? null,
      categories: item.categories as FeedbackCategory[],
      comment: item.comment ?? null,
      submitted_at: item.submitted_at,
      state: outcome(item.feedback_id),
      review_status: 'approved' as const,
      reason: decisions.get(item.feedback_id)?.reason,
    }))
    .reverse()
}

export async function listGuidelines(classroomId: string): Promise<Guideline[]> {
  const { inbox, guidelines } = await stateOf(classroomId)
  const off = new Set(inbox?.disabled_guideline_ids)
  return (guidelines?.guidelines ?? []).map((g) => ({ ...g, enabled: !off.has(g.guideline_id) }))
}

export const switchGuideline = (classroomId: string, id: string, enabled: boolean): Promise<void> =>
  change(classroomId, (inbox) => {
    const others = inbox.disabled_guideline_ids.filter((other) => other !== id)
    return { ...inbox, disabled_guideline_ids: enabled ? others : [...others, id] }
  })
