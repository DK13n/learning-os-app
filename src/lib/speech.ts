/** Text-to-speech and speech recognition from the browser. */
import { speechSettings } from './settings'
import { createStore } from './store'

export const canSpeak = () => typeof speechSynthesis !== 'undefined'

const tag = (text: string) => text.replace('_', '-').toLowerCase()
export const baseTag = (lang: string) => tag(lang).split('-')[0]!

const voiceStore = createStore<SpeechSynthesisVoice[]>([])
if (canSpeak()) {
  // Browsers load the list in the background.
  const refresh = () => voiceStore.set(speechSynthesis.getVoices())
  refresh()
  speechSynthesis.addEventListener?.('voiceschanged', refresh)
}
export const useVoices = voiceStore.use

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices()
  const preferred = speechSettings.get().voices[baseTag(lang)]
  return (
    voices.find((v) => v.voiceURI === preferred) ??
    voices.find((v) => tag(v.lang) === tag(lang)) ??
    voices.find((v) => baseTag(v.lang) === baseTag(lang))
  )
}

/** Chrome cuts off long utterances, so text is spoken a sentence or two at a time. */
const chunks = (text: string) => text.match(/[^.!?。！？\n]+[.!?。！？\n]*/g) ?? [text]

/** Resolves true when everything was spoken, false if it was cancelled or failed. */
export async function speak(text: string, lang: string, rate = 1): Promise<boolean> {
  for (const chunk of chunks(text)) {
    if (!chunk.trim()) continue
    const finished = await new Promise<boolean>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(chunk)
      utterance.lang = lang
      utterance.rate = rate * speechSettings.get().rate
      const voice = pickVoice(lang)
      if (voice) utterance.voice = voice
      utterance.onend = () => resolve(true)
      utterance.onerror = () => resolve(false)
      speechSynthesis.speak(utterance)
    })
    if (!finished) return false
  }
  return true
}

export const stopSpeaking = () => {
  if (canSpeak()) speechSynthesis.cancel()
}

export interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

/** Undefined where the browser has no speech recognition, e.g. Firefox. */
export function createRecognition(lang: string): Recognition | undefined {
  const scope = globalThis as unknown as Record<string, (new () => Recognition) | undefined>
  const Constructor = scope.SpeechRecognition ?? scope.webkitSpeechRecognition
  if (!Constructor) return undefined
  const recognition = new Constructor()
  recognition.lang = lang
  recognition.continuous = true
  recognition.interimResults = true
  return recognition
}
