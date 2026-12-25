import { useState } from 'react'
import { errorMessage } from '../../lib/messages'
import { aiSettings } from '../../lib/settings'
import { defaultModels, listModels, type AIProvider } from '../../services/tools/ai'
import { Button, ErrorNote } from '../ui'
import { fieldClass } from './field'

const providers: { id: AIProvider; name: string; keyPage: string }[] = [
  { id: 'gemini', name: 'Google Gemini', keyPage: 'https://aistudio.google.com/apikey' },
  { id: 'openai', name: 'OpenAI', keyPage: 'https://platform.openai.com/api-keys' },
  { id: 'claude', name: 'Anthropic Claude', keyPage: 'https://platform.claude.com/settings/keys' },
]

export function AiSettings() {
  const { provider } = aiSettings.use()
  const current = providers.find((p) => p.id === provider) ?? providers[0]!
  return (
    <>
      <p className="text-sm text-muted">
        Khóa chỉ lưu trên trình duyệt này và chỉ được gửi tới nhà cung cấp bạn chọn. Chi phí tính vào
        tài khoản của bạn. Hãy đặt hạn mức chi tiêu cho khóa và không nhập khóa trên máy dùng chung.
      </p>
      <fieldset>
        <legend className="text-sm font-medium">Nhà cung cấp</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {providers.map(({ id, name }) => (
            <label
              key={id}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-card px-3 text-sm has-checked:border-accent has-checked:bg-accent-soft"
            >
              <input
                type="radio"
                name="ai-provider"
                className="accent-accent"
                checked={id === provider}
                onChange={() => aiSettings.update({ provider: id })}
              />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      <KeyForm key={provider} {...current} />
    </>
  )
}

function KeyForm({ id, name, keyPage }: (typeof providers)[number]) {
  const { keys, models, available } = aiSettings.use()
  const saved = keys[id]
  const [value, setValue] = useState('')
  const [checking, setChecking] = useState(false)
  const [valid, setValid] = useState(false)
  const [error, setError] = useState<unknown>()
  const model = models[id] ?? defaultModels[id]
  const listed = available[id] ?? []
  // The model in use stays selectable even if the provider does not list it.
  const options = listed.some((m) => m.id === model) ? listed : [{ id: model, label: model }, ...listed]

  const check = async (key: string) => {
    setChecking(true)
    setValid(false)
    setError(undefined)
    try {
      const found = await listModels(id, key)
      aiSettings.update({ available: { ...aiSettings.get().available, [id]: found } })
      setValid(true)
    } catch (e) {
      setError(e)
    } finally {
      setChecking(false)
    }
  }
  const save = () => {
    const key = value.trim()
    if (!key) return
    aiSettings.update({ keys: { ...keys, [id]: key } })
    setValue('')
    void check(key)
  }
  const remove = () => {
    aiSettings.update({ keys: { ...keys, [id]: undefined } })
    setValid(false)
    setError(undefined)
  }

  return (
    <div className="space-y-4">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="block text-sm font-medium">
          Khóa API {name}
          <input
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={saved ? `Đã lưu khóa kết thúc bằng ${saved.slice(-4)}` : 'Dán khóa API'}
            className={fieldClass}
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!value.trim() || checking}>
            {saved ? 'Thay khóa' : 'Lưu khóa'}
          </Button>
          {saved && (
            <>
              <Button variant="secondary" disabled={checking} onClick={() => void check(saved)}>
                {checking ? 'Đang kiểm tra' : 'Kiểm tra khóa'}
              </Button>
              <Button variant="secondary" disabled={checking} onClick={remove}>
                Xóa khóa
              </Button>
            </>
          )}
          <a
            href={keyPage}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center px-1 text-sm text-accent-ink underline"
          >
            Lấy khóa ở {name}
          </a>
        </div>
        <p role="status" className="text-sm text-good-ink empty:hidden">
          {valid && 'Khóa dùng được.'}
        </p>
        {error !== undefined && <ErrorNote>{errorMessage(error)}</ErrorNote>}
      </form>
      {saved && (
        <label className="block text-sm font-medium">
          Model
          <select
            value={model}
            onChange={(e) => aiSettings.update({ models: { ...models, [id]: e.target.value } })}
            className={fieldClass}
          >
            {options.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
                {m.id === defaultModels[id] && ' (mặc định, chi phí thấp)'}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}
