import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { errorMessage } from '../../lib/messages'
import { useAction, useRemote } from '../../lib/useRemote'
import { signInUrl, useCloudAccount } from '../../services/cloud/account'
import { hasCloud } from '../../services/cloud/api'
import { joinClass, showInvite } from '../../services/cloud/classes'
import { Button, buttonClass, ErrorNote } from '../ui'

/** Opens for invite links, `?join={code}`. The code comes back in the URL after signing in. */
export function JoinDialog() {
  const [params] = useSearchParams()
  const code = params.get('join')
  return hasCloud && code ? <OpenDialog key={code} code={code} /> : null
}

function OpenDialog({ code }: { code: string }) {
  const { data: invite, error: missing } = useRemote(() => showInvite(code), code)
  const { busy, error: refused, run } = useAction()
  const { isSignedIn, email } = useCloudAccount()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const close = () => void navigate(pathname, { replace: true })
  const join = () =>
    run(async () => {
      const id = await joinClass(code)
      void navigate(`/classrooms/${id}/roadmap`, { replace: true })
    })
  const error = missing ?? refused

  return (
    <dialog
      ref={dialog}
      aria-labelledby="join-title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-2xl bg-card p-6 text-ink backdrop:bg-black/50"
    >
      <h2 id="join-title" className="text-lg font-semibold break-words">
        {invite ? `Vào lớp ${invite.title}` : 'Lời mời vào lớp'}
      </h2>
      <div className="mt-4 space-y-4 text-sm">
        {!invite && !missing && <p className="text-muted">Đang mở lời mời.</p>}
        {invite && (
          <>
            {invite.owner_name && <p>Chủ lớp: {invite.owner_name}</p>}
            <p>
              Khi vào lớp, <strong>chủ lớp xem được Gmail và kết quả học của bạn</strong>. Gemini của
              chủ lớp đọc dữ liệu này để soạn bài. Bạn rời lớp được bất cứ lúc nào, khi đó kết quả
              trong kho online bị xóa.
            </p>
            {isSignedIn && <p className="break-all text-muted">Tài khoản: {email}</p>}
          </>
        )}
        {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={close}>
          Để sau
        </Button>
        {invite && isSignedIn && (
          <Button disabled={busy} onClick={() => void join()}>
            {busy ? 'Đang vào lớp' : 'Vào lớp'}
          </Button>
        )}
        {invite && !isSignedIn && (
          <a href={signInUrl(code)} className={buttonClass()}>
            Đăng nhập Google để vào lớp
          </a>
        )}
      </div>
    </dialog>
  )
}
