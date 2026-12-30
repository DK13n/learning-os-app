import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../lib/messages'
import { useAction } from '../../lib/useRemote'
import type { Classroom } from '../../services/cache/db'
import { categoryLabels, type FeedbackCategory } from '../../services/cloud/classes'
import { ownsClass, sendFeedback } from '../../services/feedback'
import { fieldClass } from '../settings/field'
import { Button, ErrorNote } from '../ui'

const MAX_COMMENT = 1000

/** About a lesson, or without `lessonId` about the whole class. */
export function FeedbackForm({
  classroom,
  lessonId,
  onSent,
}: {
  classroom: Classroom
  lessonId?: string
  onSent?: () => void
}) {
  const { busy, error, run } = useAction()
  // Stays the same until it arrived, so that trying again cannot send it twice.
  const [feedbackId, setFeedbackId] = useState(() => crypto.randomUUID())
  const [categories, setCategories] = useState<FeedbackCategory[]>([])
  const [comment, setComment] = useState('')
  const [sent, setSent] = useState(false)
  const isOwner = ownsClass(classroom)
  const mustExplain = categories.includes('error') || categories.includes('other')
  const isReady = categories.length > 0 && (!mustExplain || comment.trim() !== '')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const isDone = await run(() =>
      sendFeedback(classroom, {
        feedback_id: feedbackId,
        lesson_id: lessonId,
        categories,
        comment: comment.trim() || undefined,
      }),
    )
    if (!isDone) return
    setFeedbackId(crypto.randomUUID())
    setCategories([])
    setComment('')
    setSent(true)
    onSent?.()
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <fieldset>
        <legend className="text-sm font-medium">
          {lessonId ? 'Bạn thấy bài này thế nào?' : 'Bạn thấy lớp học thế nào?'}
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(Object.keys(categoryLabels) as FeedbackCategory[]).map((category) => (
            <label
              key={category}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line px-4 text-sm has-checked:border-accent has-checked:bg-accent-soft has-checked:text-accent-ink has-focus-visible:outline-2 has-focus-visible:outline-accent"
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={categories.includes(category)}
                onChange={(e) => {
                  setSent(false)
                  setCategories(
                    e.target.checked
                      ? [...categories, category]
                      : categories.filter((c) => c !== category),
                  )
                }}
              />
              {categoryLabels[category]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-sm font-medium">
        {mustExplain ? 'Viết rõ để sửa được' : 'Viết thêm (không bắt buộc)'}
        <textarea
          rows={3}
          maxLength={MAX_COMMENT}
          required={mustExplain}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className={`${fieldClass} py-2`}
        />
      </label>
      <p className="text-sm text-muted">
        {isOwner
          ? 'Góp ý của chủ lớp được chuyển thẳng cho Gemini.'
          : 'Chủ lớp thấy tên người gửi và duyệt trước. Gemini chỉ thấy nội dung.'}
      </p>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || !isReady}>
          {busy ? 'Đang gửi' : 'Gửi góp ý'}
        </Button>
        <span role="status" className="text-sm text-muted">
          {sent && 'Đã gửi góp ý. Cảm ơn bạn.'}
        </span>
      </div>
    </form>
  )
}
