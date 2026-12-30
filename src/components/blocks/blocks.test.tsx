// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { aiSettings } from '../../lib/settings'
import { blockSchema, blockTypeSchema, type Block, type BlockType } from '../../schemas'
import type { AttemptResult } from '../../lib/grading/score'
import { BlockRenderer } from './BlockRenderer'
import { liftBlanksOutOfMath } from './blankTemplate'
import { streamChat } from '../../services/tools/ai'

vi.mock('../../services/tools/ai', async (original) => ({
  ...(await original<typeof import('../../services/tools/ai')>()),
  streamChat: vi.fn(),
}))
const chat = vi.mocked(streamChat)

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
  await Promise.all([import('./MathGraph'), import('./VisualLab'), import('../CodeEditor'), import('../../lib/grading/math')])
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
  visual_lab: {
    lab: 'epsilon_delta',
    params: {
      expr: 'x^2',
      a: 2,
      limit: 4,
      mode: 'limit',
      holds: true,
      x_domain: [0, 4],
      y_domain: [0, 10],
      epsilon: { min: 0.1, max: 3, step: 0.1, default: 1 },
      delta: { min: 0.01, max: 1.5, step: 0.01, default: 1 },
      delta_expr: 'min(1, epsilon / 5)',
    },
    tasks: ['Tìm một $\\delta$ phù hợp'],
    alt_text: 'parabol',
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
    { wrapper: MemoryRouter },
  )
  return { ...view, onAttempt, user: userEvent.setup() }
}
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))

describe('every block type renders', () => {
  const expected: Record<BlockType, string | RegExp> = {
    markdown_math: 'Công thức',
    visual_diagram: '',
    math_graph: /Không vẽ được/,
    visual_lab: /Vi phạm tại x = 2.9/,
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

it('sets the formula of a graph as maths, not as code', async () => {
  const { container } = show('math_graph', {
    functions: [{ expr: 'a * x^2', label: 'f(x)' }],
  })
  await screen.findByRole('img')
  expect(container.querySelector('li .katex annotation')!.textContent!.replace(/\s/g, '')).toBe('f(x)=a{x}^{2}')
  expect(container.querySelector('li code')).toBeNull()
})

describe('visual_lab', () => {
  const params = samples.visual_lab as { params: object }
  const withParams = (extra: object) => ({ params: { ...params.params, ...extra } })

  it('answers the sliders and the delta of the proof', async () => {
    const { container, onAttempt } = show('visual_lab')
    expect(await screen.findByRole('img', { name: 'parabol' })).toBeTruthy()
    fireEvent.change(screen.getByRole('slider', { name: 'δ' }), { target: { value: '0.23' } })
    expect(screen.getByText(/Chưa thấy điểm vi phạm/)).toBeTruthy()
    await click('Tăng δ')
    expect(screen.getByText(/Vi phạm tại/)).toBeTruthy()
    await click('Dùng δ của chứng minh')
    expect(screen.getByRole<HTMLInputElement>('slider', { name: 'δ' }).value).toBe('0.2')
    fireEvent.change(screen.getByRole('slider', { name: 'ε' }), { target: { value: '0.5' } })
    expect(screen.getByRole<HTMLInputElement>('slider', { name: 'δ' }).value).toBe('0.1')
    expect(screen.getByText(/Chưa thấy điểm vi phạm/)).toBeTruthy()
    expect(container.querySelector('svg[role=img]')!.innerHTML).not.toContain('NaN')
    expect(onAttempt).not.toHaveBeenCalled()
  })

  it('shows the conclusion only when asked, and never where it is hidden', async () => {
    show('visual_lab')
    await screen.findByText(/Vi phạm/)
    expect(screen.queryByText(/Phát biểu/)).toBeNull()
    await click('Xem kết luận')
    expect(screen.getByText(/Phát biểu/)).toBeTruthy()
    cleanup()
    show('visual_lab', { hide_conclusion: true })
    await screen.findByText(/Vi phạm/)
    expect(screen.queryByRole('button', { name: 'Xem kết luận' })).toBeNull()
  })

  it('says when the lesson contradicts itself', async () => {
    show('visual_lab', withParams({ delta_expr: 'epsilon' }))
    await screen.findByText(/Vi phạm/)
    expect(screen.queryByText(/có thể sai/)).toBeNull()
    await click('Dùng δ của chứng minh')
    expect(screen.getByText(/Tham số của bài có thể sai/)).toBeTruthy()
  })

  const range = { min: 0.1, max: 1, step: 0.1, default: 0.5 }
  const slide = (name: string, value: string) =>
    fireEvent.change(screen.getByRole('slider', { name }), { target: { value } })
  const sequence = {
    lab: 'sequence_limit',
    params: {
      expr: '1/n',
      view: 'limit',
      limit: 0,
      holds: true,
      n_max: 100,
      y_domain: [0, 1.2],
      epsilon: range,
      n_expr: 'floor(1/epsilon) + 1',
    },
  }

  it('looks at the tail of a sequence', async () => {
    const { container } = show('visual_lab', sequence)
    await screen.findByText(/Vi phạm tại n = 1:/)
    slide('N', '2')
    expect(screen.getByText(/Chạm biên tại n = 2/)).toBeTruthy()
    await click('Dùng N của chứng minh')
    expect(screen.getByRole<HTMLInputElement>('slider', { name: 'N' }).value).toBe('3')
    expect(screen.getByText(/App chưa xem các số hạng sau đó/)).toBeTruthy()
    expect(container.querySelector('svg[role=img]')!.innerHTML).not.toMatch(/NaN|Infinity/)
  })

  it('looks at pairs, and at the range of the tail', async () => {
    show('visual_lab', { ...sequence, params: { ...sequence.params, view: 'cauchy', accumulate: true, holds: false } })
    await screen.findByText(/Vi phạm tại m = 1, n = 100/)
    await click('Xem kết luận')
    expect(screen.getByText(/không là dãy Cauchy/)).toBeTruthy()
    cleanup()
    const { expr, n_max, y_domain } = sequence.params
    show('visual_lab', { ...sequence, params: { expr, n_max, y_domain, view: 'limsup', limsup: 0, liminf: 0 } })
    await screen.findByText(/số lớn nhất của phần đuôi ≈ 1, số nhỏ nhất ≈ 0.01/)
    expect(screen.queryByRole('slider', { name: 'ε' })).toBeNull()
  })

  it('compares pointwise with uniform convergence', async () => {
    const { container } = show('visual_lab', {
      lab: 'function_sequence',
      params: {
        expr: 'x^n',
        limit_expr: '0',
        domain: { from: 0, to: 1, open_to: true },
        y_domain: [-0.5, 1.2],
        n_max: 60,
        holds: false,
        epsilon: { min: 0.05, max: 0.9, step: 0.05, default: 0.3 },
        sup_expr: '1',
      },
    })
    await screen.findByText(/Tại x₀ = 0.5: .* từ N = 2 đến 60/)
    slide('x₀', '0.9')
    expect(screen.getByText(/từ N = 12 đến 60/)).toBeTruthy()
    await click('Hội tụ đều')
    slide('n', '60')
    expect(screen.getByText(/ra khỏi ống tại x = 0.99:/)).toBeTruthy()
    expect(container.querySelector('svg[role=img]')!.innerHTML).not.toMatch(/NaN|Infinity/)
  })

  it.each(['x +* 2', 'k * x'])('explains an expression it cannot read: %s', async (expr) => {
    show('visual_lab', withParams({ expr }))
    expect(await screen.findByText(/Không đọc được biểu thức/)).toBeTruthy()
  })
})

it('shows every vocabulary group as a list, also without a blank line before it', () => {
  const { container } = show('markdown_math', {
    markdown: '**Nhóm 1**\n1. **office**\n2. **staff**\n\n**Nhóm 2**\n7. **meeting**\n8. **schedule**',
  })
  const lists = [...container.querySelectorAll('ol')]
  expect(lists.map((list) => [list.start, list.children.length])).toEqual([
    [1, 2],
    [7, 2],
  ])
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

  it('flashcard_deck turns cards without marks and then records nothing', async () => {
    const { onAttempt, user } = show('flashcard_deck')
    await click('Thẻ sau')
    expect(screen.getByRole('button', { name: /Mặt trước: two/ })).toBeTruthy()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('button', { name: /Mặt trước: one/ })).toBeTruthy()
    await user.keyboard('{ArrowRight}{ArrowRight}')
    expect(screen.getByText(/không ghi điểm/)).toBeTruthy()
    expect(onAttempt).not.toHaveBeenCalled()
  })

  it('flashcard_deck keeps marks as labels, scores the marked cards and reviews hard ones', async () => {
    const { onAttempt } = show('flashcard_deck')
    await click(/^Dễ/)
    await click(/^Quên/)
    // Marking neither turns the page nor needs the back of the card.
    expect(screen.getByRole('button', { name: /Mặt trước: one/ })).toBeTruthy()
    await click('Thẻ sau')
    await click('Kết thúc bộ thẻ')
    expect(onAttempt).toHaveBeenCalledTimes(1)
    expect(onAttempt.mock.calls[0]![0]).toMatchObject({
      scorePct: 0,
      extra: { card_ratings: { c1: 'again' } },
    })

    await click('Về thẻ cuối')
    await click('Kết thúc bộ thẻ')
    expect(onAttempt).toHaveBeenCalledTimes(1)

    await click('Ôn lại 1 thẻ Quên và Khó')
    expect(screen.getByRole('button', { name: /Mặt trước: one/ })).toBeTruthy()
    await click(/^Nhớ/)
    await click('Kết thúc bộ thẻ')
    expect(onAttempt.mock.calls[1]![0]).toMatchObject({ scorePct: 90 })
  })

  it('flashcard_deck turns on a long drag, not on a short one', async () => {
    show('flashcard_deck')
    const drag = (dx: number) => {
      const card = screen.getByRole('button', { name: /Mặt trước/ })
      fireEvent.pointerDown(card, { pointerId: 1, button: 0, clientX: 200 })
      fireEvent.pointerMove(card, { pointerId: 1, clientX: 200 + dx })
      fireEvent.pointerUp(card, { pointerId: 1, clientX: 200 + dx })
      fireEvent.click(card)
    }
    drag(-30)
    drag(900)
    expect(screen.getByRole('button', { name: /Mặt trước: one/ })).toBeTruthy()
    drag(-150)
    expect(await screen.findByRole('button', { name: /Mặt trước: two/ })).toBeTruthy()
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

  describe('a free spoken answer', () => {
    const roleplay = {
      mode: 'roleplay',
      target_transcript: undefined,
      key_phrases: ['would you mind', 'the bill'],
      sample_answers: [{ text: 'Excuse me, would you mind checking the bill again, please?', translation: 'Dịch' }],
      rubric_criteria: ['Lịch sự'],
    }
    const good = 'Would you mind checking the bill please'
    const answer = async (text: string) => {
      const box = screen.getByRole('textbox')
      await userEvent.clear(box)
      await userEvent.type(box, text)
      await click('Chấm điểm')
    }
    const useAi = () => aiSettings.update({ provider: 'gemini', keys: { gemini: 'k' } })
    afterEach(() => {
      aiSettings.update({ keys: {} })
      chat.mockReset()
    })

    it('records nothing for the required phrases alone or an answer without them', async () => {
      const { onAttempt } = show('speaking_practice', roleplay)
      for (const text of ['would you mind the bill', 'would you mind the bill the bill the bill']) {
        await answer(text)
        expect(screen.getByRole('status').textContent).toContain('trọn vẹn')
      }
      await answer('Please check it again for me now')
      expect(screen.getByRole('status').textContent).toContain('Còn thiếu: would you mind, the bill')
      expect(screen.queryByRole('region', { name: 'Câu trả lời mẫu' })).toBeNull()
      expect(onAttempt).not.toHaveBeenCalled()
    })

    it('lets the learner compare with the sample when there is no AI key', async () => {
      const { onAttempt } = show('speaking_practice', roleplay)
      await answer(good)
      const sample = screen.getByRole('region', { name: 'Câu trả lời mẫu' })
      expect([...sample.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['would you mind', 'the bill'])
      expect(onAttempt).not.toHaveBeenCalled()
      await userEvent.click(screen.getByRole('checkbox', { name: 'Lịch sự' }))
      await click('Lưu kết quả')
      expect(onAttempt).toHaveBeenCalledExactlyOnceWith({
        scorePct: 33,
        isCorrect: false,
        extra: { transcript: good, graded_by: 'self' },
      })
      expect(screen.getByText('Điểm này do bạn tự chấm.')).toBeTruthy()
    })

    it('shows the marks and corrections of the AI with the sample', async () => {
      useAi()
      chat.mockImplementation((_config, _system, _turns, onText) => {
        onText('```json\n{"on_task":true,"score":85,"comment":"Tốt","corrections":[{"said":"check","better":"checking","why":"V-ing"}],"improved":"Câu sửa"}\n```')
        return Promise.resolve('done')
      })
      const { onAttempt } = show('speaking_practice', roleplay)
      await answer(good)
      expect(await screen.findByText('Câu sửa')).toBeTruthy()
      expect(screen.getByText('checking')).toBeTruthy()
      expect(screen.getByRole('region', { name: 'Câu trả lời mẫu' })).toBeTruthy()
      expect(onAttempt.mock.calls).toMatchObject([[{ scorePct: 85, isCorrect: true, extra: { graded_by: 'ai' } }]])
    })

    it('falls back to the self check when the AI cannot be used', async () => {
      useAi()
      chat.mockRejectedValue(new Error('offline'))
      const { onAttempt } = show('speaking_practice', roleplay)
      await answer(good)
      expect(await screen.findByText(/AI chưa chấm được/)).toBeTruthy()
      expect(onAttempt).not.toHaveBeenCalled()
      await click('Lưu kết quả')
      expect(onAttempt.mock.calls).toMatchObject([[{ scorePct: 0, extra: { graded_by: 'self' } }]])
    })

    it('shows the sample to someone who gives up, and says so for older lessons without one', async () => {
      const { onAttempt } = show('speaking_practice', { ...roleplay, sample_answers: undefined })
      await click('Bỏ qua, xem câu mẫu')
      expect(screen.getByText('Bài này chưa có câu trả lời mẫu.')).toBeTruthy()
      expect(onAttempt.mock.calls).toMatchObject([[{ scorePct: 0, isCorrect: false, extra: { solution_viewed: true } }]])
    })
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
