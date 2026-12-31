import { db } from '../services/cache/db'
import { getCloudAccount, refreshAccount } from '../services/cloud/account'
import { hasCloud } from '../services/cloud/api'
import { refreshNotices } from '../services/cloud/notices'
import { runSync } from './sync'

/** Lists the classes of whoever is signed in and gets them ready for studying offline. */
export async function refreshCloud(): Promise<void> {
  await refreshAccount()
  // The classes matter more than the bell.
  void refreshNotices().catch(() => undefined)
  const { userId } = getCloudAccount()
  const mine = await db.classrooms.filter((c) => c.cloud?.userId === userId).toArray()
  await Promise.all(mine.map((c) => runSync(c.id)))
}

/** How often the bell looks for news while the app is on screen. Everyone shares the free allowance. */
const NEWS_EVERY_MS = 10 * 60_000

/** Now and whenever the browser comes back online. */
export function startCloud(): void {
  if (!hasCloud) return
  // Offline or signed out: what is on the device stays usable.
  const refresh = () => void refreshCloud().catch(() => undefined)
  refresh()
  window.addEventListener('online', refresh)

  let lastLook = Date.now()
  const look = () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastLook < NEWS_EVERY_MS) return
    lastLook = Date.now()
    void refreshNotices().catch(() => undefined)
  }
  document.addEventListener('visibilitychange', look)
  setInterval(look, 60_000)
}
