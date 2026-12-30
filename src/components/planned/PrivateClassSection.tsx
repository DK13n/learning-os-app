import { useState } from 'react'
import { errorMessage } from '../../lib/messages'
import { useAccountEmail, useAuthState } from '../../lib/sync'
import { useAction, useRemote } from '../../lib/useRemote'
import { InvalidFileError } from '../../services/drive/errors'
import { pickCoursePlan } from '../../services/drive/picker'
import {
  createPlannedClass,
  findPlannedClasses,
  openPlannedClass,
  previewPlan,
  type ChosenPlan,
} from '../../services/planned/open'
import { GoogleConnectButton } from '../GoogleConnect'
import { Button, ErrorNote } from '../ui'

interface Props {
  /** The files are created or read by the first sync, on the page of the class. */
  onOpened: (classroomId: string) => void
  /** Runs `work` while the dialog is out of the way of Google's window. */
  aside: <T>(work: () => Promise<T>) => Promise<T>
}

/** Makes a private class from a course plan, or opens one made on another device. */
export function PrivateClassSection(props: Props) {
  const auth = useAuthState()
  const account = useAccountEmail()
  return (
    <section className="space-y-4">
      <div>
        <h3 className="font-semibold">Lớp riêng tư của bạn</h3>
        <p className="mt-1 text-sm text-muted">
          Tạo từ file course_plan.json do Gemini soạn. Ứng dụng tạo sẵn các file trong Drive của bạn
          để Gemini ghi bài vào. Bài học và kết quả không gửi lên máy chủ của ứng dụng.
        </p>
      </div>
      {auth === 'connected' ? (
        <Connected key={account} account={account} {...props} />
      ) : (
        <GoogleConnectButton label="Kết nối Google để tạo lớp" />
      )}
    </section>
  )
}

function Connected({ account, onOpened, aside }: Props & { account: string }) {
  const { data: found, error: failed } = useRemote(findPlannedClasses, account)
  const { busy, error, run } = useAction()
  const [chosen, setChosen] = useState<ChosenPlan>()

  const choose = () =>
    run(async () => {
      const fileId = await aside(pickCoursePlan)
      if (!fileId) return
      setChosen(undefined)
      setChosen(await previewPlan(fileId))
    })
  const open = (folderId: string) =>
    run(async () => {
      if (await openPlannedClass(folderId)) onOpened(folderId)
    })
  const create = (plan: ChosenPlan) =>
    run(async () => onOpened((await createPlannedClass(plan)).id))

  const others = found?.filter((item) => item.folderId !== chosen?.existingId) ?? []
  return (
    <>
      {error instanceof InvalidFileError ? (
        <ErrorNote>
          <p className="font-medium">Kế hoạch có lỗi. Nhờ Gemini sửa các chỗ sau rồi chọn lại file:</p>
          <ul className="mt-1 list-disc pl-5">
            {error.problem.issues.map(({ path, message }, i) => (
              <li key={i}>{path ? `${path}: ${message}` : message}</li>
            ))}
          </ul>
        </ErrorNote>
      ) : (
        error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>
      )}
      {chosen && <Preview chosen={chosen} />}
      <div className="flex flex-wrap gap-2">
        {chosen &&
          (chosen.existingId ? (
            <Button disabled={busy} onClick={() => void open(chosen.existingId!)}>
              Mở lớp đã tạo
            </Button>
          ) : (
            <Button disabled={busy} onClick={() => void create(chosen)}>
              {busy ? 'Đang tạo lớp' : 'Tạo lớp'}
            </Button>
          ))}
        <Button variant={chosen ? 'secondary' : 'primary'} disabled={busy} onClick={() => void choose()}>
          {chosen ? 'Chọn file khác' : busy ? 'Đang mở' : 'Chọn course_plan.json'}
        </Button>
      </div>
      {failed !== undefined && <ErrorNote>{errorMessage(failed)}</ErrorNote>}
      {others.length > 0 && (
        <div>
          <h4 className="text-sm font-medium">Lớp bạn đã tạo, chưa có trên máy này</h4>
          <ul className="mt-2 space-y-2">
            {others.map(({ folderId, title }) => (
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

function Preview({ chosen: { plan, fileCount, existingId } }: { chosen: ChosenPlan }) {
  const lessons = plan.weeks.reduce((sum, week) => sum + week.sessions.length, 0)
  return (
    <div className="rounded-lg bg-soft p-3 text-sm">
      <p className="font-medium break-words">{plan.title}</p>
      <p>
        {plan.weeks.length} tuần, {lessons} buổi học
      </p>
      <p className="mt-1 text-muted">
        {existingId
          ? 'Bạn đã tạo lớp từ file này.'
          : `Ứng dụng sẽ tạo một thư mục với ${fileCount} file trong Drive của bạn.`}
      </p>
    </div>
  )
}
