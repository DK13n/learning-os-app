import { Bell as BellIcon, BookOpen, Megaphone, MessageSquare, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { errorMessage, timeAgo } from '../../lib/messages'
import { useCloudAccount } from '../../services/cloud/account'
import { hasCloud } from '../../services/cloud/api'
import {
  isUnread,
  markNoticesRead,
  noticePath,
  refreshNotices,
  useNotices,
  type Notice,
} from '../../services/cloud/notices'
import { Popover } from '../Popover'
import { ErrorNote } from '../ui'

const icons = { message: Megaphone, lesson: BookOpen, join: UserPlus, feedback: MessageSquare }
const titles = {
  message: 'Chủ lớp nhắn',
  lesson: 'Có bài mới',
  join: 'Người học mới',
  feedback: 'Góp ý chờ duyệt',
}

/** News from the online classes, for whoever is signed in to them. */
export function Bell({ className, label }: { className: string; label?: string }) {
  const { userId, isSignedIn } = useCloudAccount()
  const { items, read_at } = useNotices(userId)
  if (!hasCloud || !isSignedIn) return null
  const unread = items.filter((item) => isUnread(item, read_at)).length
  return (
    <Popover
      label={unread ? `Thông báo, ${unread} tin mới` : 'Thông báo'}
      width={360}
      className={className}
      button={
        <>
          <span className="relative">
            <BellIcon size={20} aria-hidden />
            {unread > 0 && (
              <span
                aria-hidden
                className="absolute -top-2 -right-2 min-w-4.5 rounded-full bg-accent px-1 text-center text-[11px] leading-4.5 font-semibold text-on-accent"
              >
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </span>
          {label}
        </>
      }
    >
      <Notices items={items} readAt={read_at} userId={userId} />
    </Popover>
  )
}

function Notices({ items, readAt, userId }: { items: Notice[]; readAt: string; userId: string }) {
  // Opening the list marks all as seen, but what was new stays marked while it is open.
  const [seenBefore] = useState(readAt)
  const [error, setError] = useState<unknown>()
  useEffect(() => {
    let stale = false
    refreshNotices()
      .then(markNoticesRead)
      .catch((e: unknown) => {
        if (!stale) setError(e)
      })
    return () => {
      stale = true
    }
  }, [])

  return (
    <section aria-label="Thông báo" className="p-1.5 text-sm">
      <h2 className="px-2.5 py-2 font-semibold">Thông báo</h2>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      {!items.length && (
        <p className="px-2.5 pb-3 text-muted">
          Chưa có gì mới. Bài mới và tin nhắn của chủ lớp sẽ hiện ở đây.
        </p>
      )}
      <ul>
        {items.map((item) => {
          const Icon = icons[item.kind]
          return (
            <li key={`${item.class_id}/${item.notice_id}`}>
              <Link
                to={noticePath(item, userId)}
                className="flex gap-3 rounded-lg px-2.5 py-2.5 hover:bg-soft"
              >
                <Icon size={18} aria-hidden className="mt-0.5 shrink-0 text-muted" />
                <span className="min-w-0 flex-1 break-words">
                  <span className="block font-medium">
                    {titles[item.kind]}
                    {isUnread(item, seenBefore) && (
                      <span className="ml-2 inline-block size-2 rounded-full bg-accent align-middle">
                        <span className="sr-only">, mới</span>
                      </span>
                    )}
                  </span>
                  <span className="block whitespace-pre-wrap">
                    {item.kind === 'feedback' ? `${item.body} góp ý đang chờ bạn duyệt` : item.body}
                  </span>
                  <span className="block text-muted">
                    {item.class_title}, {timeAgo(item.created_at)}
                  </span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="px-2.5 py-2 text-muted">
        Mỗi lớp có công tắc tắt chuông riêng trong Quản lý lớp.
      </p>
    </section>
  )
}
