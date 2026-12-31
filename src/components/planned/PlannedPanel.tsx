import { Check, ChevronRight, Copy, ExternalLink, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { runSync, useAuthState, useSyncActivity } from '../../lib/sync'
import type { Classroom } from '../../services/cache/db'
import { nextTask, promptFor, taskLabels, type Task } from '../../services/planned/prompts'
import { creationOf, fileOf, type PlannedClass } from '../../services/planned/state'
import { fieldClass } from '../settings/field'
import { Button, buttonClass } from '../ui'

/** For the owner of a private class: how far the course is, and what to tell Gemini next. */
export function PlannedPanel({ classroom }: { classroom: Classroom }) {
  const { id, planned } = classroom
  const { syncing } = useSyncActivity(id)
  const auth = useAuthState()
  if (!planned) return null
  const creation = creationOf(planned)
  if (creation) {
    const { created, total } = creation
    return (
      <div className="space-y-3 rounded-2xl bg-accent-soft p-4 text-sm">
        <p>
          Đang tạo file của lớp trong Drive: {created}/{total}. Hãy giữ ứng dụng mở đến khi xong.
        </p>
        <progress
          value={created}
          max={total}
          aria-label="Tiến trình tạo file"
          className="h-2 w-full accent-accent"
        />
        {!syncing && auth === 'connected' && (
          <Button onClick={() => void runSync(id)}>Tạo tiếp</Button>
        )}
      </div>
    )
  }
  const lessons = planned.files.filter((file) => file.in_plan && file.file_type === 'lesson')
  const ready = lessons.filter((file) => file.published_at).length
  const drafts = lessons.filter((file) => file.status === 'draft').length
  return (
    <div className="space-y-4 panel p-4 text-sm">
      <p>
        Đã có {ready}/{lessons.length} bài học{drafts > 0 && `, ${drafts} bài nháp chờ kiểm định`}.
      </p>
      <GeminiPrompt
        key={nextTask(planned)}
        planned={planned}
        mapId={fileOf(planned, 'write_map')!.file_id!}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={syncing || auth !== 'connected'}
          onClick={() => void runSync(id)}
        >
          <RefreshCw size={16} aria-hidden className={syncing ? 'animate-spin' : ''} />
          Kiểm tra bài mới
        </Button>
        <a
          href={`https://drive.google.com/drive/folders/${encodeURIComponent(id)}`}
          target="_blank"
          rel="noreferrer"
          className={buttonClass('secondary')}
        >
          <ExternalLink size={16} aria-hidden />
          Mở thư mục Drive
        </a>
      </div>
      <p className="text-muted">
        Ứng dụng đọc bài mới và cập nhật danh sách cho Gemini mỗi khi bạn mở lớp này. Chưa cài skill
        hoặc chưa đặt lịch?{' '}
        <Link to="/guide" className="font-medium text-accent-ink underline">
          Xem hướng dẫn
        </Link>
      </p>
    </div>
  )
}

function GeminiPrompt({ planned, mapId }: { planned: PlannedClass; mapId: string }) {
  const next = nextTask(planned)
  const [task, setTask] = useState<Task>(next ?? 'week')
  const [copied, setCopied] = useState(false)
  const [shown, setShown] = useState(false)
  const prompt = promptFor(task, mapId)
  if (!next) return <p>Gemini đã soạn xong mọi bài trong kế hoạch.</p>
  return (
    <div className="space-y-3">
      <label className="block font-medium">
        Lệnh gửi cho Gemini
        <select
          value={task}
          onChange={(e) => {
            setTask(e.target.value as Task)
            setCopied(false)
          }}
          className={fieldClass}
        >
          {(Object.keys(taskLabels) as Task[]).map((key) => (
            <option key={key} value={key}>
              {taskLabels[key]}
              {key === next ? ' (nên làm tiếp)' : ''}
            </option>
          ))}
        </select>
      </label>
      <Button
        onClick={() =>
          void navigator.clipboard.writeText(prompt).then(
            () => setCopied(true),
            // Not allowed here: the text is shown to be copied by hand.
            () => setShown(true),
          )
        }
      >
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        {copied ? 'Đã sao chép' : 'Sao chép lệnh'}
      </Button>
      <details open={shown} onToggle={(e) => setShown(e.currentTarget.open)}>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1 text-muted">
          <ChevronRight size={16} aria-hidden className="fold" />
          Xem nội dung lệnh
        </summary>
        <pre className="rounded-lg bg-soft p-3 font-sans break-words whitespace-pre-wrap select-all">
          {prompt}
        </pre>
      </details>
    </div>
  )
}
