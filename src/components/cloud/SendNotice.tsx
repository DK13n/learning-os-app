import { Send, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { errorMessage, timeAgo } from '../../lib/messages'
import { useAction, useRemote } from '../../lib/useRemote'
import type { Classroom } from '../../services/cache/db'
import type { Member } from '../../services/cloud/classes'
import { deleteMessage, listMessages, sendMessage } from '../../services/cloud/notices'
import { fieldClass } from '../settings/field'
import { Badge, Button, ErrorNote, iconButtonClass } from '../ui'

const MAX_BODY = 500

/** The owner writes to the bell of all learners, or of some. */
export function SendNotice({ classroom, members }: { classroom: Classroom; members: Member[] }) {
  const { busy, error, run } = useAction()
  const sent = useRemote(() => listMessages(classroom), classroom.id)
  // Stays the same until it arrived, so that trying again cannot send it twice.
  const [noticeId, setNoticeId] = useState(() => crypto.randomUUID())
  const [body, setBody] = useState('')
  const [toAll, setToAll] = useState(true)
  const [chosen, setChosen] = useState<string[]>([])
  const [reached, setReached] = useState<number>()

  const learners = members.filter((m) => m.role === 'learner')
  const reachable = learners.filter((m) => m.bell)
  const recipients = toAll ? reachable : reachable.filter((m) => chosen.includes(m.user_id))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setReached(undefined)
    await run(async () => {
      const count = await sendMessage(classroom, {
        notice_id: noticeId,
        body: body.trim(),
        ...(!toAll && { user_ids: recipients.map((m) => m.user_id) }),
      })
      setNoticeId(crypto.randomUUID())
      setBody('')
      setReached(count)
      await sent.reload()
    })
  }
  const takeBack = (id: string) =>
    run(async () => {
      await deleteMessage(classroom, id)
      await sent.reload()
    })

  return (
    <section className="space-y-3">
      <h2 className="title text-lg font-semibold">Gửi thông báo cho lớp</h2>
      <p className="text-sm text-muted">
        Tin hiện ở chuông trong ứng dụng, không gửi qua Gmail. Ai đã tắt chuông của lớp thì không nhận.
      </p>
      {!learners.length ? (
        <p className="text-sm">Lớp chưa có người học. Hãy gửi link mời trước.</p>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-3">
          <label className="block text-sm font-medium">
            Nội dung
            <textarea
              rows={3}
              maxLength={MAX_BODY}
              value={body}
              onChange={(e) => {
                setBody(e.target.value)
                setReached(undefined)
              }}
              placeholder="Ví dụ: Tuần này lớp nghỉ, tuần sau học tiếp."
              className={`${fieldClass} py-2`}
            />
          </label>
          <fieldset className="text-sm">
            <legend className="font-medium">Người nhận</legend>
            <div className="mt-1 flex flex-wrap gap-x-6">
              {[true, false].map((all) => (
                <label key={String(all)} className="flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    name="recipients"
                    checked={toAll === all}
                    onChange={() => setToAll(all)}
                    className="size-5 accent-accent"
                  />
                  {all ? 'Tất cả người học' : 'Chọn người'}
                </label>
              ))}
            </div>
            {!toAll && (
              <ul className="divide-y divide-line panel px-4">
                {learners.map((m) => (
                  <li key={m.user_id}>
                    <label className="flex min-h-11 items-center gap-3 py-2">
                      <input
                        type="checkbox"
                        disabled={!m.bell}
                        checked={m.bell && chosen.includes(m.user_id)}
                        onChange={(e) =>
                          setChosen(
                            e.target.checked
                              ? [...chosen, m.user_id]
                              : chosen.filter((id) => id !== m.user_id),
                          )
                        }
                        className="size-5 shrink-0 accent-accent"
                      />
                      <span className="min-w-0 flex-1 break-words">
                        {m.name && <span className="block">{m.name}</span>}
                        <span className="block break-all text-muted">{m.email}</span>
                      </span>
                      {!m.bell && <Badge>Tự tắt chuông</Badge>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy || !body.trim() || !recipients.length}>
              <Send size={16} aria-hidden />
              {toAll ? 'Gửi cho tất cả' : 'Gửi'} ({recipients.length} người)
            </Button>
            <span role="status" className="text-sm text-muted">
              {reached !== undefined && `Đã gửi cho ${reached} người.`}
            </span>
          </div>
        </form>
      )}
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      {sent.data && sent.data.length > 0 && (
        <details className="panel px-4 text-sm">
          <summary className="min-h-11 cursor-pointer py-3 font-medium">
            Tin đã gửi ({sent.data.length})
          </summary>
          <ul className="divide-y divide-line">
            {sent.data.map((message) => (
              <li key={message.notice_id} className="flex items-start gap-2 py-2">
                <div className="min-w-0 flex-1 break-words">
                  <p className="whitespace-pre-wrap">{message.body}</p>
                  <p className="text-muted">
                    {message.recipients} người nhận, {timeAgo(message.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Thu hồi tin: ${message.body}`}
                  onClick={() => void takeBack(message.notice_id)}
                  className={iconButtonClass}
                >
                  <Trash2 size={18} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
