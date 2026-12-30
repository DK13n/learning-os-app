import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { hasCloud } from '../services/cloud/api'
import { Button, ErrorNote } from './ui'

// Carries the checks for every kind of class file.
const PrivateClassSection = lazy(() =>
  import('./planned/PrivateClassSection').then((m) => ({ default: m.PrivateClassSection })),
)

/** Opens for `?add=1`. */
export function AddClassroomDialog() {
  const [params] = useSearchParams()
  return params.has('add') ? <OpenDialog /> : null
}

function OpenDialog() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const dialog = useRef<HTMLDialogElement>(null)

  const close = () => void navigate(pathname, { replace: true })

  /** A modal dialog would cover Google's window and block clicks on it. */
  const aside = async <T,>(work: () => Promise<T>): Promise<T> => {
    dialog.current?.close()
    try {
      return await work()
    } finally {
      if (dialog.current && !dialog.current.open) dialog.current.showModal()
    }
  }

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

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
      <h2 id="add-title" className="mb-4 text-lg font-semibold">
        Thêm lớp học
      </h2>
      <Suspense fallback={<p className="text-sm text-muted">Đang tải.</p>}>
        <PrivateClassSection
          aside={aside}
          onOpened={(id) => void navigate(`/classrooms/${id}/roadmap`, { replace: true })}
        />
      </Suspense>
      {hasCloud && <InviteForm />}
      <div className="mt-6 flex justify-end">
        <Button variant="secondary" onClick={close}>
          Đóng
        </Button>
      </div>
    </dialog>
  )
}

/** For people who got a link to an online class. */
function InviteForm() {
  const [link, setLink] = useState('')
  const [isWrong, setIsWrong] = useState(false)
  const navigate = useNavigate()
  return (
    <form
      className="mt-6 space-y-3 border-t border-line pt-5"
      onSubmit={(e) => {
        e.preventDefault()
        const url = link.trim()
        const code = URL.canParse(url) && new URL(url).searchParams.get('join')
        if (code) void navigate(`/?join=${encodeURIComponent(code)}`, { replace: true })
        else setIsWrong(true)
      }}
    >
      <h3 className="font-semibold">Vào lớp online bằng link mời</h3>
      <div className="flex gap-2">
        <input
          type="text"
          required
          aria-label="Link mời"
          value={link}
          onChange={(e) => {
            setLink(e.target.value)
            setIsWrong(false)
          }}
          placeholder="Dán link chủ lớp gửi"
          className="block min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-page px-3 text-base placeholder:text-muted"
        />
        <Button type="submit" variant="secondary">
          Vào lớp
        </Button>
      </div>
      {isWrong && <ErrorNote>Đây không phải link mời của lớp online.</ErrorNote>}
    </form>
  )
}
