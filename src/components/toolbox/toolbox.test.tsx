// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { aiSettings } from '../../lib/settings'
import { setActiveBlock, useProvideStudy, type Study } from '../../lib/study'
import { normalizeMath, resetChat } from '../../lib/tutor'
import { blockSchema } from '../../schemas'
import { streamChat } from '../../services/tools/ai'
import { ToolError } from '../../services/tools/errors'
import { BlockRenderer } from '../blocks/BlockRenderer'
import { selectionLang, selectionText, translationPair } from './selection'
import { Toolbox, ToolboxButton } from './StudyTools'

vi.mock('../../services/tools/ai', async (original) => ({
  ...(await original<typeof import('../../services/tools/ai')>()),
  streamChat: vi.fn(),
}))
const chat = vi.mocked(streamChat)

const mcq = blockSchema.parse({
  block_id: 'q1',
  block_type: 'mcq',
  prompt: 'Chọn số chẵn',
  options: [{ id: 'a', content: 'Một' }, { id: 'b', content: 'Hai' }],
  correct_ids: ['b'],
  explanation: 'Vì 2 chia hết cho 2',
})
const study: Study = { title: 'Bài 1', objectives: ['Đếm'], blocks: [mcq] }

function Lesson() {
  useProvideStudy(study)
  return <BlockRenderer block={mcq} classroomContext={{ classroomId: 'c', targetLang: 'en' }} />
}
const Where = () => <output>{useLocation().search}</output>
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <main>
        <Lesson />
      </main>
      <ToolboxButton />
      <Toolbox />
      <Where />
    </MemoryRouter>,
  )

beforeAll(async () => {
  vi.stubGlobal('CSS', { escape: (s: string) => s })
  await import('./ToolboxPanel')
}, 30_000)
beforeEach(() => {
  resetChat()
  chat.mockReset()
  setActiveBlock('q1')
  aiSettings.update({ provider: 'gemini', keys: { gemini: 'test-key' } })
})
afterEach(cleanup)

describe('tutor', () => {
  it('sends the open exercise and the answer in progress once, then only the question', async () => {
    chat.mockImplementation((_config, _system, _turns, onText) => {
      onText('Đúng **rồi**')
      return Promise.resolve('done')
    })
    open('/?tool=tutor')
    await userEvent.click(await screen.findByRole('radio', { name: /Hai/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Kiểm tra câu trả lời' }))
    expect((await screen.findByText('rồi')).tagName).toBe('STRONG')
    const first = chat.mock.calls[0]![2]
    expect(first).toHaveLength(1)
    expect(first[0]!.text).toContain('Chọn số chẵn')
    expect(first[0]!.text).toContain('"learner_answer":"Hai"')

    await userEvent.type(screen.getByLabelText('Câu hỏi cho gia sư'), 'Vì sao?{Enter}')
    await waitFor(() => expect(chat).toHaveBeenCalledTimes(2))
    expect(chat.mock.calls[1]![2].at(-1)!.text).toBe('Vì sao?')
  })
  it('does not offer to check an exercise without an answer', async () => {
    open('/?tool=tutor')
    expect(await screen.findByRole('button', { name: 'Gợi ý cho tôi' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Kiểm tra câu trả lời' })).toBeNull()
  })
  it('shows an error and tries the same question again', async () => {
    chat.mockRejectedValueOnce(new ToolError('quota'))
    chat.mockImplementationOnce((_config, _system, _turns, onText) => {
      onText('Xong')
      return Promise.resolve('done')
    })
    open('/?tool=tutor')
    await userEvent.click(await screen.findByRole('button', { name: 'Giải thích đơn giản' }))
    expect((await screen.findByRole('alert')).textContent).toContain('hết lượt')
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    expect(await screen.findByText('Xong')).toBeTruthy()
    expect(chat.mock.calls[1]![2]).toEqual(chat.mock.calls[0]![2])
  })
  it('keeps what was written when stopped', async () => {
    chat.mockImplementation(
      (_config, _system, _turns, onText, signal) =>
        new Promise((_, reject) => {
          onText('Nửa câu')
          signal!.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    open('/?tool=tutor')
    await userEvent.click(await screen.findByRole('button', { name: 'Giải thích đơn giản' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Dừng trả lời' }))
    expect(await screen.findByText('Bạn đã dừng câu trả lời.')).toBeTruthy()
    expect(screen.getByText('Nửa câu')).toBeTruthy()
  })
  it('asks for a key when there is none', async () => {
    aiSettings.update({ keys: {} })
    open('/?tool=tutor')
    expect((await screen.findByRole('link', { name: 'Thêm khóa API' })).getAttribute('href')).toBe(
      '/settings/study',
    )
  })
})

describe('toolbox', () => {
  it('opens from the button, switches tools and closes, all in the URL', async () => {
    open('/?ex=1&details=c')
    await userEvent.click(screen.getByRole('button', { name: 'Công cụ học' }))
    expect(screen.getByRole('status').textContent).toBe('?ex=1&tool=tutor')
    await userEvent.click(await screen.findByRole('button', { name: 'Dịch' }))
    expect(await screen.findByLabelText('Đoạn văn cần dịch')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Đóng công cụ học' }))
    expect(screen.queryByLabelText('Đoạn văn cần dịch')).toBeNull()
  })
  it('builds a formula from symbols', async () => {
    open('/?tool=reference')
    await userEvent.click(await screen.findByRole('button', { name: 'Chèn \\pi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Chèn \\leq' }))
    expect(screen.getByLabelText<HTMLTextAreaElement>('Mã LaTeX').value).toBe('\\pi \\leq')
  })
  it('offers tools for text selected in the lesson', async () => {
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 10, 10)
    open('/')
    const text = screen.getByText('Chọn số chẵn')
    act(() => document.getSelection()!.selectAllChildren(text))
    await userEvent.click(await screen.findByRole('button', { name: 'Hỏi AI' }))
    expect((await screen.findByLabelText<HTMLTextAreaElement>('Câu hỏi cho gia sư')).value).toContain(
      'Chọn số chẵn',
    )
  })
})

describe('selected text', () => {
  const learner = { subject: 'language', instructionLang: 'vi', targetLang: 'en-US' }

  it('works out the language and the direction to translate', () => {
    document.body.innerHTML = '<p lang="ja"><b>x</b></p><i>y</i>'
    expect(selectionLang(document.querySelector('b'), 'x', learner)).toBe('ja')
    expect(selectionLang(document.querySelector('i'), 'câu này', learner)).toBe('vi')
    expect(selectionLang(document.querySelector('i'), 'this one', learner)).toBe('en-US')
    expect(translationPair('vi-VN', learner).to).toBe('en-US')
    expect(translationPair('en-US', learner).to).toBe('vi')
  })
  it('reads formulas as LaTeX', () => {
    document.body.innerHTML =
      '<p>Cho <span class="katex"><math><annotation>x^2</annotation></math><span>x2</span></span> nhé</p>'
    const selection = document.getSelection()!
    selection.selectAllChildren(document.querySelector('p')!)
    expect(selectionText(selection)).toBe('Cho $x^2$ nhé')
  })
  it('converts the other LaTeX delimiters', () => {
    expect(normalizeMath('a \\(x\\) b')).toBe('a $x$ b')
    expect(normalizeMath('\\[y\\]')).toBe('\n$$\ny\n$$\n')
  })
})
