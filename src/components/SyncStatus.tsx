import { Check, CircleAlert, CloudOff, CloudUpload, RefreshCw } from 'lucide-react'
import { errorMessage, timeAgo } from '../lib/messages'
import { useCloudAccount } from '../services/cloud/account'
import { needsSession, useAuthState, useSyncActivity } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import { DriveError } from '../services/drive/errors'
import { creationOf } from '../services/planned/state'
import { hasSession, syncsProgress } from '../services/drive/progressSync'

export function SyncStatus({ view }: { view: ClassroomView }) {
  const { classroom, unsent } = view
  const { syncing, error } = useSyncActivity(classroom.id)
  const auth = useAuthState()
  // Shows again when the session of the online store ends or comes back.
  useCloudAccount()

  const status = () => {
    const creation = classroom.planned && creationOf(classroom.planned)
    if (syncing && creation) {
      const text = `Đang tạo file ${creation.created}/${creation.total}`
      return { Icon: RefreshCw, text, spin: true }
    }
    if (syncing) return { Icon: RefreshCw, text: 'Đang đồng bộ', spin: true }
    if (needsSession(classroom) && auth !== 'connected') {
      return { Icon: CloudOff, text: 'Chờ kết nối lại Google' }
    }
    if (classroom.mode === 'cloud' && !hasSession(classroom)) {
      return { Icon: CloudOff, text: unsent ? `${unsent} kết quả chờ đăng nhập để gửi` : 'Chờ đăng nhập lại' }
    }
    // What is on the device stays usable, and is sent by itself later.
    if (error instanceof DriveError && error.code === 'network' && classroom.lastSyncedAt) {
      const saved = syncsProgress(classroom) && unsent > 0
      return {
        Icon: CloudOff,
        text: saved
          ? `Đang mất mạng. ${unsent} kết quả đã lưu trên máy, sẽ tự gửi khi có mạng`
          : 'Đang mất mạng. Bạn vẫn học được bài đã tải',
      }
    }
    if (error !== undefined) return { Icon: CircleAlert, text: errorMessage(error) }
    if (classroom.problems.length) {
      return { Icon: CircleAlert, text: `${classroom.problems.length} file bị lỗi` }
    }
    if (classroom.mode === 'google' && classroom.locked?.length) {
      return { Icon: CircleAlert, text: `${classroom.locked.length} file chờ bạn cho phép` }
    }
    if (syncsProgress(classroom) && unsent) {
      return { Icon: CloudUpload, text: `${unsent} thay đổi chờ gửi` }
    }
    if (creation) return { Icon: CircleAlert, text: 'Chưa tạo xong file của lớp' }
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
