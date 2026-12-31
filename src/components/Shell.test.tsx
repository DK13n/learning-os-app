// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { db, type Classroom } from '../services/cache/db'
import { ClassroomRedirect, Home } from './ClassroomRedirect'
import { Shell } from './Shell'

const classroom = (id: string, title: string, addedAt: string) =>
  ({
    id,
    title,
    addedAt,
    mode: 'demo',
    subjectDomain: 'language',
    readOnly: true,
    problems: [],
  }) as unknown as Classroom

const Where = () => {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={<Home />} />
          <Route path="/practice" element={<ClassroomRedirect section="practice" />} />
          <Route path="*" element={<p>Trang</p>} />
        </Route>
      </Routes>
      <Where />
    </MemoryRouter>,
  )
const where = () => document.querySelector('output')!.textContent
const sidebar = () => within(screen.getByRole('complementary'))
const hrefOf = (name: string) => sidebar().getByRole('link', { name }).getAttribute('href')

beforeEach(async () => {
  localStorage.clear()
  await db.classrooms.clear()
  await db.classrooms.bulkAdd([
    classroom('a', 'Tiếng Anh', '2026-12-01T00:00:00Z'),
    classroom('b', 'Toán', '2026-12-02T00:00:00Z'),
  ])
})
afterEach(cleanup)

it('points every tab at the open class, and switches class on the same kind of page', async () => {
  open('/classrooms/b/practice')
  await waitFor(() => expect(hrefOf('Lộ trình')).toBe('/classrooms/b/roadmap'))
  expect(hrefOf('Tiến độ')).toBe('/classrooms/b/progress')
  expect(hrefOf('Quản lý lớp')).toBe('/classrooms/b/practice?details=b')
  expect(sidebar().getByRole('link', { name: 'Luyện tập' }).getAttribute('aria-current')).toBe('page')
  await userEvent.click(sidebar().getByRole('button', { name: /Đổi lớp$/ }))
  expect(screen.getByRole('link', { name: /^Tiếng Anh/ }).getAttribute('href')).toBe(
    '/classrooms/a/practice',
  )
})

it('opens another page at its top, and stays put when only a pane opens', async () => {
  open('/classrooms/b/practice')
  await waitFor(() => expect(hrefOf('Tiến độ')).toBe('/classrooms/b/progress'))
  const main = screen.getByRole('main')
  main.scrollTop = 300
  await userEvent.click(sidebar().getByRole('link', { name: 'Quản lý lớp' }))
  expect(main.scrollTop).toBe(300)
  await userEvent.click(sidebar().getByRole('link', { name: 'Tiến độ' }))
  expect(where()).toMatch('/classrooms/b/progress')
  expect(main.scrollTop).toBe(0)
})

it('keeps the class menu closed until it is pressed, and closes it again', async () => {
  open('/classrooms/b/practice')
  const button = await waitFor(() => sidebar().getByRole('button', { name: /Đổi lớp$/ }))
  const menu = () => screen.queryByRole('navigation', { name: 'Đổi lớp học', hidden: true })
  expect(menu()).toBeNull()
  await userEvent.click(button)
  expect(menu()).toBeTruthy()
  await userEvent.click(button)
  expect(menu()).toBeNull()

  await userEvent.click(button)
  await userEvent.keyboard('{Escape}')
  expect(menu()).toBeNull()
  expect(document.activeElement).toBe(button)

  await userEvent.click(button)
  fireEvent.scroll(screen.getByRole('main'))
  expect(menu()).toBeNull()

  await userEvent.click(button)
  await userEvent.click(screen.getByText('Trang'))
  expect(menu()).toBeNull()

  await userEvent.click(button)
  await userEvent.click(screen.getByRole('link', { name: /^Tiếng Anh/ }))
  expect(menu()).toBeNull()
  expect(where()).toBe('/classrooms/a/practice')
})

it('keeps the class that was open while in the settings, and reopens it from the first page', async () => {
  open('/classrooms/b/lessons/x')
  await waitFor(() => expect(localStorage.getItem('learning-os.last-classroom')).toBe('b'))
  cleanup()
  open('/settings/account')
  await waitFor(() => expect(hrefOf('Luyện tập')).toBe('/classrooms/b/practice'))
  cleanup()
  open('/')
  await waitFor(() => expect(where()).toBe('/classrooms/b/roadmap'))
})

it('shows the list when nothing was opened yet, or an invite arrives', async () => {
  open('/')
  expect(await screen.findByRole('heading', { name: 'Tất cả lớp' })).toBeTruthy()
  cleanup()
  localStorage.setItem('learning-os.last-classroom', 'a')
  open('/?join=CODE')
  expect(await screen.findByRole('heading', { name: 'Tất cả lớp' })).toBeTruthy()
  expect(where()).toBe('/?join=CODE')
})

it('has no class pages without a class', async () => {
  await db.classrooms.clear()
  open('/')
  await screen.findByRole('heading', { name: 'Tất cả lớp' })
  expect(sidebar().queryByRole('link', { name: 'Luyện tập' })).toBeNull()
  expect(hrefOf('Cài đặt')).toBe('/settings')
})
