// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AddClassroomDialog } from './AddClassroomDialog'

vi.mock('../services/cloud/api', () => ({ hasCloud: true }))
const wasOpen: boolean[] = []
const isOpen = () => document.querySelector('dialog')!.open
vi.mock('./planned/PrivateClassSection', () => ({
  PrivateClassSection: (props: {
    aside: (work: () => Promise<void>) => Promise<void>
    onOpened: (id: string) => void
  }) => (
    <>
      <button onClick={() => void props.aside(() => Promise.resolve(void wasOpen.push(isOpen())))}>
        Google
      </button>
      <button onClick={() => props.onOpened('F1')}>Mở</button>
    </>
  ),
}))

const Address = () => <p>{useLocation().search}</p>
const show = () =>
  render(
    <MemoryRouter initialEntries={['/?add=1']}>
      <AddClassroomDialog />
      <Address />
      <Routes>
        <Route path="/" element={null} />
        <Route path="/classrooms/:id/roadmap" element={<p>Đã mở lớp</p>} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  // jsdom does not implement modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
  }
})
afterEach(cleanup)

it('steps aside for Google’s window, comes back and then opens the class', async () => {
  show()
  await userEvent.click(await screen.findByRole('button', { name: 'Google' }))
  expect(wasOpen).toEqual([false])
  await vi.waitFor(() => expect(isOpen()).toBe(true))
  await userEvent.click(screen.getByRole('button', { name: 'Mở' }))
  expect(await screen.findByText('Đã mở lớp')).toBeTruthy()
})

it('takes invite links only', async () => {
  // As on iOS before 17.
  Reflect.deleteProperty(URL, 'canParse')
  show()
  const input = screen.getByLabelText('Link mời')
  await userEvent.type(input, 'https://drive.google.com/drive/folders/abc')
  await userEvent.click(screen.getByRole('button', { name: 'Vào lớp' }))
  expect(screen.getByRole('alert').textContent).toContain('không phải link mời')
  await userEvent.clear(input)
  await userEvent.type(input, 'https://app.example/?join=code-1')
  await userEvent.click(screen.getByRole('button', { name: 'Vào lớp' }))
  expect(await screen.findByText('?join=code-1')).toBeTruthy()
})
