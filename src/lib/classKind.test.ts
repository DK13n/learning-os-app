import { expect, it } from 'vitest'
import { classKind } from './classKind'

it('names where a class lives', () => {
  const cloud = { baseUrl: '', role: 'learner' } as never
  const owned = { baseUrl: '', role: 'owner' } as never
  expect(classKind({ mode: 'cloud', cloud }).label).toBe('Lớp online')
  expect(classKind({ mode: 'cloud', cloud: owned }).label).toBe('Lớp online của bạn')
  expect(classKind({ mode: 'google' }).label).toBe('Lớp riêng tư')
  expect(classKind({ mode: 'demo' }).label).toBe('Lớp mẫu')
})
