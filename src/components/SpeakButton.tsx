import { Square, Volume2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { canSpeak, speak, stopSpeaking } from '../lib/speech'
import { iconButtonClass } from './ui'

export function SpeakButton({
  text,
  lang,
  label,
  audioUrl,
}: {
  text: string
  lang: string
  label?: string
  /** A recording to prefer; the browser's voice reads the text if it does not play. */
  audioUrl?: string
}) {
  const [playing, setPlaying] = useState(false)
  const recording = useRef<HTMLAudioElement>(undefined)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      recording.current?.pause()
    }
  }, [])
  if (!canSpeak() && !audioUrl) return null

  /** False if the recording could not start. */
  const play = async (url: string) => {
    const audio = new Audio(url)
    recording.current = audio
    const over = new Promise((resolve) => {
      audio.onended = audio.onpause = resolve
    })
    try {
      await audio.play()
    } catch {
      return false
    }
    await over
    return true
  }
  const toggle = async () => {
    stopSpeaking()
    recording.current?.pause()
    if (playing) {
      setPlaying(false)
      return
    }
    setPlaying(true)
    const played = audioUrl !== undefined && (await play(audioUrl))
    if (!played && canSpeak()) await speak(text, lang)
    if (mounted.current) setPlaying(false)
  }
  const Icon = playing ? Square : Volume2
  return (
    <button
      type="button"
      onClick={() => void toggle()}
      aria-label={playing ? 'Dừng đọc' : (label ?? `Nghe: ${text}`)}
      className={iconButtonClass}
    >
      <Icon size={18} aria-hidden />
    </button>
  )
}
