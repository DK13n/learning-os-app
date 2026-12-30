import { learnerProgressSchema } from '../../schemas'
import { db, type Classroom } from '../cache/db'
import { cloudText } from './api'
import { inClass, linkOf } from './adapter'

/** The store takes this many at a time. */
const GROUP = 100

/**
 * Sends everything waiting on this device, then fetches the result. What was sent leaves the queue
 * only with the new copy in place, so nothing disappears from the screen or gets lost in between:
 * the store recognises entries it already has.
 */
export async function syncCloudProgress(classroom: Classroom): Promise<void> {
  const { id } = classroom
  const { classId, userId } = linkOf(classroom)
  const waiting = await db.pendingProgressOps.where({ classroomId: id }).sortBy('id')
  for (let i = 0; i < waiting.length; i += GROUP) {
    const ops = waiting.slice(i, i + GROUP).map((op) => op.delta)
    const { rejected } = await inClass<{ rejected: { index: number; reason: string }[] }>(
      classroom,
      '/progress',
      'POST',
      { ops },
    )
    // The store will never take these, so keeping them would block nothing but the display.
    if (rejected.length) console.warn('Results the store refused:', rejected)
  }

  const text = await cloudText(`/classes/${classId}/progress`, { userId })
  const data = learnerProgressSchema.parse(JSON.parse(text))
  await db.transaction('rw', db.classrooms, db.cachedFiles, db.pendingProgressOps, async () => {
    // Removed from this device in the meantime.
    if (!(await db.classrooms.get(id))) return
    await db.classrooms.update(id, { progressSyncedAt: new Date().toISOString() })
    await db.cachedFiles.put({
      classroomId: id,
      fileId: classroom.progressFileId,
      fileType: 'learner_progress',
      version: `rev:${data.revision}`,
      raw: true,
      bytes: new TextEncoder().encode(text).length,
      data,
    })
    await db.pendingProgressOps.bulkDelete(waiting.map((op) => op.id))
  })
}
