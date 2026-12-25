import { createStore } from '../../lib/store'

/** Inputs of the tools. They live here so other parts can fill them and closing keeps them. */
export const dictionaryWord = createStore('')

export interface TranslateInput {
  text: string
  from: string
  to: string
}
export const translateInput = createStore<TranslateInput | null>(null)

export const tutorDraft = createStore('')
