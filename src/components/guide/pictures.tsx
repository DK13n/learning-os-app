import {
  ArrowUp,
  Check,
  ChevronDown,
  Clock,
  Ellipsis,
  FileText,
  Folder,
  Plug,
  Plus,
  Puzzle,
  Search,
  SquarePen,
  Upload,
} from 'lucide-react'
import type { ReactNode } from 'react'

/*
 * Drawings of the screens in the guide, made in code: they stay sharp, work offline and follow the
 * look. They show where to press, not exactly how Google's pages look, and the text says the same.
 */

/** The number of a step in the picture, beside the thing to press. */
function Pin({ n }: { n: number }) {
  return (
    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[#c2410c] text-xs font-bold text-white ring-2 ring-card">
      {n}
    </span>
  )
}

const target = 'rounded-lg border-2 border-[#c2410c] bg-card px-2 py-1 font-medium text-ink'
const plain = 'rounded-lg border border-line bg-card px-2 py-1 text-muted'

function Picture({ title, says, children }: { title: string; says: string; children: ReactNode }) {
  return (
    <div role="img" aria-label={says} className="overflow-hidden rounded-xl border-2 border-line bg-page text-xs">
      <div aria-hidden>
        <div className="flex items-center gap-1.5 border-b border-line bg-soft px-3 py-2 text-muted">
          <span className="size-2.5 rounded-full bg-[#ff7f6b]" />
          <span className="size-2.5 rounded-full bg-[#ffc24b]" />
          <span className="size-2.5 rounded-full bg-[#3cc4a4]" />
          <span className="ml-2 truncate">{title}</span>
        </div>
        <div className="p-3">{children}</div>
      </div>
    </div>
  )
}

const GEMINI = 'gemini.google.com'

/** The name of a button in the English and the Vietnamese Gemini. */
const Both = ({ en, vi }: { en: string; vi: string }) => (
  <span className="min-w-0">
    {en} <span className="font-normal text-muted">({vi})</span>
  </span>
)

/** The tabs of the page "Customize", with the one to open. */
const Tabs = ({ open, n }: { open: 'Connectors' | 'Skills'; n: number }) => (
  <div className="flex flex-wrap items-center gap-2">
    {['Discover', 'Connectors', 'Skills'].map((tab) =>
      tab === open ? (
        <span key={tab} className={`flex items-center gap-1 ${target}`}>
          {tab} <Pin n={n} />
        </span>
      ) : (
        <span key={tab} className="px-1 text-muted">
          {tab}
        </span>
      ),
    )}
  </div>
)

export const CustomizePicture = () => (
  <Picture title={GEMINI} says="Trong Gemini: bấm More (Thêm) ở thanh bên rồi chọn Customize (Tuỳ chỉnh)">
    <div className="flex items-end gap-2">
      <ul className="w-32 shrink-0 space-y-1.5 border-r border-line pr-2 text-muted">
        {['New chat', 'Library', 'Images', 'Scheduled', 'Students'].map((item) => (
          <li key={item} className="px-2">
            {item}
          </li>
        ))}
        <li className={`flex items-center justify-between gap-1 ${target}`}>
          <Both en="More" vi="Thêm" /> <Pin n={1} />
        </li>
      </ul>
      <ul className="min-w-0 space-y-1.5 rounded-xl border border-line bg-card p-1.5 text-muted shadow">
        <li className={`flex items-center gap-1 ${target}`}>
          <Both en="Customize" vi="Tuỳ chỉnh" /> <Pin n={2} />
        </li>
        <li className="px-2">Videos</li>
        <li className="px-2">Labs</li>
      </ul>
    </div>
  </Picture>
)

export const SkillsPagePicture = () => (
  <Picture title={`${GEMINI}/customize`} says="Ở trang Customize: mở thẻ Skills (Kỹ năng), bấm Create (Tạo) rồi chọn Upload (Tải lên)">
    <Tabs open="Skills" n={1} />
    <div className="mt-3 flex items-start justify-between gap-2">
      <p className="text-base font-medium text-ink">Skills</p>
      <div className="flex flex-col items-end gap-1">
        <span className={`flex items-center gap-1 ${target}`}>
          <Both en="Create" vi="Tạo" /> <ChevronDown size={12} /> <Pin n={2} />
        </span>
        <div className="space-y-1 rounded-xl border border-line bg-card p-1.5 shadow">
          <p className="px-2 py-0.5 text-muted">Create with Gemini</p>
          <p className="px-2 py-0.5 text-muted">Create manually</p>
          <p className={`flex items-center gap-1 ${target}`}>
            <Upload size={12} className="shrink-0" /> <Both en="Upload" vi="Tải lên" /> <Pin n={3} />
          </p>
        </div>
      </div>
    </div>
  </Picture>
)

export const UploadPicture = () => (
  <Picture title={`${GEMINI}/customize`} says="Trong hộp Upload skill: bấm chữ files để chọn file zip, rồi bấm Continue (Tiếp tục)">
    <p className="text-sm font-medium text-ink">Upload skill</p>
    <div className="mt-2 flex flex-col items-center gap-2 rounded-xl border border-dashed border-muted bg-card px-2 py-4 text-ink">
      <Upload size={16} />
      <p className="flex flex-wrap items-center justify-center gap-1">
        Drag, or select
        <span className={`flex items-center gap-1 ${target}`}>
          files <Pin n={1} />
        </span>
        or a <span className="underline">folder</span>
      </p>
    </div>
    <div className="mt-3 flex items-center justify-end gap-3">
      <span className="text-muted">Cancel</span>
      <span className={`flex items-center gap-1 ${target}`}>
        <Both en="Continue" vi="Tiếp tục" /> <Pin n={2} />
      </span>
    </div>
  </Picture>
)

export const ConnectPicture = () => (
  <Picture
    title={`${GEMINI}/customize`}
    says="Ở trang Customize: mở thẻ Connectors (Trình kết nối), tìm Google Workspace và bấm dấu cộng. Kết nối xong, nó nằm trong mục Installed (Đã cài đặt)"
  >
    <Tabs open="Connectors" n={1} />
    <p className={`mt-3 flex items-center gap-2 ${plain}`}>
      <Search size={14} /> Google Workspace
    </p>
    <p className="mt-3 text-muted">All</p>
    <div className="mt-1 flex items-center gap-2 rounded-lg border border-line bg-card p-2">
      <Plug size={20} className="shrink-0 text-accent-ink" />
      <span className="min-w-0 flex-1 font-medium text-ink">Google Workspace</span>
      <span className={`flex items-center gap-1 ${target}`}>
        <Plus size={14} /> <Pin n={2} />
      </span>
    </div>
    <p className="mt-3 flex items-center gap-1 text-good-ink">
      <Check size={14} /> Đã xong khi nằm ở đây: Installed
    </p>
    <div className="mt-1 flex items-center gap-2 rounded-lg border border-good-ink bg-good-soft p-2">
      <Plug size={20} className="shrink-0 text-accent-ink" />
      <span className="min-w-0 flex-1 font-medium text-ink">Google Workspace</span>
      <Ellipsis size={16} className="text-muted" />
    </div>
  </Picture>
)

/** The box to write in, with its plus sign and send button. */
const ChatBox = ({ text, plus, send }: { text: ReactNode; plus?: number; send?: number }) => (
  <div className="flex items-center gap-2 rounded-2xl border-2 border-line bg-card px-3 py-2 text-ink">
    {plus ? (
      <span className={`flex items-center gap-1 ${target}`}>
        <Plus size={14} /> <Pin n={plus} />
      </span>
    ) : (
      <Plus size={16} className="shrink-0" />
    )}
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">{text}</span>
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-ink">
      <ArrowUp size={16} />
    </span>
    {send && <Pin n={send} />}
  </div>
)

export const ChatPicture = () => (
  <Picture
    title={GEMINI}
    says="Trong cuộc trò chuyện mới: gõ @learning, chọn learning-project-architect-v2 trong danh sách Skills, dán lệnh rồi bấm mũi tên để gửi"
  >
    <ChatBox
      text={
        <>
          @learning <Pin n={1} />
        </>
      }
    />
    <div className="mx-2 rounded-b-xl border border-t-0 border-line bg-card p-1.5 shadow">
      <p className="px-2 py-0.5 text-muted">Skills</p>
      <p className="truncate px-2 py-1 text-muted">learning-lesson-author-v2</p>
      <p className={`flex items-center gap-1 ${target}`}>
        <Puzzle size={12} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">learning-project-architect-v2</span>
        <Pin n={2} />
      </p>
      <p className="truncate px-2 py-1 text-muted">learning-qa-publisher-v2</p>
    </div>
    <div className="mt-4">
      <ChatBox
        text={
          <>
            Dán lệnh đã sao chép <Pin n={3} />
          </>
        }
        send={4}
      />
    </div>
  </Picture>
)

export const AttachPicture = () => (
  <Picture
    title={GEMINI}
    says="Trong ô trò chuyện: bấm dấu cộng rồi chọn Add from Drive (Thêm từ Drive)"
  >
    <ChatBox plus={1} text={<span className="text-muted">Ask Gemini</span>} />
    <ul className="mt-1 w-fit space-y-1 rounded-xl border border-line bg-card p-1.5 text-muted shadow">
      <li className="px-2 py-0.5">Upload files</li>
      <li className={`flex items-center gap-1 ${target}`}>
        <Both en="Add from Drive" vi="Thêm từ Drive" /> <Pin n={2} />
      </li>
      <li className="px-2 py-0.5">Google Photos</li>
    </ul>
  </Picture>
)

export const DrivePicture = () => (
  <Picture
    title="Google Drive"
    says="Trong cửa sổ Select files: mở My Drive (Drive của tôi), mở thư mục lớp rồi chọn 00_Write_Map.json"
  >
    <p className="text-sm font-medium text-ink">Select files</p>
    <div className="mt-2 flex flex-wrap items-center gap-2 text-muted">
      <span>Recent</span>
      <span className={`flex items-center gap-1 ${target}`}>
        <Both en="My Drive" vi="Drive của tôi" /> <Pin n={1} />
      </span>
      <span>Starred</span>
    </div>
    <p className="mt-3 text-muted">Folders</p>
    <p className={`mt-1 flex w-fit items-center gap-1.5 ${target}`}>
      <Folder size={14} /> Tên khóa học - Kế hoạch <Pin n={2} />
    </p>
    <p className="mt-3 text-muted">Files</p>
    <p className={`mt-1 flex w-fit items-center gap-1.5 ${target}`}>
      <FileText size={14} /> 00_Write_Map.json <Pin n={3} />
    </p>
  </Picture>
)

export const CreateClassPicture = () => (
  <Picture title="Learning OS" says="Trong Learning OS: bấm Thêm lớp học, Chọn thư mục lớp, rồi Tạo lớp">
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-3">
      {['Thêm lớp học', 'Chọn thư mục lớp', 'Tạo lớp'].map((label, i) => (
        <span key={label} className="flex items-center gap-1">
          <span className="rounded-lg bg-accent px-2.5 py-1.5 font-medium text-on-accent">{label}</span>
          <Pin n={i + 1} />
        </span>
      ))}
    </div>
    <p className="mt-3 rounded-lg bg-soft p-2 text-ink">Đang tạo file của lớp trong Drive: 12/40</p>
    <span className="mt-1.5 block h-2 overflow-hidden rounded bg-soft">
      <span className="block h-full w-[30%] bg-progress" />
    </span>
  </Picture>
)

export const ScheduledPagePicture = () => (
  <Picture
    title={GEMINI}
    says="Trong Gemini: mở Scheduled (Đã lên lịch) ở thanh bên, rồi bấm nút hình bút và sổ cạnh ô Describe a task"
  >
    <p className={`flex w-fit items-center gap-1 ${target}`}>
      <Clock size={14} /> <Both en="Scheduled" vi="Đã lên lịch" /> <Pin n={1} />
    </p>
    <div className="mt-3 flex items-center gap-2">
      <span className="min-w-0 flex-1 rounded-2xl border border-line bg-card px-3 py-2 text-muted">
        Describe a task
      </span>
      <span className={`flex items-center gap-1 ${target}`}>
        <SquarePen size={18} /> <Pin n={2} />
      </span>
    </div>
    <p className="mt-3 text-muted">Active</p>
    <ul className="mt-1 divide-y divide-line rounded-xl border border-line bg-card px-3">
      {['Kế hoạch tuần', 'Soạn bài', 'Hoàn thiện và đăng bài', 'Hoàn thiện và đăng bài (bù)'].map((name) => (
        <li key={name} className="py-1.5">
          <span className="block text-ink">[Tên lớp] {name}</span>
          <span className="text-muted">Weekly</span>
        </li>
      ))}
    </ul>
  </Picture>
)

export const ScheduleFormPicture = () => (
  <Picture
    title={GEMINI}
    says="Biểu mẫu tạo lịch: đặt tên, dán lệnh vào Plan, chọn Repeat là Weekly, chọn Days và Time, để Ends là Never, rồi bấm Create (Tạo)"
  >
    <div className="space-y-3">
      <p className={`flex items-center justify-between ${target}`}>
        [Tên lớp] Soạn bài <Pin n={1} />
      </p>
      <div>
        <p className="mb-1 text-muted">Plan</p>
        <p className={`flex h-14 items-start justify-between ${target}`}>
          Dán lệnh của thẻ lịch <Pin n={2} />
        </p>
      </div>
      <div>
        <p className="mb-1 text-muted">Frequency</p>
        <ul className="divide-y divide-line rounded-xl border border-line bg-card px-3 text-ink">
          {[
            ['Repeat', 'lặp lại', 'Weekly'],
            ['Days', 'ngày', 'M, W, F'],
            ['Time', 'giờ', '1:00 AM'],
            ['Ends', 'kết thúc', 'Never'],
          ].map(([en, vi, value], i) => (
            <li key={en} className="flex items-center gap-2 py-1.5">
              <span className="flex-1">
                <Both en={en!} vi={vi!} />
              </span>
              <span className="flex items-center gap-1 font-medium">
                {value} <ChevronDown size={12} />
              </span>
              <Pin n={i + 3} />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-center justify-end gap-3">
        <span className="text-muted">Cancel</span>
        <span className={`flex items-center gap-1 ${target}`}>
          <Both en="Create" vi="Tạo" /> <Pin n={7} />
        </span>
      </div>
    </div>
  </Picture>
)
