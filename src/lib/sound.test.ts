// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { playSound, setVolume } from './sound'

const started = vi.fn()
const peaks: number[] = []
const param = () => ({
  setValueAtTime: vi.fn(),
  exponentialRampToValueAtTime: (value: number) => peaks.push(value),
})
class FakeAudio {
  state = 'running'
  currentTime = 0
  createOscillator = () => ({
    frequency: param(),
    connect: (node: unknown) => node,
    start: started,
    stop: vi.fn(),
  })
  createGain = () => ({ gain: param(), connect: vi.fn() })
}

beforeEach(() => vi.stubGlobal('AudioContext', FakeAudio))
afterEach(() => {
  vi.unstubAllGlobals()
  started.mockClear()
  peaks.length = 0
})

it('plays nothing when turned off, and remembers the choice', () => {
  setVolume('off')
  playSound('correct')
  expect(started).not.toHaveBeenCalled()
  expect(localStorage.getItem('learning-os.sound')).toContain('off')
})

it('is quieter on low', () => {
  setVolume('normal')
  playSound('mark')
  const normal = Math.max(...peaks)
  peaks.length = 0
  setVolume('low')
  playSound('mark')
  expect(started).toHaveBeenCalledTimes(2)
  expect(Math.max(...peaks)).toBeLessThan(normal)
})

it('does nothing on a device without audio', () => {
  vi.stubGlobal('AudioContext', undefined)
  setVolume('normal')
  expect(() => playSound('complete')).not.toThrow()
})
