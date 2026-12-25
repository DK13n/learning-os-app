import { Play, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { canSpeak, speak, stopSpeaking } from '../../lib/speech'
import type { AudioSpeechBlock } from '../../schemas'
import { Button, ErrorNote } from '../ui'
import type { BlockProps } from './types'

const webUrl = (url: string | undefined) => (url && /^https?:\/\//i.test(url) ? url : undefined)

export function AudioSpeech({ block }: BlockProps<AudioSpeechBlock>) {
  const { lang, text, dialogue_turns: turns, slow_rate: slowRate = 0.75 } = block
  const [slow, setSlow] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [activeTurn, setActiveTurn] = useState<number>()
  const [showIpa, setShowIpa] = useState(false)
  const [showTranslation, setShowTranslation] = useState(false)
  const [audioFailed, setAudioFailed] = useState(false)
  /** Changes on every start and stop, so an older playback loop knows it was replaced. */
  const session = useRef(0)
  const audio = useRef<HTMLAudioElement>(null)
  const audioUrl = audioFailed ? undefined : webUrl(block.audio_url)
  const lines = turns?.length ? turns : undefined
  const hasTranslation = block.translation || lines?.some((turn) => turn.translation)

  const stop = () => {
    session.current++
    stopSpeaking()
    audio.current?.pause()
    setPlaying(false)
    setActiveTurn(undefined)
  }
  useEffect(
    () => () => {
      session.current++
      stopSpeaking()
    },
    [],
  )

  const play = async (from = 0, only = false) => {
    stop()
    const mine = ++session.current
    setPlaying(true)
    const rate = slow ? slowRate : 1
    if (audioUrl && audio.current && !only) {
      audio.current.currentTime = 0
      audio.current.playbackRate = rate
      try {
        await audio.current.play()
        return // `onEnded` finishes the session.
      } catch {
        if (mine !== session.current) return
        setAudioFailed(true)
      }
    }
    const queue = lines ? lines.slice(from, only ? from + 1 : undefined) : [{ text }]
    for (const [i, line] of queue.entries()) {
      if (mine !== session.current) return
      if (lines) setActiveTurn(from + i)
      if (!(await speak(line.text, lang, rate))) break
    }
    if (mine === session.current) stop()
  }

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
      {block.title && <h3 className="font-semibold">{block.title}</h3>}
      {lines ? (
        <ol className="space-y-1">
          {lines.map((turn, i) => (
            <li key={i}>
              <button
                type="button"
                lang={lang}
                onClick={() => void play(i, true)}
                aria-current={activeTurn === i || undefined}
                className="block min-h-11 w-full rounded-lg px-3 py-2 text-left hover:bg-soft aria-current:bg-accent-soft"
              >
                <span className="font-semibold">{turn.speaker}: </span>
                {turn.text}
                {showTranslation && turn.translation && (
                  <span className="block text-sm text-muted">{turn.translation}</span>
                )}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p lang={lang} className="text-lg">
          {text}
        </p>
      )}
      {showIpa && block.phonetic_ipa && <p className="text-muted">{block.phonetic_ipa}</p>}
      {showTranslation && block.translation && <p className="text-muted">{block.translation}</p>}

      {audioUrl && (
        <audio
          ref={audio}
          src={audioUrl}
          preload="none"
          onEnded={stop}
          onError={() => setAudioFailed(true)}
        />
      )}
      {audioUrl || canSpeak() ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => (playing ? stop() : void play())}>
            {playing ? <Square size={16} aria-hidden /> : <Play size={16} aria-hidden />}
            {playing ? 'Dừng' : 'Nghe'}
          </Button>
          <Button
            variant="secondary"
            aria-pressed={slow}
            className="aria-pressed:border-accent aria-pressed:bg-accent-soft"
            onClick={() => {
              stop()
              setSlow(!slow)
            }}
          >
            Chậm {slowRate}x
          </Button>
          {block.phonetic_ipa && (
            <Button variant="secondary" onClick={() => setShowIpa(!showIpa)}>
              {showIpa ? 'Ẩn phiên âm' : 'Phiên âm'}
            </Button>
          )}
          {hasTranslation && (
            <Button variant="secondary" onClick={() => setShowTranslation(!showTranslation)}>
              {showTranslation ? 'Ẩn bản dịch' : 'Bản dịch'}
            </Button>
          )}
        </div>
      ) : (
        <ErrorNote>Trình duyệt này không hỗ trợ đọc thành tiếng.</ErrorNote>
      )}
    </section>
  )
}
