import { Check } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { errorMessage } from '../../lib/messages'
import { useAccountEmail, useAuthState } from '../../lib/sync'
import { useAction, useRemote } from '../../lib/useRemote'
import { InvalidFileError } from '../../services/drive/errors'
import { pickClassFolder, pickCoursePlan } from '../../services/drive/picker'
import {
  createPlannedClass,
  findPlannedClasses,
  inspectFolder,
  openPlannedClass,
  previewPlan,
  type ChosenPlan,
  type FreeFolder,
} from '../../services/planned/open'
import { GoogleConnectButton } from '../GoogleConnect'
import { Button, ErrorNote } from '../ui'

interface Props {
  /** The files are created or read by the first sync, on the page of the class. */
  onOpened: (classroomId: string) => void
  /** Runs `work` while the dialog is out of the way of Google's window. */
  aside: <T>(work: () => Promise<T>) => Promise<T>
}

/** Makes a class of a folder that holds a course plan, or opens the class it already has. */
export function PrivateClassSection(props: Props) {
  const auth = useAuthState()
  const account = useAccountEmail()
  return (
    <section className="space-y-4">
      <div>
        <h3 className="font-semibold">Lớp riêng tư của bạn</h3>
        <p className="mt-1 text-sm text-muted">
          Chọn thư mục Drive có course_plan.json do Gemini soạn. Ứng dụng tạo các file còn lại ngay
          trong thư mục đó. Nếu thư mục đã có lớp, ứng dụng mở lớp đó và giữ nguyên mọi file. Bài học
          và kết quả không gửi lên máy chủ của ứng dụng.
        </p>
        <p className="mt-2 text-sm">
          Chưa có file này?{' '}
          <Link to="/guide" className="font-medium text-accent-ink underline">
            Xem hướng dẫn từng bước
          </Link>
        </p>
      </div>
      {auth === 'connected' ? (
        <Connected key={account} account={account} {...props} />
      ) : (
        <GoogleConnectButton label="Kết nối Google để tiếp tục" />
      )}
    </section>
  )
}

function Connected({ account, onOpened, aside }: Props & { account: string }) {
  const { data: found, error: failed } = useRemote(findPlannedClasses, account)
  const { busy, error, run } = useAction()
  const [folder, setFolder] = useState<FreeFolder>()
  const [chosen, setChosen] = useState<ChosenPlan>()

  const preview = async (from: FreeFolder, known?: string) => {
    setChosen(undefined)
    const fileId = known ?? (await aside(() => pickCoursePlan(from.id)))
    if (fileId) setChosen(await previewPlan(from, fileId))
  }
  const chooseFolder = () =>
    run(async () => {
      const folderId = await aside(pickClassFolder)
      if (!folderId) return
      setFolder(undefined)
      setChosen(undefined)
      const state = await inspectFolder(folderId)
      if ('existingId' in state) return onOpened(await openPlannedClass(state.existingId))
      setFolder(state.folder)
      const { planIds } = state.folder
      await preview(state.folder, planIds.length === 1 ? planIds[0] : undefined)
    })
  const open = (folderId: string) => run(async () => onOpened(await openPlannedClass(folderId)))

  return (
    <>
      {error instanceof InvalidFileError ? (
        <ErrorNote>
          <p className="font-medium">Kế hoạch có lỗi. Nhờ Gemini sửa các chỗ sau rồi chọn lại:</p>
          <ul className="mt-1 list-disc pl-5">
            {error.problem.issues.map(({ path, message }, i) => (
              <li key={i}>{path ? `${path}: ${message}` : message}</li>
            ))}
          </ul>
        </ErrorNote>
      ) : (
        error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>
      )}
      {folder && (
        <ol className="space-y-2 rounded-lg bg-soft p-3 text-sm">
          <Step done>Thư mục lớp: {folder.name}</Step>
          {chosen ? (
            <Step done>
              {chosen.plan.title}: {chosen.plan.weeks.length} tuần,{' '}
              {chosen.plan.weeks.reduce((sum, week) => sum + week.sessions.length, 0)} buổi học
            </Step>
          ) : (
            <Step>Chọn course_plan.json trong thư mục này</Step>
          )}
          {chosen?.existing && (
            <li className="text-warn-ink">
              Kế hoạch này đã được dùng cho lớp ở thư mục {chosen.existing.title}. Hãy mở lớp đó để
              không có hai lớp trùng nhau.
            </li>
          )}
          {chosen && !chosen.existing && (
            <li className="text-muted">
              Ứng dụng sẽ tạo {chosen.fileCount} file mới trong thư mục, không sửa file đang có.
            </li>
          )}
          {folder.isShared && (
            <li className="text-warn-ink">
              Thư mục này đang được chia sẻ. Gemini có thể dừng lại xin duyệt mỗi lần ghi bài. Nên bỏ
              chia sẻ trước khi tạo lớp.
            </li>
          )}
        </ol>
      )}
      <div className="flex flex-wrap gap-2">
        {chosen?.existing && (
          <Button disabled={busy} onClick={() => void open(chosen.existing!.folderId)}>
            Mở lớp đã tạo
          </Button>
        )}
        {chosen && !chosen.existing && (
          <Button
            disabled={busy}
            onClick={() => void run(async () => onOpened(await createPlannedClass(chosen)))}
          >
            {busy ? 'Đang tạo lớp' : 'Tạo lớp'}
          </Button>
        )}
        {folder && (
          <Button
            variant={chosen ? 'secondary' : 'primary'}
            disabled={busy}
            onClick={() => void run(() => preview(folder))}
          >
            {chosen ? 'Chọn course_plan khác' : 'Chọn course_plan.json'}
          </Button>
        )}
        <Button
          variant={folder ? 'secondary' : 'primary'}
          disabled={busy}
          onClick={() => void chooseFolder()}
        >
          {folder ? 'Đổi thư mục' : busy ? 'Đang mở' : 'Chọn thư mục lớp'}
        </Button>
      </div>
      {failed !== undefined && <ErrorNote>{errorMessage(failed)}</ErrorNote>}
      {found && found.length > 0 && (
        <div>
          <h4 className="text-sm font-medium">Lớp bạn đã tạo, chưa có trên máy này</h4>
          <ul className="mt-2 space-y-2">
            {found.map(({ folderId, title }) => (
              <li
                key={folderId}
                className="flex items-center justify-between gap-3 rounded-lg border border-line py-1 pr-1 pl-3 text-sm"
              >
                <span className="min-w-0 break-words">{title}</span>
                <Button
                  variant="secondary"
                  className="shrink-0"
                  disabled={busy}
                  aria-label={`Mở lớp ${title}`}
                  onClick={() => void open(folderId)}
                >
                  Mở
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function Step({ done = false, children }: { done?: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-2 break-words">
      <Check
        size={16}
        aria-hidden
        className={`mt-0.5 shrink-0 ${done ? 'text-good-ink' : 'invisible'}`}
      />
      <span className="min-w-0">{children}</span>
    </li>
  )
}
