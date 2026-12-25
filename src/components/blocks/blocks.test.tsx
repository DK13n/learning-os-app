// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { blockSchema, blockTypeSchema, type Block, type BlockType } from '../../schemas'
import type { AttemptResult } from '../../lib/grading/score'
import { BlockRenderer } from './BlockRenderer'
import { liftBlanksOutOfMath } from './blankTemplate'

beforeAll(async () => {
  const ignore = () => undefined
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: ignore,
    removeEventListener: ignore,
    addListener: ignore,
    removeListener: ignore,
  }))
  // jsdom has no layout, which CodeMirror measures.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  // Load the lazy parts up front so slow first imports do not run into query timeouts.
  await Promise.all([import('./MathGraph'), import('../CodeEditor'), import('../../lib/grading/math')])
}, 30_000)
afterEach(cleanup)

const samples: Record<BlockType, object> = {
  markdown_math: { markdown: 'Đỉnh $x^2$ và **đậm** <img src=x onerror=alert(1)>', callout: 'formula' },
  visual_diagram: {
    diagram_engine: 'svg',
    alt_text: 'hình tròn',
    code: '<svg viewBox="0 0 10 10"><style>*{display:none}</style><script>alert(1)</script><circle r="4" onclick="alert(1)"/></svg>',
  },
  math_graph: {
    x_domain: [-5, 5],
    y_domain: [-5, 5],
    functions: [{ expr: 'a * x', label: 'f' }, { expr: 'x +* 2', label: 'g' }],
    sliders: [{ param: 'a', min: 0, max: 5, step: 1, default: 1 }],
  },
  audio_speech: { lang: 'en-US', text: 'Hello there', audio_url: 'https://x.test/a.mp3', translation: 'Xin chào' },
  code_showcase: { language: 'python', code: 'x = 1', annotations: [{ line: 1, note: 'gán giá trị' }] },
  mcq: {
    prompt: 'Chọn số chẵn',
    options: [{ id: 'a', content: 'Một' }, { id: 'b', content: 'Hai', feedback: 'Hai chia hết cho 2' }],
    correct_ids: ['b'],
    hint: 'Chia cho 2',
    explanation: 'Vì 2 chia hết cho 2',
  },
  fill_blank: {
    prompt_template: 'Kết quả $x =$ {{b1}} và {{b2}}\n\n```\nfor i in {{b3}}\n```',
    blanks: [
      { id: 'b1', accepted_answers: ['1/2'], math_equivalent: true },
      { id: 'b2', accepted_answers: ['Go'] },
      { id: 'b3', accepted_answers: ['range'] },
    ],
    explanation: '.',
  },
  matching: {
    instruction: 'Ghép',
    pairs: [{ id: 'p1', left: 'cat', right: 'mèo' }, { id: 'p2', left: 'dog', right: 'chó' }],
  },
  ordering: {
    instruction: 'Sắp xếp',
    items: [{ id: 'i1', content: 'đầu' }, { id: 'i2', content: 'cuối' }],
    correct_order: ['i1', 'i2'],
    explanation: '.',
  },
  flashcard_deck: { cards: [{ id: 'c1', front: 'one', back: 'một' }, { id: 'c2', front: 'two', back: 'hai' }] },
  speaking_practice: {
    mode: 'shadowing',
    lang: 'en-US',
    prompt: 'Đọc câu',
    target_transcript: 'Could you wait',
    key_phrases: ['could you'],
    rubric_criteria: ['Rõ ràng'],
  },
  code_exercise: {
    language: 'javascript',
    prompt: 'Viết hàm',
    starter_code: '// code',
    test_cases: [{ id: 't', description: 'cộng', input: 'f()', expected_output: '1' }],
    solution_code: 'const f = () => 1',
    explanation: 'Trả về 1',
  },
}

function show(type: BlockType, extra: object = {}) {
  const block: Block = blockSchema.parse({ block_id: 'x', block_type: type, ...samples[type], ...extra })
  const onAttempt = vi.fn<(result: AttemptResult) => void>()
  const view = render(
    <BlockRenderer
      block={block}
      classroomContext={{ classroomId: 'c', targetLang: 'en' }}
      onAttempt={onAttempt}
    />,
  )
  return { ...view, onAttempt, user: userEvent.setup() }
}
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))

describe('every block type renders', () => {
  const expected: Record<BlockType, string | RegExp> = {
    markdown_math: 'Công thức',
    visual_diagram: '',
    math_graph: /Không vẽ được/,
    audio_speech: 'Hello there',
    code_showcase: 'gán giá trị',
    mcq: 'Chọn số chẵn',
    fill_blank: /Kết quả/,
    matching: 'mèo',
    ordering: 'đầu',
    flashcard_deck: 'one',
    speaking_practice: 'Could you wait',
    code_exercise: 'Viết hàm',
  }
  it.each(blockTypeSchema.options)('%s', async (type) => {
    show(type)
    if (type === 'visual_diagram') await screen.findByRole('img', { name: 'hình tròn' })
    else expect(await screen.findByText(expected[type])).toBeTruthy()
    expect(screen.queryByText(/Không hiển thị được phần/)).toBeNull()
  })
})

describe('untrusted content', () => {
  it('shows HTML in Markdown as text', () => {
    const { container } = show('markdown_math')
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('.katex')).not.toBeNull()
  })
  it('strips scripts, styles and handlers from SVG', async () => {
    const { container } = show('visual_diagram')
    await screen.findByRole('img', { name: 'hình tròn' })
    expect(container.querySelector('circle')).not.toBeNull()
    expect(container.innerHTML).not.toMatch(/<script|<style|onclick/)
  })
})

describe('exercises report one result', () => {
  it('mcq', async () => {
    const { onAttempt, user } = show('mcq')
    await click('Gợi ý')
    expect(screen.getByText('Chia cho 2')).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: /Hai/ }))
    await click('Kiểm tra')
    expect(onAttempt.mock.calls).toEqual([[{ scorePct: 100, isCorrect: true }]])
    expect(screen.getByText('Vì 2 chia hết cho 2')).toBeTruthy()
    await click('Làm lại')
    expect(screen.queryByText('Vì 2 chia hết cho 2')).toBeNull()
  })

  it('fill_blank, with equivalent maths and blanks inside code', async () => {
    const { onAttempt, user, container } = show('fill_blank')
    const [b1, b2, b3] = screen.getAllByRole('textbox')
    expect(container.querySelector('pre input')).toBe(b3)
    await user.type(b1!, '0.5')
    await user.type(b2!, 'go')
    await user.type(b3!, 'rang')
    expect((b1 as HTMLInputElement).value).toBe('0.5')
    await click('Kiểm tra')
    await waitFor(() => expect(onAttempt).toHaveBeenCalledWith({ scorePct: 67, isCorrect: false }))
    expect(screen.getByText('range')).toBeTruthy()
  })

  it('fill_blank from a word bank', async () => {
    const { onAttempt } = show('fill_blank', {
      prompt_template: '{{b1}} {{b2}}',
      blanks: [{ id: 'b1', accepted_answers: ['a'] }, { id: 'b2', accepted_answers: ['b'] }],
      word_bank: ['b', 'a'],
    })
    await click('a')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'a' }).disabled).toBe(true)
    await click('b')
    await click('Kiểm tra')
    await waitFor(() => expect(onAttempt).toHaveBeenCalledWith({ scorePct: 100, isCorrect: true }))
  })

  it('matching counts pairs that were right the first time', async () => {
    const { onAttempt } = show('matching')
    await click('cat')
    await click('chó')
    expect(screen.getByRole('status').textContent).toContain('Chưa khớp')
    await click('cat')
    await click('mèo')
    await click('chó')
    await click('dog')
    expect(onAttempt.mock.calls).toEqual([[{ scorePct: 50, isCorrect: false }]])
  })

  it('ordering with the arrow buttons', async () => {
    const { onAttempt } = show('ordering')
    expect(screen.getAllByRole('listitem')[0]!.textContent).toContain('cuối')
    await click('Đưa mục 2 lên')
    await click('Kiểm tra')
    expect(onAttempt).toHaveBeenCalledWith({ scorePct: 100, isCorrect: true })
  })

  it('flashcard_deck repeats forgotten cards but scores the first rating', async () => {
    const { onAttempt, user } = show('flashcard_deck')
    await click(/Mặt trước: one/)
    await user.keyboard('1')
    await click(/Mặt trước: two/)
    await click(/^Dễ/)
    expect(onAttempt).not.toHaveBeenCalled()
    await click(/Mặt trước: one/)
    await click(/^Dễ/)
    expect(onAttempt).toHaveBeenCalledTimes(1)
    expect(onAttempt.mock.calls[0]![0]).toMatchObject({
      scorePct: 50,
      extra: { card_ratings: { c1: 'again', c2: 'easy' } },
    })
  })

  it('speaking_practice falls back to typing', async () => {
    const { onAttempt, user } = show('speaking_practice')
    await click('Bắt đầu nói')
    expect(screen.getByRole('alert').textContent).toContain('gõ câu trả lời')
    await user.type(screen.getByRole('textbox'), 'Could you, wait!')
    expect(within(screen.getByLabelText('So với câu mẫu')).queryByText('(thiếu)')).toBeNull()
    await click('Chấm điểm')
    expect(onAttempt.mock.calls[0]![0]).toMatchObject({ scorePct: 100, isCorrect: true })
  })

  it('code_exercise records giving up once', async () => {
    const { onAttempt } = show('code_exercise')
    await click('Xem lời giải')
    expect(onAttempt.mock.calls[0]![0]).toMatchObject({ scorePct: 0, isCorrect: false })
    expect(onAttempt).toHaveBeenCalledTimes(1)
  })
})

it('moves blanks out of formulas', () => {
  expect(liftBlanksOutOfMath('Có $x = {{b1}} + 1$ và $y$')).toBe('Có $x =$ {{b1}} $+ 1$ và $y$')
})
