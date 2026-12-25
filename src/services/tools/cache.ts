import { db } from '../cache/db'

const MAX_ENTRIES = 1000

/** Returns the stored lookup, or loads and stores it. Failed lookups are not stored. */
export async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = await db.toolCache.get(key)
  if (hit) return hit.value as T
  const value = await load()
  await db.toolCache.put({ key, value, fetchedAt: new Date().toISOString() })
  const extra = (await db.toolCache.count()) - MAX_ENTRIES
  if (extra > 0) {
    await db.toolCache.bulkDelete(
      await db.toolCache.orderBy('fetchedAt').limit(extra).primaryKeys(),
    )
  }
  return value
}
