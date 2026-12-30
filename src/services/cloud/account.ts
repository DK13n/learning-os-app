import { createSavedStore } from '../../lib/store'
import { db, removeClassroom, type Classroom } from '../cache/db'
import { cloud, onSignedOut } from './api'

/**
 * Who is signed in to the online store. The session itself is a cookie the app cannot read; this
 * remembers its owner, so that their classes open offline as well.
 */

interface CloudAccount {
  /** Empty when nobody ever signed in on this device. */
  userId: string
  email: string
  name: string
  isSignedIn: boolean
  /** Whether they may make classes. */
  canCreate?: boolean
}
const NOBODY: CloudAccount = { userId: '', email: '', name: '', isSignedIn: false }

const store = createSavedStore<CloudAccount>('learning-os.cloud-account', NOBODY)
export const getCloudAccount = store.get
export const useCloudAccount = store.use
onSignedOut(() => {
  if (store.get().isSignedIn) store.update({ isSignedIn: false })
})

interface Me {
  user_id: string
  email: string
  name: string | null
  can_create: boolean
  classes: {
    class_id: string
    project_id: string
    title: string
    status: string
    feedback_to_review: number
  }[]
  learning: {
    class_id: string
    project_id: string
    title: string
    owner_name: string | null
  }[]
}

/** Two people who share a device keep separate progress, even in the same class. */
export const cloudClassroomId = (classId: string, userId: string) =>
  `${classId}.${userId.slice(0, 8)}`

/** Whether a class belongs to somebody other than the person signed in. */
export const isOthers = ({ cloud: link }: Classroom) => {
  const { userId, isSignedIn } = store.get()
  return Boolean(link && isSignedIn && link.userId !== userId)
}

/** Asks who is signed in and brings the list of their classes on this device up to date. */
export async function refreshAccount(): Promise<void> {
  const me = await cloud<Me>('/me')
  store.update({
    userId: me.user_id,
    email: me.email,
    name: me.name ?? '',
    isSignedIn: true,
    canCreate: me.can_create,
  })
  const listed = [
    ...me.classes.map((c) => ({
      ...c,
      link: {
        role: 'owner' as const,
        isPaused: c.status === 'paused',
        toReview: c.feedback_to_review,
      },
    })),
    ...me.learning.map((c) => ({
      ...c,
      link: { role: 'learner' as const, ownerName: c.owner_name ?? undefined },
    })),
  ]
  const known = await db.transaction('rw', db.classrooms, async () => {
    const known = await db.classrooms.filter((c) => c.cloud?.userId === me.user_id).toArray()
    for (const { class_id, project_id, title, link } of listed) {
      const id = cloudClassroomId(class_id, me.user_id)
      const details = { ...link, classId: class_id, userId: me.user_id }
      if (known.some((c) => c.id === id)) {
        await db.classrooms.update(id, { cloud: details, learnerEmail: me.email })
        continue
      }
      await db.classrooms.put({
        id,
        mode: 'cloud',
        cloud: details,
        readOnly: false,
        learnerEmail: me.email,
        projectId: project_id,
        title,
        // The manifest says more with the first sync.
        subjectDomain: 'general',
        registryFileId: 'registry',
        progressFileId: 'log:progress',
        revision: 0,
        addedAt: new Date().toISOString(),
        lastSyncedAt: null,
        problems: [],
      })
    }
    return known
  })
  const ids = new Set(listed.map((c) => cloudClassroomId(c.class_id, me.user_id)))
  const gone = known.filter((c) => !ids.has(c.id))
  // A class its owner deleted: nothing could ever be sent to it.
  for (const c of gone) if (c.cloud?.role === 'owner') await removeClassroom(c.id)
  await forget(gone.filter((c) => c.cloud?.role !== 'owner'))
}

/** Keeps classes with results that were never sent: this device has the only copy. */
async function forget(classrooms: Classroom[]): Promise<void> {
  for (const { id } of classrooms) {
    const unsent = await db.pendingProgressOps.where({ classroomId: id }).count()
    if (!unsent) await removeClassroom(id)
  }
}

/** Also clears this person's classes from the device, which others may use. */
export async function signOutCloud(): Promise<void> {
  await cloud('/auth/logout', { method: 'POST' })
  const { userId } = store.get()
  store.update({ isSignedIn: false })
  await forget(await db.classrooms.filter((c) => c.cloud?.userId === userId).toArray())
}

/** Signing in leaves the app for Google and comes back to its first page, or to the invite. */
export const signInUrl = (invite = '') =>
  `/api/auth/login${invite && `?join=${encodeURIComponent(invite)}`}`
