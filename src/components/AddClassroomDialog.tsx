import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { errorMessage } from '../lib/messages'
import { useAuthState } from '../lib/sync'
import { hasCloud } from '../services/cloud/api'
import { addClassroom } from '../services/drive/classroomSync'
import { DriveError } from '../services/drive/errors'
import { openPrivateFolder } from '../services/drive/linkFiles'
import { GoogleConnectButton } from './GoogleConnect'
import { Button, ErrorNote } from './ui'

// Carries the checks for every kind of class file.
const PrivateClassSection = lazy(() =>
  import('./planned/PrivateClassSection').then((m) => ({ default: m.PrivateClassSection })),
)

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
  /** The folder turned out to be private, and this session opens only chosen files. */
  const [choosing, setChoosing] = useState(false)
  const auth = useAuthState()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const dialog = useRef<HTMLDialogElement>(null)
  const started = useRef(false)

  const close = () => void navigate(pathname, { replace: true })

  const add = async (open: (link: string) => Promise<{ id: string }> = addClassroom) => {
    try {
      const classroom = await open(link)
      void navigate(`/classrooms/${classroom.id}/roadmap`, { replace: true })
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }
  const submit = async () => {
    const code = hasCloud && URL.canParse(link) && new URL(link).searchParams.get('join')
    if (code) return navigate(`/?join=${encodeURIComponent(code)}`, { replace: true })
    setBusy(true)
    setError(undefined)
    return add()
  }
  /** A modal dialog would cover Google's window and block clicks on it. */
  const aside = async <T,>(work: () => Promise<T>): Promise<T> => {
    dialog.current?.close()
    try {
      return await work()
    } finally {
      if (dialog.current && !dialog.current.open) dialog.current.showModal()
    }
  }
  const chooseFiles = async () => {
    setBusy(true)
    setChoosing(true)
    setError(undefined)
    await aside(() => add(openPrivateFolder))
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
  const isPrivate = error instanceof DriveError && error.code === 'private_folder'
  const mustChoose = !needsSignIn && (isPrivate || choosing)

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
        Thêm lớp học
      </h2>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <label className="block text-sm font-medium">
          {hasCloud ? 'Link mời hoặc link thư mục Google Drive' : 'Link thư mục Google Drive'}
          <input
            type="text"
            required
            value={link}
            disabled={busy}
            onChange={(e) => {
              setLink(e.target.value)
              setError(undefined)
              setChoosing(false)
            }}
            placeholder="https://drive.google.com/drive/folders/..."
            className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-page px-3 text-base font-normal placeholder:text-muted"
          />
        </label>
        {needsSignIn ? (
          <div className="space-y-3 rounded-lg bg-soft p-3 text-sm">
            <p>
              Lớp này đang riêng tư hoặc link chưa đúng. Nếu là lớp của bạn, hãy đăng nhập bằng tài
              khoản Google đã tạo lớp.
            </p>
            <GoogleConnectButton label="Đăng nhập rồi thêm lớp" after={submit} />
          </div>
        ) : (
          error !== undefined && !isPrivate && <ErrorNote>{errorMessage(error)}</ErrorNote>
        )}
        {mustChoose && (
          <div className="space-y-3 rounded-lg bg-soft p-3 text-sm">
            <p>
              Đây là lớp kiểu cũ và đang riêng tư. Hãy cho phép ứng dụng mở các file của lớp trong cửa sổ Google:
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                Chọn file <strong className="break-all">00_Registry_Index.json</strong>.
              </li>
              <li>
                Ở cửa sổ tiếp theo, chọn <strong>tất cả</strong> file hiện ra. Trên máy tính, bấm file
                đầu rồi giữ Shift và bấm file cuối.
              </li>
            </ol>
            <p className="text-muted">
              Ứng dụng không xem được file khác trong Drive. Nếu không thấy file, hãy kiểm tra link và
              tài khoản Google đang dùng.
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={close}>
            Hủy
          </Button>
          {mustChoose && (
            <Button disabled={busy} onClick={() => void chooseFiles()}>
              {busy ? 'Đang mở lớp học' : 'Chọn file của lớp'}
            </Button>
          )}
          {!needsSignIn && !mustChoose && (
            <Button type="submit" disabled={busy}>
              {busy ? 'Đang tải lớp học' : 'Thêm lớp học'}
            </Button>
          )}
        </div>
      </form>
      {!invited && (
        <div className="mt-6 border-t border-line pt-5">
          <Suspense fallback={<p className="text-sm text-muted">Đang tải.</p>}>
            <PrivateClassSection
              aside={aside}
              onOpened={(id) => void navigate(`/classrooms/${id}/roadmap`, { replace: true })}
            />
          </Suspense>
        </div>
      )}
    </dialog>
  )
}
