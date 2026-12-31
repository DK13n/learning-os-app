import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router'
import { formatBytes } from '../../lib/messages'
import { withParam } from '../../lib/panels'
import { cacheBytes, db } from '../../services/cache/db'
import { Button, buttonClass } from '../ui'

export function StorageSettings() {
  const usage = useLiveQuery(async () => {
    const classrooms = await db.classrooms.orderBy('addedAt').toArray()
    return {
      classrooms: await Promise.all(
        classrooms.map(async ({ id, title }) => ({ id, title, bytes: await cacheBytes(id) })),
      ),
      lookups: await db.toolCache.count(),
      notes: await db.notes.count(),
    }
  })
  const [confirming, setConfirming] = useState(false)
  if (!usage) return null
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-card px-3 text-sm">
      {usage.classrooms.map(({ id, title, bytes }) => (
        <li key={id} className="flex items-center justify-between gap-3 py-2">
          <span className="min-w-0 break-words">
            {title}
            <span className="block text-muted">{formatBytes(bytes)}</span>
          </span>
          <Link
            to={withParam('', 'details', id)}
            aria-label={`Quản lý ${title}`}
            className={buttonClass('secondary')}
          >
            Quản lý
          </Link>
        </li>
      ))}
      <li className="flex items-center justify-between gap-3 py-2">
        <span>
          Từ đã tra và bản dịch
          <span className="block text-muted">{usage.lookups} mục</span>
        </span>
        <Button
          variant="secondary"
          disabled={!usage.lookups}
          aria-label="Xóa từ đã tra và bản dịch"
          onClick={() => void db.toolCache.clear()}
        >
          Xóa
        </Button>
      </li>
      <li className="flex flex-wrap items-center justify-between gap-3 py-2">
        <span className="min-w-0">
          Sổ tay
          <span className="block text-muted">
            {confirming
              ? 'Xóa hết sổ tay của mọi lớp? Không lấy lại được.'
              : `${usage.notes} mục, gồm cả của lớp đã gỡ`}
          </span>
        </span>
        {confirming ? (
          <span className="flex gap-2">
            <Button
              variant="danger"
              onClick={() => void db.notes.clear().then(() => setConfirming(false))}
            >
              Xóa hết
            </Button>
            <Button variant="secondary" onClick={() => setConfirming(false)}>
              Giữ lại
            </Button>
          </span>
        ) : (
          <Button
            variant="secondary"
            disabled={!usage.notes}
            aria-label="Xóa sổ tay"
            onClick={() => setConfirming(true)}
          >
            Xóa
          </Button>
        )}
      </li>
    </ul>
  )
}
