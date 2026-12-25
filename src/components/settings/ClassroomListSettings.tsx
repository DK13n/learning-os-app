import { Download, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { errorMessage } from '../../lib/messages'
import { useAuthState } from '../../lib/sync'
import { useClassrooms } from '../../lib/useClassroom'
import {
  importClassroomList,
  parseClassroomList,
  toClassroomList,
  type ClassroomList,
  type ImportOutcome,
} from '../../services/drive/classroomList'
import { DriveError } from '../../services/drive/errors'
import { GoogleConnectButton } from '../GoogleConnect'
import { Button, ErrorNote } from '../ui'

const statusLabels = { added: 'Đã thêm', existing: 'Đã có sẵn', failed: 'Chưa thêm được' }

export function ClassroomListSettings() {
  const classrooms = useClassrooms() ?? []
  const auth = useAuthState()
  const file = useRef<HTMLInputElement>(null)
  const [list, setList] = useState<ClassroomList>()
  const [busy, setBusy] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [outcomes, setOutcomes] = useState<ImportOutcome[]>([])
  const exported = toClassroomList(classrooms)

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = 'learning-os-classrooms.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  const run = async (next: ClassroomList) => {
    setBusy(true)
    setOutcomes(await importClassroomList(next))
    setBusy(false)
  }
  const read = async (chosen: File) => {
    const next = parseClassroomList(await chosen.text())
    setList(next)
    setInvalid(!next)
    setOutcomes([])
    if (next) await run(next)
  }
  const needsSignIn =
    auth !== 'connected' &&
    outcomes.some((o) => o.error instanceof DriveError && o.error.code === 'auth_required')

  return (
    <>
      <p className="text-sm text-muted">
        Chuyển các lớp sang máy khác bằng một file. File chỉ chứa tên và link lớp, không có tiến độ
        hay khóa API.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={!exported.classrooms.length} onClick={download}>
          <Download size={16} aria-hidden />
          Xuất {exported.classrooms.length} lớp
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => file.current?.click()}>
          <Upload size={16} aria-hidden />
          {busy ? 'Đang nhập' : 'Nhập từ file'}
        </Button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          aria-label="File danh sách lớp"
          className="hidden"
          onChange={(e) => {
            const chosen = e.target.files?.[0]
            // Cleared so that picking the same file again still counts as a change.
            e.target.value = ''
            if (chosen) void read(chosen)
          }}
        />
      </div>
      {invalid && <ErrorNote>File này không phải danh sách lớp của Learning OS.</ErrorNote>}
      {outcomes.length > 0 && (
        <ul role="status" className="space-y-2 text-sm">
          {outcomes.map(({ title, status, error }, i) => (
            <li key={i} className="rounded-lg border border-line bg-card p-3">
              <span className="font-medium">{title}</span>: {statusLabels[status]}
              {error !== undefined && <p className="text-bad-ink">{errorMessage(error)}</p>}
            </li>
          ))}
        </ul>
      )}
      {needsSignIn && list && (
        <GoogleConnectButton label="Đăng nhập rồi nhập lại" after={() => run(list)} />
      )}
    </>
  )
}
