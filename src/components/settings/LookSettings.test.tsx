// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import { classColor } from '../../lib/look'
import { LookSettings } from './LookSettings'

afterEach(cleanup)

it('starts with a known look, and applies and remembers the chosen one', async () => {
  expect(document.documentElement.dataset.look).toBe('shapes')
  render(<LookSettings />)
  await userEvent.click(screen.getByRole('radio', { name: /Sổ tay/ }))
  expect(document.documentElement.dataset.look).toBe('notebook')
  expect(localStorage.getItem('learning-os.look')).toBe('notebook')
  expect((screen.getByRole('radio', { name: /Sổ tay/ }) as HTMLInputElement).checked).toBe(true)
})

it('uses the color of a class only when it is a plain hex color', () => {
  expect(classColor({ id: 'a', themeColor: '#7C3AED' })).toBe('#7C3AED')
  const picked = classColor({ id: 'a', themeColor: 'red; --x: url(evil)' })
  expect(picked).toMatch(/^#[0-9A-F]{6}$/)
  expect(classColor({ id: 'a' })).toBe(picked)
})
