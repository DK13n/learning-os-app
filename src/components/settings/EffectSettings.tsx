import { Sparkle, Sparkles, X } from 'lucide-react'
import { useState } from 'react'
import { setEffects, useEffects, useReducedMotion, type Effects } from '../../lib/effects'
import { BarFill, CorrectMark } from '../Effects'
import { Choice } from '../ThemeToggle'

const options: { value: Effects; label: string; Icon: typeof X }[] = [
  { value: 'full', label: 'Đầy đủ', Icon: Sparkles },
  { value: 'light', label: 'Nhẹ', Icon: Sparkle },
  { value: 'off', label: 'Tắt', Icon: X },
]

export function EffectSettings() {
  /** Every press plays the example again. */
  const [plays, setPlays] = useState(0)
  const isCalm = useReducedMotion()
  return (
    <div className="space-y-4">
      <Choice
        label="Hiệu ứng"
        options={options}
        value={useEffects()}
        onChange={(level) => {
          setEffects(level)
          setPlays(plays + 1)
        }}
      />
      {isCalm && (
        <p className="text-sm text-muted">
          Máy của bạn đang bật Giảm chuyển động, nên app không chạy hiệu ứng.
        </p>
      )}
      <div aria-hidden className="space-y-3 rounded-lg bg-good-soft p-4">
        <p className="flex items-center gap-2 font-semibold text-good-ink">
          <CorrectMark key={plays} />
          Đạt, 100%
        </p>
        <div className="bar">
          <BarFill percent={((plays % 4) + 1) * 25} />
        </div>
      </div>
    </div>
  )
}
