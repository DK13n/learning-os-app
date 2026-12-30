import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { errorMessage } from '../../lib/messages'
import { useAction } from '../../lib/useRemote'
import type { ClassroomView } from '../../lib/useClassroom'
import { leaveClass } from '../../services/cloud/classes'
import { Button, ErrorNote, Section } from '../ui'

export function LeaveClass({ view, onLeft }: { view: ClassroomView; onLeft: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const { busy, error, run } = useAction()
  const leave = async () => {
    if (await run(() => leaveClass(view.classroom))) onLeft()
  }
  return (
    <Section title="Rời lớp">
      {confirming ? (
        <>
          <p className="text-sm">
            Kết quả học và góp ý của bạn trong lớp này sẽ bị xóa vĩnh viễn khỏi kho online và máy này.
            Lịch sử phiên bản file trên Drive của chủ lớp có thể còn bản cũ.
          </p>
          <div className="flex gap-2">
            <Button
              variant="danger"
              className="flex-1"
              disabled={busy}
              onClick={() => void leave()}
            >
              Xóa và rời lớp
            </Button>
            <Button variant="secondary" className="flex-1" onClick={() => setConfirming(false)}>
              Ở lại
            </Button>
          </div>
        </>
      ) : (
        <Button variant="secondary" className="w-full" onClick={() => setConfirming(true)}>
          <LogOut size={16} aria-hidden />
          Rời lớp
        </Button>
      )}
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </Section>
  )
}
