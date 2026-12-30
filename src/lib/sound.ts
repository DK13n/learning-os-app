import { createSavedStore } from './store'

export type Volume = 'off' | 'low' | 'normal'
const gains = { off: 0, low: 0.35, normal: 1 }

const store = createSavedStore<{ volume: Volume }>('learning-os.sound', { volume: 'normal' })
export const useVolume = () => store.use().volume
export const setVolume = (volume: Volume) => store.update({ volume })

/** Start and length in seconds, pitch in Hz (sliding to `to`), loudness from 0 to 1. */
interface Note {
  at?: number
  for: number
  hz: number
  to?: number
  loud: number
}

/** Short and quiet, made in code so that there is nothing to download. */
const sounds = {
  flip: [{ for: 0.09, hz: 320, to: 560, loud: 0.1 }],
  turn: [{ for: 0.08, hz: 460, to: 280, loud: 0.09 }],
  mark: [{ for: 0.05, hz: 740, loud: 0.09 }],
  correct: [
    { for: 0.14, hz: 659, loud: 0.13 },
    { at: 0.09, for: 0.28, hz: 988, loud: 0.13 },
  ],
  // Low and soft: a hint to look again, not a buzzer.
  wrong: [
    { for: 0.14, hz: 294, loud: 0.13 },
    { at: 0.11, for: 0.24, hz: 247, loud: 0.12 },
  ],
  complete: [
    { for: 0.18, hz: 523, loud: 0.11 },
    { at: 0.1, for: 0.18, hz: 659, loud: 0.11 },
    { at: 0.2, for: 0.18, hz: 784, loud: 0.11 },
    { at: 0.3, for: 0.5, hz: 1047, loud: 0.13 },
  ],
} satisfies Record<string, Note[]>
export type Sound = keyof typeof sounds

let context: AudioContext | undefined

/** Call it from a tap or key press: browsers keep audio off until then. */
export function playSound(sound: Sound): void {
  const volume = gains[store.get().volume] ?? 0
  if (!volume || typeof AudioContext === 'undefined') return
  try {
    context ??= new AudioContext()
    if (context.state !== 'running') void context.resume().catch(() => undefined)
    for (const note of sounds[sound] as Note[]) playNote(context, note, volume)
  } catch {
    // A device without sound output must not stop the lesson.
  }
}

function playNote(ctx: AudioContext, note: Note, volume: number) {
  const start = ctx.currentTime + (note.at ?? 0)
  const end = start + note.for
  const tone = ctx.createOscillator()
  const gain = ctx.createGain()
  tone.type = 'triangle'
  tone.frequency.setValueAtTime(note.hz, start)
  if (note.to) tone.frequency.exponentialRampToValueAtTime(note.to, end)
  // Fades in and out, since a hard edge clicks.
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(note.loud * volume, start + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, end)
  tone.connect(gain).connect(ctx.destination)
  tone.start(start)
  tone.stop(end)
}
