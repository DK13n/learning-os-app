import { Volume1, Volume2, VolumeX } from 'lucide-react'
import { playSound, setVolume, useVolume, type Volume } from '../../lib/sound'
import { Choice } from '../ThemeToggle'

const options: { value: Volume; label: string; Icon: typeof Volume1 }[] = [
  { value: 'off', label: 'Tắt', Icon: VolumeX },
  { value: 'low', label: 'Nhỏ', Icon: Volume1 },
  { value: 'normal', label: 'Vừa', Icon: Volume2 },
]

export function SoundSettings() {
  return (
    <Choice
      label="Âm thanh thao tác"
      options={options}
      value={useVolume()}
      onChange={(volume) => {
        setVolume(volume)
        playSound('correct')
      }}
    />
  )
}
