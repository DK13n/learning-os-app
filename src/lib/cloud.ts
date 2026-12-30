import { db } from '../services/cache/db'
import { getCloudAccount, refreshAccount } from '../services/cloud/account'
import { hasCloud } from '../services/cloud/api'
import { runSync } from './sync'

/** Lists the classes of whoever is signed in and gets them ready for studying offline. */
export async function refreshCloud(): Promise<void> {
  await refreshAccount()
  const { userId } = getCloudAccount()
  const mine = await db.classrooms.filter((c) => c.cloud?.userId === userId).toArray()
  await Promise.all(mine.map((c) => runSync(c.id)))
}

/** Now and whenever the browser comes back online. */
export function startCloud(): void {
  if (!hasCloud) return
  // Offline or signed out: what is on the device stays usable.
  const refresh = () => void refreshCloud().catch(() => undefined)
  refresh()
  window.addEventListener('online', refresh)
}
