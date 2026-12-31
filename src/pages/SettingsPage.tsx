import {
  Bot,
  Cloud,
  Database,
  HardDrive,
  KeyRound,
  Languages,
  ListChecks,
  Music,
  Palette,
  Shapes,
  Sparkles,
  SunMoon,
  UserRound,
  Volume2,
} from 'lucide-react'
import { Tile } from '../components/Art'
import { useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { CloudAccountSettings } from '../components/cloud/CloudAccount'
import { GoogleConnectButton } from '../components/GoogleConnect'
import { InfoTip } from '../components/Popover'
import { AiSettings } from '../components/settings/AiSettings'
import { ClassroomListSettings } from '../components/settings/ClassroomListSettings'
import { EffectSettings } from '../components/settings/EffectSettings'
import { LookSettings } from '../components/settings/LookSettings'
import { SoundSettings } from '../components/settings/SoundSettings'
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

const groups = [
  { slug: 'account', label: 'Tài khoản', Icon: UserRound, Content: AccountGroup },
  { slug: 'display', label: 'Giao diện và giọng đọc', Icon: Palette, Content: DisplayGroup },
  { slug: 'study', label: 'Công cụ học', Icon: Bot, Content: StudyGroup },
  { slug: 'data', label: 'Dữ liệu và nâng cao', Icon: Database, Content: DataGroup },
]

export function SettingsPage() {
  const { group } = useParams()
  const open = groups.find((g) => g.slug === group)
  if (!open) return <Navigate replace to="/settings/account" />
  return (
    <>
      <h1 className="text-2xl font-bold">Cài đặt</h1>
      <nav aria-label="Nhóm cài đặt" className="mt-6 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {groups.map(({ slug, label, Icon }) => (
          <Link
            key={slug}
            to={`/settings/${slug}`}
            replace
            aria-current={slug === group ? 'page' : undefined}
            className="btn flex min-h-12 items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-sm hover:border-accent aria-[current=page]:border-accent aria-[current=page]:bg-accent-soft aria-[current=page]:font-medium aria-[current=page]:text-accent-ink"
          >
            <Icon size={18} aria-hidden className="shrink-0" />
            {label}
          </Link>
        ))}
      </nav>
      <div className="mt-6 max-w-2xl space-y-6">
        <open.Content />
      </div>
    </>
  )
}

function AccountGroup() {
  return (
    <>
      {hasCloud && (
        <Section
          Icon={Cloud}
          tone={1}
          title="Lớp học online"
          tip={
            <>
              <p>Tài khoản này dùng cho các lớp bạn vào bằng link mời, và không xin quyền Drive.</p>
              <p>
                Khi đăng xuất, kết quả đã gửi vẫn còn trong lớp, kết quả chưa gửi được giữ lại trên
                máy.
              </p>
            </>
          }
        >
          <CloudAccountSettings />
        </Section>
      )}
      <Section
        Icon={HardDrive}
        tone={2}
        title={hasCloud ? 'Google Drive' : 'Tài khoản Google'}
        tip={
          <p>
            Kết nối để tạo và mở lớp riêng tư, là lớp có file nằm trong Drive của bạn. Lớp mẫu không
            cần kết nối.
          </p>
        }
      >
        <Account />
      </Section>
    </>
  )
}

function DisplayGroup() {
  return (
    <>
      <Section
        Icon={Shapes}
        tone={3}
        title="Phong cách"
        tip={<p>Đổi màu sắc và họa tiết của cả app. Bài học và tiến độ không thay đổi.</p>}
      >
        <LookSettings />
      </Section>
      <Section
        Icon={SunMoon}
        tone={4}
        title="Sáng và tối"
        tip={<p>Theo máy nghĩa là app tự đổi sáng hoặc tối cùng điện thoại hay máy tính của bạn.</p>}
      >
        <ThemeToggle />
      </Section>
      <Section
        Icon={Sparkles}
        tone={1}
        title="Hiệu ứng"
        tip={
          <>
            <p>
              Chuyển động ngắn khi bạn trả lời đúng, tiến thêm một bước và đủ bài trong ngày. Mỗi
              phong cách có kiểu riêng.
            </p>
            <p>Nhẹ chỉ giữ các chuyển động nhỏ. Tắt thì mọi thứ đứng yên.</p>
          </>
        }
      >
        <EffectSettings />
      </Section>
      <Section
        Icon={Music}
        tone={2}
        title="Âm thanh thao tác"
        tip={
          <p>
            Tiếng ngắn khi lật thẻ, chuyển thẻ, chấm bài và học xong. Không ảnh hưởng tới phần đọc
            thành tiếng.
          </p>
        }
      >
        <SoundSettings />
      </Section>
      <Section
        Icon={Volume2}
        tone={1}
        title="Đọc thành tiếng"
        tip={
          <p>
            Dùng khi bạn bấm nút loa trong bài học. Danh sách giọng do máy của bạn cung cấp, nên mỗi
            máy có thể khác nhau.
          </p>
        }
      >
        <SpeechSettings />
      </Section>
    </>
  )
}

function StudyGroup() {
  return (
    <>
      <Section
        Icon={Bot}
        tone={2}
        title="Gia sư AI"
        tip={
          <p>
            Giải thích bài và trả lời câu hỏi ngay cạnh bài học. Bạn cần khóa API của một trong ba nhà
            cung cấp. Không có khóa thì các phần khác vẫn dùng bình thường.
          </p>
        }
      >
        <AiSettings />
      </Section>
      <Section
        Icon={Languages}
        tone={3}
        title="Dịch"
        tip={<p>Dịch vụ dùng khi bạn dịch một đoạn trong bài học hoặc trong Công cụ học.</p>}
      >
        <TranslateSettings />
      </Section>
    </>
  )
}

function DataGroup() {
  return (
    <>
      <Section
        Icon={ListChecks}
        tone={4}
        title="Danh sách lớp học"
        tip={
          <p>
            Chuyển các lớp sang máy khác bằng một file: xuất ở máy này rồi nhập ở máy kia. File chỉ
            chứa tên và link lớp, không có tiến độ hay khóa API.
          </p>
        }
      >
        <ClassroomListSettings />
      </Section>
      <Section
        Icon={Database}
        tone={1}
        title="Dung lượng trên máy"
        tip={
          <p>
            Bài học và từ đã tra được lưu sẵn để dùng khi mất mạng. Bấm Quản lý để xóa nội dung đã tải
            của từng lớp, tiến độ vẫn được giữ.
          </p>
        }
      >
        <StorageSettings />
      </Section>
      <Section
        Icon={KeyRound}
        tone={2}
        title="Google Client ID"
        tip={
          <p>
            Mã nhận diện ứng dụng với Google, dành cho người tự tạo dự án trên Google Cloud. Xóa trống
            rồi lưu để quay về mặc định.
          </p>
        }
      >
        <ClientIdForm />
      </Section>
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
          ? 'Client ID riêng cho phép ứng dụng mở mọi file trong Drive của bạn. Ứng dụng chỉ đọc thư mục lớp bạn chọn và chỉ ghi các file do ứng dụng tạo.'
          : 'Ứng dụng chỉ mở được file do ứng dụng tạo và những mục bạn chọn.'}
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
        <span>
          {hasDefault
            ? 'Không bắt buộc và thường không cần. Với Client ID riêng, ứng dụng xin quyền xem và sửa toàn bộ Drive của bạn.'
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
          className="mt-2 block min-h-11 w-full field bg-card px-3 text-base placeholder:text-muted"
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

function Section({
  Icon,
  tone,
  title,
  tip,
  children,
}: {
  Icon: typeof Bot
  tone: number
  title: string
  tip: ReactNode
  children: ReactNode
}) {
  return (
    <section className="space-y-4 panel p-4 md:p-5">
      <div className="flex items-center gap-3">
        <Tile tone={tone}>
          <Icon size={20} aria-hidden />
        </Tile>
        <h2 className="text-lg font-semibold">{title}</h2>
        <InfoTip about={title}>{tip}</InfoTip>
      </div>
      {children}
    </section>
  )
}
