import type { Classroom } from '../cache/db'
import type { DriveAdapter } from '../drive/adapter'
import { CloudError, cloud, cloudText } from './api'

/** The class a cloud classroom stands for. */
export function linkOf({ cloud: link }: Pick<Classroom, 'cloud'>) {
  if (!link) throw new Error('Not a class of the online store')
  return link
}

/** Calls the store about one class, as the person the classroom belongs to. */
export function inClass<T>(
  classroom: Pick<Classroom, 'cloud'>,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const { classId, userId } = linkOf(classroom)
  return cloud<T>(`/classes/${classId}${path}`, { method, body, userId })
}

/** Reads a class like a Drive folder. File IDs are the slot keys the registry lists. */
export function cloudAdapter(classroom: Pick<Classroom, 'cloud'>): DriveAdapter {
  const { classId, userId } = linkOf(classroom)
  const refuse = () => Promise.reject(new CloudError('forbidden', 'Không ghi được vào kho online.'))
  return {
    findRegistry: () => Promise.resolve('registry'),
    // The browser revalidates the registry with its ETag, so an unchanged class costs no download.
    read: async (fileId) => ({
      text: await cloudText(
        `/classes/${classId}/${fileId === 'registry' ? fileId : `contents/${fileId}`}`,
        { userId },
      ),
      raw: true,
    }),
    info: refuse,
    writeProgress: refuse,
    writeManifest: refuse,
  }
}
