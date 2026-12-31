import { Plus, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { errorMessage } from '../lib/messages'
import { addRecipient, normalizeConfig, recipients, removeRecipient } from '../lib/notifications'
import { parseUrl } from '../lib/parseUrl'
import { normalizeEmail, type NotificationConfig, type RegisteredLearner } from '../schemas'
import { fieldClass } from './settings/field'
import { Badge, Button, ErrorNote, iconButtonClass, Section } from './ui'

/** Who gets study alerts, for whoever may decide that. */
export function ManageNotifications({
  config,
  learners,
  canSwitchOff = false,
  hidesLearners = false,
  onSave,
}: {
  config: NotificationConfig
  learners: RegisteredLearner[]
  /** Elsewhere only the manifest turns alerts off. */
  canSwitchOff?: boolean
  /** When the list of members already offers the choice. */
  hidesLearners?: boolean
  /** Applies the change to the latest settings and stores them. */
  onSave: (change: (config: NotificationConfig) => NotificationConfig) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [email, setEmail] = useState('')
  const [url, setUrl] = useState(config.app_url || window.location.origin)
  const [invalid, setInvalid] = useState<'email' | 'url'>()

  const owner = learners.find((l) => l.role === 'owner')?.email
  const save = async (change: (config: NotificationConfig) => NotificationConfig) => {
    setBusy(true)
    setError(undefined)
    try {
      await onSave((latest) => {
        const main = normalizeEmail(latest.recipient_email) ?? owner
        return change(normalizeConfig({ ...latest, recipient_email: main }))
      })
      return true
    } catch (e) {
      setError(e)
      return false
    } finally {
      setBusy(false)
    }
  }

  const add = async (event: FormEvent) => {
    event.preventDefault()
    const valid = normalizeEmail(email)
    setInvalid(valid ? undefined : 'email')
    if (valid && (await save((c) => addRecipient(c, valid)))) setEmail('')
  }
  const saveUrl = async (event: FormEvent) => {
    event.preventDefault()
    const text = url.trim().replace(/\/+$/, '')
    const isValid = !text || (parseUrl(text) !== undefined && /^https?:\/\//i.test(text))
    setInvalid(isValid ? undefined : 'url')
    if (isValid) await save((c) => ({ ...c, app_url: text }))
  }

  const list = recipients(config, learners).filter(
    ({ email }) => !hidesLearners || !learners.some((l) => normalizeEmail(l.email) === email),
  )
  const isSaved = (config.app_url ?? '') === url.trim().replace(/\/+$/, '')
  return (
    <Section title={hidesLearners ? 'Gmail nhắc bài của lớp' : 'Quản lý thông báo của lớp'}>
      {!config.enabled && (
        <p className="text-sm text-muted">
          Email nhắc bài của lớp đang tắt.
        </p>
      )}
      {canSwitchOff && (
        <Button
          variant="secondary"
          disabled={busy}
          onClick={() => void save((c) => ({ ...c, enabled: !c.enabled }))}
        >
          {config.enabled ? 'Tắt email nhắc bài của lớp' : 'Bật email nhắc bài của lớp'}
        </Button>
      )}
      {!normalizeEmail(config.recipient_email) && (
        <p className="text-sm text-muted">Người nhận chính là tài khoản đang chạy Gemini.</p>
      )}
      <ul aria-label="Người nhận email nhắc bài" className="divide-y divide-line">
        {list.map((person) => (
          <li key={person.email} className="flex items-center gap-2 py-1 text-sm">
            <div className="min-w-0 flex-1">
              {person.name && <p className="break-words">{person.name}</p>}
              <p className="break-all text-muted">{person.email}</p>
              {person.status === 'off' && <Badge>Tự tắt nhắc bài</Badge>}
              {person.status === 'excluded' && <Badge tone="warn">Đã gỡ</Badge>}
            </div>
            {person.status === 'excluded' ? (
              <button
                type="button"
                disabled={busy}
                aria-label={`Thêm lại ${person.email}`}
                onClick={() => void save((c) => addRecipient(c, person.email))}
                className={iconButtonClass}
              >
                <Plus size={18} aria-hidden />
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                aria-label={`Gỡ ${person.email}`}
                onClick={() => void save((c) => removeRecipient(c, person.email, learners))}
                className={iconButtonClass}
              >
                <X size={18} aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      <form noValidate onSubmit={(e) => void add(e)} className="space-y-2">
        <label className="block text-sm font-medium">
          {hidesLearners ? 'Thêm người nhận ngoài lớp' : 'Thêm người nhận'}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ten@gmail.com"
            aria-invalid={invalid === 'email'}
            className={`${fieldClass} mt-1`}
          />
        </label>
        {invalid === 'email' && <ErrorNote>Email không đúng định dạng.</ErrorNote>}
        <Button type="submit" variant="secondary" disabled={busy || !email.trim()}>
          Thêm email
        </Button>
      </form>
      <form noValidate onSubmit={(e) => void saveUrl(e)} className="space-y-2">
        <label className="block text-sm font-medium">
          Địa chỉ web app trong email
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={invalid === 'url'}
            className={`${fieldClass} mt-1`}
          />
        </label>
        {invalid === 'url' && (
          <ErrorNote>Địa chỉ phải bắt đầu bằng http:// hoặc https://.</ErrorNote>
        )}
        {/^https?:\/\/(localhost|127\.)/i.test(url.trim()) && (
          <p className="text-sm text-muted">
            Địa chỉ localhost chỉ mở được trên máy này. Hãy nhập địa chỉ đã triển khai.
          </p>
        )}
        <Button type="submit" variant="secondary" disabled={busy || isSaved}>
          {isSaved ? 'Đã lưu địa chỉ' : 'Lưu địa chỉ'}
        </Button>
      </form>
      {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
    </Section>
  )
}
