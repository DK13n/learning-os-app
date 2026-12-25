import { Check, CircleAlert, CloudOff, CloudUpload, RefreshCw } from 'lucide-react'
import { errorMessage, timeAgo } from '../lib/messages'
import { needsSession, useAuthState, useSyncActivity } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import { syncsProgress } from '../services/drive/progressSync'

export function SyncStatus({ view }: { view: ClassroomView }) {
  const { classroom, unsent } = view
  const { syncing, error } = useSyncActivity(classroom.id)
  const auth = useAuthState()

  const status = () => {
    if (syncing) return { Icon: RefreshCw, text: 'Đang đồng bộ', spin: true }
    if (needsSession(classroom) && auth !== 'connected') {
      return { Icon: CloudOff, text: 'Chờ kết nối lại Google' }
    }
    if (error !== undefined) return { Icon: CircleAlert, text: errorMessage(error) }
    if (classroom.problems.length) {
      return { Icon: CircleAlert, text: `${classroom.problems.length} file bị lỗi` }
    }
    if (syncsProgress(classroom) && unsent) {
      return { Icon: CloudUpload, text: `${unsent} thay đổi chờ gửi` }
    }
    if (!classroom.lastSyncedAt) return { Icon: CloudOff, text: 'Chưa đồng bộ xong' }
    return { Icon: Check, text: `Đồng bộ ${timeAgo(classroom.lastSyncedAt)}` }
  }
  const { Icon, text, spin } = { spin: false, ...status() }
  return (
    <span className="inline-flex items-start gap-1.5 text-sm text-muted">
      <Icon size={16} aria-hidden className={`mt-0.5 shrink-0 ${spin ? 'animate-spin' : ''}`} />
      {text}
    </span>
  )
}
