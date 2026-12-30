import { useLiveQuery } from 'dexie-react-hooks'
import type { DriveFile, FileType } from '../schemas'
import { useAccountEmail } from './sync'
import { db } from '../services/cache/db'
import { isOthers, useCloudAccount } from '../services/cloud/account'
import { currentStreak, learnerView } from '../services/drive/progressMerge'
import { getProgress, learnerOf } from '../services/drive/progressSync'

const LAST_OPENED = 'learning-os.last-classroom'
export const rememberClassroom = (id: string) => localStorage.setItem(LAST_OPENED, id)
export const lastClassroomId = () => localStorage.getItem(LAST_OPENED)

export function useClassrooms() {
  const { userId, isSignedIn } = useCloudAccount()
  return useLiveQuery(
    () => db.classrooms.orderBy('addedAt').filter((c) => !isOthers(c)).toArray(),
    [userId, isSignedIn],
  )
}

/** Everything stored about a classroom: undefined while loading, null if it does not exist. */
export function useClassroom(id: string) {
  const account = useAccountEmail()
  return useLiveQuery(async () => {
    const classroom = await db.classrooms.get(id)
    if (!classroom) return null
    const [files, unsent, classProgress] = await Promise.all([
      db.cachedFiles.where({ classroomId: id }).toArray(),
      db.pendingProgressOps.where({ classroomId: id }).count(),
      getProgress(id),
    ])
    const learnerEmail = learnerOf(classroom)
    const progress = learnerView(classProgress, learnerEmail)
    const ofType = <T extends FileType>(type: T) =>
      files
        .filter((f) => f.fileType === type)
        .map((f) => f.data as Extract<DriveFile, { file_type: T }>)
    const registry = ofType('registry_index').at(0)
    const cachedIds = new Set(files.map((f) => f.fileId))
    const currentLessons =
      registry?.weeks
        .find((w) => w.week_number === registry.current_week)
        ?.lessons.filter((l) => l.file_id) ?? []
    return {
      classroom,
      registry,
      manifest: ofType('project_manifest').at(0),
      plans: ofType('weekly_plan'),
      lessons: ofType('lesson'),
      banks: ofType('exercise_bank'),
      logs: {
        qa: ofType('qa_audit_log').at(0),
        ledger: ofType('content_ledger').at(0),
        pipeline: ofType('pipeline_config').at(0),
      },
      /** This learner's own part of the progress file. */
      progress,
      learnerEmail,
      learners: classProgress.registered_learners ?? [],
      streak: currentStreak(progress),
      unsent,
      bytes: files.reduce((sum, f) => sum + f.bytes, 0),
      cachedIds,
      offlineReady:
        currentLessons.length > 0 && currentLessons.every((l) => cachedIds.has(l.file_id!)),
    }
  }, [id, account])
}

export type ClassroomView = NonNullable<ReturnType<typeof useClassroom>>
