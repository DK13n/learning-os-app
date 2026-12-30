import { expect, it } from 'vitest'
import { separateLists } from './markdownLists'

it('puts a blank line before a list that continues the numbering', () => {
  expect(separateLists('**Nhóm 1**\n1. a\n2. b\n\n**Nhóm 2**\n7. c\n8. d\n\n**Nhóm 3**\n15) e\n16) f')).toBe(
    '**Nhóm 1**\n1. a\n2. b\n\n**Nhóm 2**\n\n7. c\n8. d\n\n**Nhóm 3**\n\n15) e\n16) f',
  )
})

it('finds the next item after wrapped text and blank lines', () => {
  expect(separateLists('Nhóm\n7. a\n   tiếp\n\n8. b')).toBe('Nhóm\n\n7. a\n   tiếp\n\n8. b')
})

it.each([
  ['a list that is already separate', 'Nhóm\n\n7. a\n8. b\n9. c'],
  ['a list from 1 with wrapped items', 'Nhóm\n1. a\ntiếp\n2. b\n3. c'],
  ['items below a bullet', '- a\n7. b\n8. c'],
  ['a sentence that starts with a number', 'Bài này viết năm\n2024. Sau đó sửa lại.'],
  ['numbers that do not follow each other', 'Các năm\n2020. a\n2024. b'],
  ['decimals', 'Kết quả\n7.5 kg\n8.5 kg'],
  ['a code block', '```text\nNhóm\n7. a\n8. b\n```'],
  ['a code block with a shorter fence inside', '~~~~\n~~~\nNhóm\n7. a\n8. b\n~~~~'],
  ['a formula', '$$\nx\n7. a\n8. b\n$$'],
])('leaves %s alone', (_, text) => {
  expect(separateLists(text)).toBe(text)
})

it('still separates lists after a code block and a one-line formula', () => {
  expect(separateLists('```\nx\n```\n$$x$$\nNhóm\n7. a\n8. b')).toBe('```\nx\n```\n$$x$$\nNhóm\n\n7. a\n8. b')
})
