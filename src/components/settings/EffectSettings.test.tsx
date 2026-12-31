// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { EffectSettings } from './EffectSettings'

afterEach(cleanup)

const device = (matches: boolean) =>
  vi.stubGlobal('matchMedia', () => ({
    matches,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
vi.mock('../../lib/theme', () => ({}))

it('starts at full, and applies and remembers the chosen level', async () => {
  device(false)
  expect(document.documentElement.dataset.effects).toBe('full')
  render(<EffectSettings />)
  await userEvent.click(screen.getByRole('button', { name: 'Tắt' }))
  expect(document.documentElement.dataset.effects).toBe('off')
  expect(localStorage.getItem('learning-os.effects')).toBe('{"level":"off"}')
  expect(screen.getByRole('button', { name: 'Tắt' }).getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByText(/Giảm chuyển động/)).toBeNull()
})

it('says so when the device turns effects off', () => {
  device(true)
  render(<EffectSettings />)
  screen.getByText(/Giảm chuyển động/)
})
