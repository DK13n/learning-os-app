import { useState } from 'react'
import { translateSettings } from '../../lib/settings'
import { Button } from '../ui'
import { fieldClass } from './field'

export function TranslateSettings() {
  const current = translateSettings.use()
  const [url, setUrl] = useState(current.libreUrl)
  const [key, setKey] = useState(current.libreKey)
  const [saved, setSaved] = useState(false)
  return (
    <form
      className="space-y-3"
      onChange={() => setSaved(false)}
      onSubmit={(e) => {
        e.preventDefault()
        translateSettings.update({ libreUrl: url.trim(), libreKey: key.trim() })
        setSaved(true)
      }}
    >
      <p className="text-sm text-muted">
        Mặc định dùng MyMemory, không cần khóa. Nếu bạn có máy chủ LibreTranslate, hãy nhập địa chỉ
        để dùng thay.
      </p>
      <label className="block text-sm font-medium">
        Địa chỉ LibreTranslate
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://"
          className={fieldClass}
        />
      </label>
      {url && (
        <label className="block text-sm font-medium">
          Khóa LibreTranslate (nếu máy chủ yêu cầu)
          <input
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            className={fieldClass}
          />
        </label>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary">
          Lưu
        </Button>
        <span role="status" className="text-sm text-muted">
          {saved && 'Đã lưu.'}
        </span>
      </div>
    </form>
  )
}
