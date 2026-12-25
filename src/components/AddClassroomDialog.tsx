import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { errorMessage } from '../lib/messages'
import { useAuthState } from '../lib/sync'
import { addClassroom } from '../services/drive/classroomSync'
import { DriveError } from '../services/drive/errors'
import { GoogleConnectButton } from './GoogleConnect'
import { Button, ErrorNote } from './ui'

/**
 * Opens for `?add=1` and for invite links `?addFolder={FOLDER_ID}`, which start by themselves.
 * The parameter stays in the URL until the classroom is added, so it survives sign-in and reloads.
 */
export function AddClassroomDialog() {
  const [params] = useSearchParams()
  const invited = params.get('addFolder')
  if (invited === null && !params.has('add')) return null
  return <OpenDialog key={invited} invited={invited ?? ''} />
}

function OpenDialog({ invited }: { invited: string }) {
  const [link, setLink] = useState(invited)
  const [busy, setBusy] = useState(invited !== '')
  const [error, setError] = useState<unknown>()
  const auth = useAuthState()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const dialog = useRef<HTMLDialogElement>(null)
  const started = useRef(false)

  const close = () => void navigate(pathname, { replace: true })

  const add = async () => {
    try {
      const classroom = await addClassroom(link)
      void navigate(`/classrooms/${classroom.id}/roadmap`, { replace: true })
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }
  const submit = () => {
    setBusy(true)
    setError(undefined)
    return add()
  }

  const onOpen = useEffectEvent(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    if (invited && !started.current) {
      started.current = true
      void add()
    }
  })
  useEffect(() => onOpen(), [])

  const needsSignIn =
    error instanceof DriveError && error.code === 'auth_required' && auth !== 'connected'

  return (
    <dialog
      ref={dialog}
      aria-labelledby="add-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-2xl bg-card p-6 text-ink backdrop:bg-black/50"
    >
      <h2 id="add-title" className="text-lg font-semibold">
        Thêm lớp học từ Google Drive
      </h2>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label className="block text-sm font-medium">
          Link thư mục
          <input
            type="text"
            required
            value={link}
            disabled={busy}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://drive.google.com/drive/folders/..."
            className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-page px-3 text-base font-normal placeholder:text-muted"
          />
        </label>
        {needsSignIn ? (
          <div className="space-y-3 rounded-lg bg-soft p-3 text-sm">
            <p>
              Thư mục này là riêng tư hoặc không tồn tại. Hãy đăng nhập tài khoản Google có quyền
              xem. Ứng dụng chỉ đọc các thư mục lớp học bạn thêm và chỉ ghi vào file tiến độ học
              của lớp.
            </p>
            <GoogleConnectButton label="Đăng nhập rồi thêm lớp" after={submit} />
          </div>
        ) : (
          error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>
            Hủy
          </Button>
          {!needsSignIn && (
            <Button type="submit" disabled={busy}>
              {busy ? 'Đang tải lớp học' : 'Thêm lớp học'}
            </Button>
          )}
        </div>
      </form>
    </dialog>
  )
}
