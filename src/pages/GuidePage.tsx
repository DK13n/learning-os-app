import { Check, Download, ExternalLink } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CopyPrompt } from '../components/CopyPrompt'
import {
  AttachPicture,
  ChatPicture,
  ConnectPicture,
  CreateClassPicture,
  CustomizePicture,
  DrivePicture,
  ScheduledPagePicture,
  ScheduleFormPicture,
  SkillsPagePicture,
  UploadPicture,
} from '../components/guide/pictures'
import { fieldClass } from '../components/settings/field'
import { Button, buttonClass } from '../components/ui'
import {
  agentInstallPrompt,
  guidePrompt,
  installedSkills,
  overwriteTestPrompt,
  PACK_URL,
  planPrompt,
  skillUrl,
  SKILLS_UPDATED,
  type Course,
} from '../lib/skills'
import { createSavedStore } from '../lib/store'

/** The steps that are done and the skills that were downloaded, kept in this browser only. */
const ticks = createSavedStore<Record<string, boolean>>('learning-os.guide', {})

const linkClass = 'font-medium text-accent-ink underline'
const updated = SKILLS_UPDATED.split('-').reverse().join('/')

const ways = [
  { value: 'gemini', label: 'Dùng Gemini' },
  { value: 'agent', label: 'Dùng agent khác' },
]

/** How to install the skills and get a class running, for people who never saw the repository. */
export function GuidePage() {
  const [params, setParams] = useSearchParams()
  const way = params.get('way') === 'agent' ? 'agent' : 'gemini'
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold">Hướng dẫn tạo lớp</h1>
      <p className="mt-1 text-sm text-muted">
        AI của bạn soạn bài, Learning OS mở thành lớp học. Người chỉ vào học bằng link mời không cần làm.
      </p>
      <div role="group" aria-label="Cách cài" className="mt-4 flex gap-2">
        {ways.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={way === value}
            onClick={() => setParams({ way: value }, { replace: true })}
            className="btn min-h-11 rounded-lg border border-line bg-card px-4 text-sm font-medium aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
          >
            {label}
          </button>
        ))}
      </div>
      <Steps key={way} steps={way === 'gemini' ? geminiSteps : agentSteps} />
    </div>
  )
}

interface GuideStep {
  /** The key in `ticks`. */
  id: string
  title: string
  Content: () => ReactNode
}

const geminiSteps: GuideStep[] = [
  { id: 'download', title: 'Tải 7 skill về máy', Content: DownloadStep },
  { id: 'install', title: 'Đưa skill vào Gemini', Content: InstallStep },
  { id: 'connect', title: 'Nối Gemini với Google Drive', Content: ConnectStep },
  { id: 'plan', title: 'Lập kế hoạch khóa học', Content: PlanStep },
  { id: 'class', title: 'Tạo lớp trong app', Content: ClassStep },
  { id: 'first', title: 'Soạn bài đầu tiên', Content: FirstStep },
  { id: 'schedule', title: 'Đặt lịch tự động', Content: ScheduleStep },
]

const agentSteps: GuideStep[] = [
  { id: 'agent-check', title: 'Thử agent với Google Docs', Content: AgentCheckStep },
  { id: 'agent-install', title: 'Cài bộ skill', Content: AgentInstallStep },
  { id: 'agent-plan', title: 'Lập kế hoạch khóa học', Content: AgentPlanStep },
  { id: 'agent-class', title: 'Tạo lớp trong app', Content: ClassStep },
  { id: 'agent-schedule', title: 'Soạn bài và đặt lịch', Content: AgentScheduleStep },
]

/** One step at a time, starting at the first that is not done. */
function Steps({ steps }: { steps: GuideStep[] }) {
  const saved = ticks.use()
  const [at, setAt] = useState(() => {
    const open = steps.findIndex(({ id }) => !saved[id])
    return open < 0 ? steps.length - 1 : open
  })
  const top = useRef<HTMLElement>(null)
  const { id, title, Content } = steps[at]!
  const isLast = at === steps.length - 1
  const go = (to: number) => {
    setAt(to)
    top.current?.scrollIntoView()
  }
  return (
    <section ref={top} aria-label="Các bước" className="scroll-mt-4 pt-6">
      <ol className="flex gap-1.5">
        {steps.map((step, i) => (
          <li key={step.id} className="flex-1">
            <button
              type="button"
              aria-label={`Bước ${i + 1}: ${step.title}${saved[step.id] ? ', đã xong' : ''}`}
              aria-current={i === at ? 'step' : undefined}
              onClick={() => go(i)}
              className={`flex h-11 w-full items-center justify-center rounded-lg text-sm font-semibold aria-[current=step]:bg-accent aria-[current=step]:text-on-accent ${
                saved[step.id] ? 'bg-good-soft text-good-ink' : 'bg-soft text-muted'
              }`}
            >
              {saved[step.id] ? <Check size={18} strokeWidth={3} aria-hidden /> : i + 1}
            </button>
          </li>
        ))}
      </ol>
      <div className="panel mt-4 p-4 md:p-6">
        <p className="text-sm text-muted">
          Bước {at + 1}/{steps.length}
        </p>
        <h2 className="text-xl font-semibold">{title}</h2>
        <div className="mt-4 space-y-4 break-words">
          <Content />
        </div>
        <div className="mt-6 flex justify-between gap-2 border-t border-line pt-4">
          <Button variant="secondary" disabled={at === 0} onClick={() => go(at - 1)}>
            Quay lại
          </Button>
          {isLast && saved[id] ? (
            <p className="flex items-center gap-2 text-sm font-medium text-good-ink">
              <Check size={18} aria-hidden /> Đã xong hết
            </p>
          ) : (
            <Button
              onClick={() => {
                ticks.update({ [id]: true })
                if (!isLast) go(at + 1)
              }}
            >
              {isLast ? 'Hoàn tất' : 'Xong, bước tiếp'}
            </Button>
          )}
        </div>
      </div>
      <Help />
    </section>
  )
}

function DownloadStep() {
  return (
    <>
      <p>Làm trên máy tính. Bấm tải đủ 7 file, không cần giải nén.</p>
      <SkillDownloads />
    </>
  )
}

function InstallStep() {
  return (
    <>
      <p>
        Mở{' '}
        <a href="https://gemini.google.com" target="_blank" rel="noreferrer" className={linkClass}>
          gemini.google.com
        </a>
        , bấm <b>More</b> rồi <b>Customize</b>.
      </p>
      <CustomizePicture />
      <p>
        Mở <b>Skills</b>, bấm <b>Create</b> rồi <b>Upload</b>.
      </p>
      <SkillsPagePicture />
      <p>
        Bấm <b>files</b>, chọn một file vừa tải, bấm <b>Continue</b> rồi lưu. Làm lại cho đủ 7 file.
      </p>
      <UploadPicture />
      <Fold title="Gemini không nhận file .zip">
        <p>
          Giải nén file, bấm chữ <b>folder</b> thay cho files rồi chọn thư mục có tên skill. Trong thư mục
          đó phải thấy ngay file SKILL.md.
        </p>
      </Fold>
    </>
  )
}

function ConnectStep() {
  return (
    <>
      <p>
        Cũng ở <b>Customize</b>, mở <b>Connectors</b>. Google Workspace đã nằm trong <b>Installed</b> thì
        sang bước tiếp.
      </p>
      <ConnectPicture />
      <Fold title="Không kết nối được">
        <p>
          Bật <b>History</b> (Lịch sử) trong cài đặt hoạt động của Gemini. Khi mục này tắt, Gemini không
          dùng được Drive và không chạy theo lịch.
        </p>
      </Fold>
      <Fold title="Thử xem Gemini ghi được file chưa">
        <p>
          Gửi lệnh này cho Gemini. Đạt khi Drive chỉ có một file “Thử ghi đè” với nội dung là số 2. Xong
          thì xóa file đó.
        </p>
        <CopyPrompt text={overwriteTestPrompt} />
      </Fold>
    </>
  )
}

function PlanStep() {
  return (
    <>
      <PlanForm />
      <p>
        Trong Gemini, gõ <b>@learning</b>, chọn <b>learning-project-architect-v2</b>, dán lệnh rồi gửi.
      </p>
      <ChatPicture />
      <p>
        Xem kế hoạch, nhờ sửa nếu cần rồi trả lời <b>Duyệt</b>. Xong khi Drive có thư mục chứa{' '}
        <b>course_plan.json</b>.
      </p>
      <Fold title="Gemini báo không tạo được thư mục">
        <p>
          Tự tạo một thư mục trong Drive, gửi link cho Gemini và nhờ ghi file vào đó. Đừng chia sẻ thư mục
          này.
        </p>
      </Fold>
      <Fold title="Gõ @learning không hiện danh sách">
        <p>
          Thử gõ dấu <b>/</b> thay cho @.
        </p>
      </Fold>
    </>
  )
}

function ClassStep() {
  return (
    <>
      <p>Chọn thư mục AI vừa tạo, và giữ trang mở đến khi app tạo đủ file.</p>
      <CreateClassPicture />
      <Link to="?add=1" className={buttonClass()}>
        Thêm lớp học
      </Link>
    </>
  )
}

function FirstStep() {
  return (
    <>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Ở trang lớp, mở <b>Soạn bài với Gemini</b> và bấm <b>Sao chép lệnh</b>.
        </li>
        <li>Dán vào một cuộc trò chuyện Gemini mới rồi gửi.</li>
        <li>
          Gemini xong thì quay lại lớp, bấm <b>Kiểm tra bài mới</b>.
        </li>
      </ol>
      <p>App tự chọn lệnh tiếp theo. Lặp lại đến khi bài học đầu tiên hiện ra.</p>
      <Fold title="Gemini không mở được file">
        <p>
          Đính kèm <b>00_Write_Map.json</b> trong thư mục lớp rồi gửi lại lệnh.
        </p>
        <AttachPicture />
        <DrivePicture />
      </Fold>
    </>
  )
}

function ScheduleStep() {
  return (
    <>
      <p>
        Ở trang lớp, mở <b>Soạn bài với Gemini</b>, chọn <b>Lấy bộ lịch chạy tự động</b> rồi gửi cho
        Gemini. Bạn nhận được 4 thẻ lịch.
      </p>
      <p>
        Mở <b>Scheduled</b> rồi bấm nút <b>hình bút và sổ</b>.
      </p>
      <ScheduledPagePicture />
      <p>Điền theo từng thẻ. Làm lại cho đủ 4 thẻ.</p>
      <ScheduleFormPicture />
      <Fold title="Xem mẫu ngày giờ của 4 thẻ">
        <p>
          Cho lớp học Thứ Hai, Tư, Sáu. Thẻ của bạn ghi khác thì làm theo thẻ. 1:00 AM là 1 giờ sáng, 8:00
          PM là 8 giờ tối.
        </p>
        <ScheduleTable />
      </Fold>
      <Fold title="Lưu ý khi chạy tự động">
        <ul className="list-disc space-y-1 pl-5">
          <li>Gửi thử từng lệnh trong trò chuyện một lần trước khi đặt lịch.</li>
          <li>Lịch C1 gửi email nhắc học thật nếu lớp đang bật thông báo.</li>
          <li>Gemini chạy gần đúng giờ, và không chạy khi bạn hết hạn mức sử dụng.</li>
          <li>Hay bị sót bài thì tạo thêm một lịch lúc 7:00 AM với cùng lệnh của C1.</li>
          <li>Gemini cho tối đa 10 lịch đang bật, đủ cho 2 lớp.</li>
          <li>Không thấy Scheduled thì tài khoản có thể chưa được mở. Bạn vẫn gửi lệnh bằng tay được.</li>
        </ul>
      </Fold>
    </>
  )
}

const schedules = [
  ['A', 'Kế hoạch tuần', 'Sunday (Chủ nhật)', '8:00 PM'],
  ['B', 'Soạn bài', 'M, W, F', '1:00 AM'],
  ['C1', 'Hoàn thiện và đăng bài', 'M, W, F', '3:00 AM'],
  ['C2', 'Hoàn thiện và đăng bài (bù)', 'M, W, F', '5:00 AM'],
]

function ScheduleTable() {
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-muted">
        <tr className="border-b border-line">
          <th className="py-2 pr-2 font-medium">Thẻ</th>
          <th className="py-2 pr-2 font-medium">Đặt tên</th>
          <th className="py-2 pr-2 font-medium">Days</th>
          <th className="py-2 font-medium">Time</th>
        </tr>
      </thead>
      <tbody>
        {schedules.map(([id, name, days, time]) => (
          <tr key={id} className="border-b border-line">
            <th className="py-2 pr-2 font-semibold">{id}</th>
            <td className="py-2 pr-2">{name}</td>
            <td className="py-2 pr-2">{days}</td>
            <td className="py-2 whitespace-nowrap">{time}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function SkillDownloads() {
  const saved = ticks.use()
  return (
    <>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {installedSkills.map(({ name, about }) => (
          <li key={name} className="flex items-center gap-3 px-3 py-1.5">
            <span className="min-w-0 flex-1 text-sm font-medium">{about}</span>
            <a
              href={skillUrl(name)}
              download
              aria-label={`Tải ${name}${saved[name] ? ', đã tải' : ''}`}
              onClick={() => ticks.update({ [name]: true })}
              className={buttonClass('secondary')}
            >
              {saved[name] ? (
                <Check size={16} aria-hidden className="text-good-ink" />
              ) : (
                <Download size={16} aria-hidden />
              )}
              {saved[name] ? 'Đã tải' : 'Tải'}
            </a>
          </li>
        ))}
      </ul>
      <Fold title="Đã cài bản cũ">
        <p>
          Bản này ra ngày {updated}. Trong Gemini, mở menu ba chấm của skill cũ, chọn Replace skill rồi tải
          lên file mới.
        </p>
      </Fold>
    </>
  )
}

const fields: { key: keyof Course; label: string; example: string }[] = [
  { key: 'topic', label: 'Muốn học gì, để làm gì', example: 'Tiếng Anh giao tiếp khi đi làm' },
  { key: 'level', label: 'Trình độ hiện tại và muốn đạt', example: 'Từ A2 lên B1' },
  { key: 'length', label: 'Thời lượng', example: '8 tuần, 3 buổi mỗi tuần, 30 phút mỗi buổi' },
  { key: 'days', label: 'Các ngày học', example: 'Thứ Hai, Tư, Sáu' },
  { key: 'language', label: 'Ngôn ngữ giảng dạy', example: 'Tiếng Việt' },
]

function PlanForm() {
  const [course, setCourse] = useState<Course>({
    topic: '',
    level: '',
    length: '',
    days: '',
    language: 'Tiếng Việt',
  })
  return (
    <div className="space-y-3">
      <p>Điền vài ô, app viết sẵn lệnh cho bạn.</p>
      {fields.map(({ key, label, example }) => (
        <label key={key} className="block text-sm font-medium">
          {label}
          <input
            type="text"
            value={course[key]}
            placeholder={`Ví dụ: ${example}`}
            onChange={(e) => setCourse({ ...course, [key]: e.target.value })}
            className={fieldClass}
          />
        </label>
      ))}
      <CopyPrompt text={planPrompt(course)} />
    </div>
  )
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rounded-xl border border-line bg-card px-3">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">{title}</summary>
      <div className="space-y-3 pb-3 text-sm">{children}</div>
    </details>
  )
}

function Help() {
  return (
    <div className="mt-4">
      <Fold title="Không biết làm gì tiếp? Hỏi AI">
        <p>Gửi lệnh này, AI xem lớp đang ở đâu và đưa sẵn lệnh tiếp theo.</p>
        <CopyPrompt text={guidePrompt} />
      </Fold>
    </div>
  )
}

const folders = [
  ['Claude Code', '~/.claude/skills/'],
  ['Antigravity', '~/.gemini/config/skills/'],
  ['Codex', '~/.agents/skills/'],
]

function AgentCheckStep() {
  return (
    <>
      <p>
        Agent phải <b>ghi đè được một Google Docs có sẵn</b>. Nhiều kết nối Drive chỉ đọc hoặc chỉ tạo file
        mới, nên hãy thử trước.
      </p>
      <CopyPrompt text={overwriteTestPrompt} />
      <p>Đạt khi Drive chỉ có một file “Thử ghi đè” với nội dung là số 2. Xong thì xóa file đó.</p>
      <Fold title="Không đạt thì làm gì">
        <p>
          Thêm hoặc đổi kết nối (MCP) Google Workspace có quyền ghi Google Docs, đăng nhập bằng tài khoản sẽ
          giữ thư mục lớp, rồi thử lại. Nếu vẫn không được, dùng Gemini.
        </p>
      </Fold>
    </>
  )
}

function AgentInstallStep() {
  return (
    <>
      <p>Gửi lệnh này cho agent chạy trên máy. Agent tự tải, hỏi bạn rồi mới cài.</p>
      <CopyPrompt text={agentInstallPrompt(window.location.origin)} />
      <Fold title="Tự cài bằng tay">
        <a href={PACK_URL} download className={buttonClass('secondary')}>
          <Download size={16} aria-hidden />
          Tải trọn bộ (.zip)
        </a>
        <p>Giải nén, rồi chép cả 7 thư mục vào thư mục skill của agent, giữ nguyên tên:</p>
        <dl className="divide-y divide-line">
          {folders.map(([agent, path]) => (
            <div key={agent} className="flex flex-wrap justify-between gap-x-4 py-2">
              <dt className="font-medium">{agent}</dt>
              <dd>
                <code className="break-all">{path}</code>
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-muted">
          Trên Windows, ~ là <code>C:\Users\tên-bạn</code>. README.md trong bộ có sẵn lệnh chép và hướng dẫn
          chi tiết. Bản ngày {updated}.
        </p>
      </Fold>
      <Fold title="Claude trên web hoặc ứng dụng Claude">
        <p>
          Bật chạy code trong Settings, Capabilities. Mở Plugins, bấm Add, Upload plugin rồi tải lên từng
          file. Nếu thanh bên còn ghi Customize, vào Customize, Skills, Upload a skill.
        </p>
        <SkillDownloads />
      </Fold>
      <a
        href="https://github.com/DK13n/learning-os-app/tree/main/skills"
        target="_blank"
        rel="noreferrer"
        className={`inline-flex min-h-11 items-center gap-2 text-sm ${linkClass}`}
      >
        <ExternalLink size={16} aria-hidden />
        Xem mã nguồn của bộ skill
      </a>
    </>
  )
}

function AgentPlanStep() {
  return (
    <>
      <PlanForm />
      <p>
        Gửi lệnh cho agent, xem kế hoạch rồi trả lời <b>Duyệt</b>. Xong khi Drive có thư mục chứa{' '}
        <b>course_plan.json</b>.
      </p>
    </>
  )
}

function AgentScheduleStep() {
  return (
    <>
      <p>
        Ở trang lớp, mở <b>Soạn bài với Gemini</b>. Các lệnh ở đó dùng được với mọi agent.
      </p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Bấm <b>Sao chép lệnh</b>, gửi cho agent, rồi bấm <b>Kiểm tra bài mới</b>. Lặp lại đến khi có bài
          đầu tiên.
        </li>
        <li>
          Chọn <b>Lấy bộ lịch chạy tự động</b>. Trong lệnh, đổi “Gemini web” thành công cụ đặt lịch của bạn.
        </li>
        <li>Chạy tay mỗi lệnh một lần, rồi đặt đủ 4 lịch.</li>
      </ol>
      <Fold title="Lưu ý khi chạy tự động">
        <ul className="list-disc space-y-1 pl-5">
          <li>Mỗi lớp chỉ một agent chạy lịch, nếu không bài sẽ bị ghi đè lẫn nhau.</li>
          <li>Mỗi lịch là một phiên mới, cách nhau ít nhất 2 giờ.</li>
          <li>Lịch trên máy chỉ chạy khi máy bật và có mạng.</li>
          <li>Cho phép trước việc đọc và ghi Google Docs. Không cho phép xóa hay chia sẻ file.</li>
          <li>Lịch C1 gửi email nhắc học thật nếu lớp đang bật thông báo.</li>
        </ul>
      </Fold>
    </>
  )
}
