import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { CloudAccountSettings } from '../components/cloud/CloudAccount'
import { GoogleConnectButton } from '../components/GoogleConnect'
import { AiSettings } from '../components/settings/AiSettings'
import { ClassroomListSettings } from '../components/settings/ClassroomListSettings'
import { SpeechSettings } from '../components/settings/SpeechSettings'
import { StorageSettings } from '../components/settings/StorageSettings'
import { TranslateSettings } from '../components/settings/TranslateSettings'
import { ThemeToggle } from '../components/ThemeToggle'
import { Button } from '../components/ui'
import { useAuthState } from '../lib/sync'
import { hasCloud } from '../services/cloud/api'
import { getGoogleClientIdOverride, setGoogleClientIdOverride } from '../services/drive/config'
import {
  forgetAccessToken,
  getAccountEmail,
  hasFullAccess,
  signOut,
} from '../services/drive/googleAuth'

export function SettingsPage() {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [hash])
  return (
    <>
      <h1 className="text-2xl font-bold">Cài đặt</h1>
      <div className="mt-6 max-w-xl space-y-10">
        {hasCloud && (
          <Section title="Lớp học online">
            <CloudAccountSettings />
          </Section>
        )}
        <Section title={hasCloud ? 'Google Drive' : 'Tài khoản Google'}>
          <Account />
        </Section>
        <Section title="Giao diện">
          <ThemeToggle />
        </Section>
        <Section title="Gia sư AI" id="ai">
          <AiSettings />
        </Section>
        <Section title="Đọc thành tiếng">
          <SpeechSettings />
        </Section>
        <Section title="Dịch">
          <TranslateSettings />
        </Section>
        <Section title="Danh sách lớp học">
          <ClassroomListSettings />
        </Section>
        <Section title="Dung lượng trên máy">
          <StorageSettings />
        </Section>
        <Section title="Google Client ID">
          <ClientIdForm />
        </Section>
      </div>
    </>
  )
}

function Account() {
  const auth = useAuthState()
  const email = getAccountEmail()
  return (
    <>
      <p className="text-sm break-words">
        {auth === 'connected' && `Đã kết nối${email && ` với ${email}`}.`}
        {auth === 'expired' && `Phiên${email && ` của ${email}`} đã hết hạn sau khoảng một giờ.`}
        {auth === 'signed_out' && 'Chưa đăng nhập.'}
      </p>
      <p className="text-sm text-muted">
        {hasFullAccess()
          ? 'Client ID riêng cho phép ứng dụng mở mọi file trong Drive của bạn. Ứng dụng chỉ đọc các thư mục lớp bạn thêm, chỉ ghi file tiến độ và cài đặt thông báo của lớp.'
          : 'Đăng nhập để mở lớp riêng tư và lưu tiến độ lên Drive. Ứng dụng chỉ mở được những file bạn chọn trong cửa sổ của Google. Lớp mẫu không cần đăng nhập.'}
      </p>
      <div className="flex flex-wrap items-start gap-2">
        {auth !== 'connected' && <GoogleConnectButton />}
        {auth !== 'signed_out' && (
          <Button variant="secondary" onClick={() => void signOut().catch(() => undefined)}>
            Ngắt kết nối
          </Button>
        )}
      </div>
      <Link
        to="/privacy"
        className="inline-flex min-h-11 items-center text-sm text-accent-ink underline"
      >
        Chính sách quyền riêng tư
      </Link>
    </>
  )
}

function ClientIdForm() {
  const [value, setValue] = useState(getGoogleClientIdOverride)
  const [saved, setSaved] = useState(false)
  const hasDefault = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID)
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        const before = getGoogleClientIdOverride()
        setGoogleClientIdOverride(value)
        // The old session belongs to the other Client ID and may have different access.
        if (getGoogleClientIdOverride() !== before) forgetAccessToken()
        setSaved(true)
      }}
    >
      <label className="block text-sm">
        <span className="text-muted">
          {hasDefault
            ? 'Không bắt buộc. Với Client ID riêng, bạn không phải cho phép từng bài mới, nhưng ứng dụng xin quyền xem và sửa toàn bộ Drive của bạn.'
            : 'Ứng dụng chưa có Client ID mặc định. Hãy nhập Client ID của bạn để đăng nhập được. Khi đó ứng dụng xin quyền xem và sửa toàn bộ Drive.'}
        </span>
        <input
          type="text"
          aria-label="Google Client ID"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setSaved(false)
          }}
          placeholder="...apps.googleusercontent.com"
          className="mt-2 block min-h-11 w-full rounded-lg border border-line bg-card px-3 text-base placeholder:text-muted"
        />
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary">
          Lưu
        </Button>
        <span role="status" className="text-sm text-muted">
          {saved && 'Đã lưu.'}
        </span>
      </div>
    </form>
  )
}

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-4 space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}
