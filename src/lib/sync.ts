import { useSyncExternalStore } from 'react'
import { db, type Classroom } from '../services/cache/db'
import { syncClassroom } from '../services/drive/classroomSync'
import { DriveError, InvalidFileError } from '../services/drive/errors'
import { getAccountEmail, getAuthState, signIn, subscribeAuth } from '../services/drive/googleAuth'
import { flushAllProgress, hasSession, registerLearner, syncsProgress } from '../services/drive/progressSync'
import { createStore } from './store'

interface SyncActivity {
  syncing: boolean
  error?: unknown
}

const IDLE: SyncActivity = { syncing: false }
const activities = createStore<Record<string, SyncActivity>>({})
const setActivity = (id: string, activity: SyncActivity) =>
  activities.set({ ...activities.get(), [id]: activity })

export const useSyncActivity = (id: string) => activities.use()[id] ?? IDLE
export const useAuthState = () => useSyncExternalStore(subscribeAuth, getAuthState)
export const useAccountEmail = () => useSyncExternalStore(subscribeAuth, getAccountEmail)

/** Whether some part of the classroom only works while connected to Google Drive. */
export const needsSession = (classroom: Classroom) =>
  classroom.mode !== 'cloud' && (classroom.mode === 'google' || syncsProgress(classroom))

/** Syncs in the background; the outcome is shown through `useSyncActivity`. */
export async function runSync(id: string, options?: { force?: boolean }): Promise<void> {
  const classroom = await db.classrooms.get(id)
  if (!classroom) return
  // The reconnect button already covers this case.
  if (classroom.mode === 'google' && getAuthState() !== 'connected') return
  if (classroom.mode === 'cloud' && !hasSession(classroom)) return
  setActivity(id, { syncing: true })
  try {
    await syncClassroom(id, options)
    await registerLearner(id)
    setActivity(id, IDLE)
  } catch (error) {
    if (!(error instanceof DriveError || error instanceof InvalidFileError)) console.error(error)
    setActivity(id, { syncing: false, error })
  }
}

/** Signs in from a click, then sends waiting progress and refreshes the classrooms that use the session. */
export async function connectGoogle(): Promise<void> {
  await signIn()
  await flushAllProgress()
  const classrooms = await db.classrooms.filter(needsSession).toArray()
  await Promise.all(classrooms.map((c) => runSync(c.id)))
}
