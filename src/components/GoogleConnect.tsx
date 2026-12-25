import { LogIn, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errorMessage } from '../lib/messages'
import { connectGoogle, needsSession, useAuthState } from '../lib/sync'
import { useClassrooms } from '../lib/useClassroom'
import { preloadGoogleAuth } from '../services/drive/googleAuth'
import { Button, ErrorNote } from './ui'

/** Signs in, or renews an expired session, then runs `after`. */
export function GoogleConnectButton({
  label,
  after,
}: {
  label?: string
  after?: () => void | Promise<void>
}) {
  const auth = useAuthState()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()

  useEffect(() => {
    // Offline is fine here: the click will load it again and report the failure.
    preloadGoogleAuth().catch(() => undefined)
  }, [])

  const connect = async () => {
    setBusy(true)
    setError(undefined)
    try {
      await connectGoogle()
      await after?.()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  const Icon = auth === 'expired' ? RefreshCw : LogIn
  return (
    <div className="space-y-2">
      <Button onClick={connect} disabled={busy}>
        <Icon size={16} aria-hidden className={busy ? 'animate-pulse' : ''} />
        {busy
          ? 'Đang kết nối'
          : (label ?? (auth === 'expired' ? 'Kết nối lại để đồng bộ' : 'Đăng nhập Google'))}
      </Button>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </div>
  )
}

/** Shown while Google classrooms exist but cannot sync; studying continues regardless. */
export function ReconnectBanner() {
  const auth = useAuthState()
  const classrooms = useClassrooms()
  if (auth === 'connected' || !classrooms?.some(needsSession)) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-warn-soft px-4 py-2 text-sm text-warn-ink">
      <p>Chưa kết nối Google. Bạn vẫn học được, tiến độ đang lưu trên máy.</p>
      <GoogleConnectButton label="Kết nối lại để đồng bộ" />
    </div>
  )
}
