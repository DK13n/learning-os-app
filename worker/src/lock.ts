import type { Env } from './env'
import { ApiError } from './http'

/**
 * Locks that keep two runs off the same class. Every call to D1 costs CPU time, however small the
 * query, so a run reads all it needs together with taking its lock, and writes everything
 * together with giving it back.
 */

const LOCK_MS = 2 * 60_000

/** Starts with the time it ends, so that it can be compared, and is unique to this run. */
export const newLock = () => `${new Date(Date.now() + LOCK_MS).toISOString()} ${crypto.randomUUID()}`

/** Changes no row when another run holds the lock. */
export const takeLock = (env: Env, classId: string, lock: string) =>
  env.DB.prepare(
    `UPDATE classes SET lock_until = ?, unfinished_runs = unfinished_runs + 1
     WHERE class_id = ? AND lock_until < ?`,
  ).bind(lock, classId, new Date().toISOString())

export const busy = () => new ApiError(409, 'busy', 'Một lượt khác đang chạy. Hãy chờ một chút.')

/** Statements to run once the work ends, whether or not it succeeded. */
export type Writes = D1PreparedStatement[]

/**
 * Runs `work` for the class locked with `lock`, then its writes together with the unlocking.
 * After an unexpected failure the class stays locked for `pauseMs`.
 */
export async function whileLocked<T>(
  env: Env,
  lock: string,
  work: (writes: Writes) => Promise<T>,
  pauseMs: number,
): Promise<T> {
  const writes: Writes = []
  let next = ''
  try {
    return await work(writes)
  } catch (error) {
    if (pauseMs && !(error instanceof ApiError)) next = new Date(Date.now() + pauseMs).toISOString()
    throw error
  } finally {
    const unlock = env.DB.prepare(
      'UPDATE classes SET lock_until = ?, unfinished_runs = 0 WHERE lock_until = ?',
    )
    await env.DB.batch([...writes, unlock.bind(next, lock)])
  }
}
