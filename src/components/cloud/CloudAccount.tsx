import { LogIn } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { errorMessage } from '../../lib/messages'
import { useAction } from '../../lib/useRemote'
import { useClassrooms } from '../../lib/useClassroom'
import { signInUrl, signOutCloud, useCloudAccount } from '../../services/cloud/account'
import { hasCloud } from '../../services/cloud/api'
import { Button, buttonClass, ErrorNote } from '../ui'

export function SignInLink({ label = 'Đăng nhập Google' }: { label?: string }) {
  return (
    <a href={signInUrl()} className={buttonClass()}>
      <LogIn size={16} aria-hidden />
      {label}
    </a>
  )
}

/** Shown while classes of the online store exist here but their owner's session has ended. */
export function CloudBanner() {
  const { isSignedIn } = useCloudAccount()
  const classrooms = useClassrooms()
  if (!hasCloud || isSignedIn || !classrooms?.some((c) => c.mode === 'cloud')) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-warn-soft px-4 py-2 text-sm text-warn-ink">
      <p>Bạn đã ra khỏi lớp online. Bạn vẫn học được, kết quả đang lưu trên máy.</p>
      <SignInLink label="Đăng nhập lại để gửi" />
    </div>
  )
}

const signInErrors: Record<string, string> = {
  state_mismatch: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
  consent_denied: 'Bạn chưa đồng ý trên màn hình của Google.',
}

/** On the first page, where Google sends people back to. */
export function CloudSignIn() {
  const { isSignedIn } = useCloudAccount()
  const [params] = useSearchParams()
  const error = params.get('error')
  if (!hasCloud || (isSignedIn && !error)) return null
  return (
    <section className="mt-6 rounded-2xl border border-line bg-card p-5">
      <h2 className="font-semibold">Lớp học online</h2>
      <p className="mt-1 mb-4 text-sm text-muted">
        Vào lớp bằng link mời của chủ lớp, hoặc đăng nhập để mở lại các lớp của bạn. Ứng dụng không
        xin quyền Drive.
      </p>
      <SignInLink />
      {error && (
        <div className="mt-3">
          <ErrorNote>{signInErrors[error] ?? 'Google từ chối đăng nhập. Hãy thử lại.'}</ErrorNote>
        </div>
      )}
    </section>
  )
}

/** Whoever teaches connects Drive on the page for creating classes. */
export function CreateOnline() {
  const { isSignedIn, canCreate } = useCloudAccount()
  if (!hasCloud || !isSignedIn || !canCreate) return null
  return (
    <p className="mt-6 text-sm text-muted">
      Bạn muốn mở lớp của mình?{' '}
      <a href="/owner/" className="font-medium text-accent-ink underline">
        Tạo lớp online
      </a>
    </p>
  )
}

export function CloudAccountSettings() {
  const { isSignedIn, email } = useCloudAccount()
  const { busy, error, run } = useAction()
  return (
    <>
      <p className="text-sm break-words">
        {isSignedIn ? `Đang đăng nhập với ${email}.` : 'Chưa đăng nhập.'}
      </p>
      <p className="text-sm text-muted">
        Dùng cho các lớp vào bằng link mời. Khi đăng xuất, các lớp này được xóa khỏi máy; kết quả đã
        gửi vẫn còn, kết quả chưa gửi được giữ lại trên máy.
      </p>
      {isSignedIn ? (
        <Button variant="secondary" disabled={busy} onClick={() => void run(signOutCloud)}>
          Đăng xuất
        </Button>
      ) : (
        <SignInLink />
      )}
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </>
  )
}
