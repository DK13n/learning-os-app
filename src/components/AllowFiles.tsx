import { FileLock2 } from 'lucide-react'
import { useState } from 'react'
import { errorMessage } from '../lib/messages'
import { useAuthState, useSyncActivity } from '../lib/sync'
import type { ClassroomView } from '../lib/useClassroom'
import { DriveError } from '../services/drive/errors'
import { allowNewFiles, openPrivateFolder } from '../services/drive/linkFiles'
import { Button, ErrorNote } from './ui'

/**
 * For private classrooms: Google lets the app open a new file only after the learner chose it.
 * Shown while files are waiting, or when this account has not chosen any file of the class.
 */
export function AllowFiles({ view }: { view: ClassroomView }) {
  const { id, mode, locked = [] } = view.classroom
  const { syncing, error: syncError } = useSyncActivity(id)
  const auth = useAuthState()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()

  const isClosed = syncError instanceof DriveError && syncError.code === 'private_folder'
  if (mode !== 'google' || auth !== 'connected' || (!isClosed && !locked.length)) return null

  const allow = async () => {
    setBusy(true)
    setError(undefined)
    try {
      await (isClosed ? openPrivateFolder(id) : allowNewFiles(id))
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-3 rounded-2xl bg-accent-soft p-4 text-sm">
      <p className="flex gap-2">
        <FileLock2 size={18} aria-hidden className="mt-0.5 shrink-0 text-accent-ink" />
        <span>
          {isClosed
            ? 'Tài khoản Google này chưa cho phép ứng dụng mở lớp. Hãy chọn lại các file của lớp.'
            : `Lớp có ${locked.length} file ứng dụng chưa được phép mở. Bấm nút dưới rồi chọn tất cả file hiện ra.`}
        </span>
      </p>
      <Button disabled={busy || syncing} onClick={() => void allow()}>
        {busy ? 'Đang chờ Google' : isClosed ? 'Chọn file của lớp' : 'Cho phép mở file mới'}
      </Button>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      {!busy && locked.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center">Xem tên file</summary>
          <ul className="list-disc space-y-1 pl-5 break-all">
            {locked.map((file) => (
              <li key={file.fileId}>{file.filename}</li>
            ))}
          </ul>
          <p className="mt-2 text-muted">
            Nếu cửa sổ Google không hiện một file, có thể file đó đã bị xóa hoặc chưa được chia sẻ
            với tài khoản này.
          </p>
        </details>
      )}
    </div>
  )
}
