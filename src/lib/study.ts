import { useEffect } from 'react'
import type { Block, ProjectManifest } from '../schemas'
import { exerciseTitle } from './practice'
import { isInteractive } from './lessonProgress'
import { allBlockLabels } from './messages'
import { createStore } from './store'

/** What the learner has open, for the toolbox and the AI tutor. */
export interface Study {
  title: string
  objectives: string[]
  blocks: Block[]
}

const study = createStore<Study | null>(null)
export const getStudy = study.get
export const useStudy = study.use

/** `value` must keep its identity between renders. */
export function useProvideStudy(value: Study) {
  useEffect(() => {
    study.set(value)
    return () => study.set(null)
  }, [value])
}

export interface Learner {
  subject: string
  level?: string
  instructionLang: string
  targetLang: string
}

export const toLearner = (manifest: ProjectManifest | undefined): Learner => ({
  subject: manifest?.subject_domain ?? 'general',
  level: manifest?.learner_profile.current_level,
  instructionLang: manifest?.language.instruction_lang ?? 'vi',
  targetLang: manifest?.language.target_lang ?? 'en',
})

/** Answers being worked on, by block. Read when the learner asks the tutor, so nothing re-renders. */
const drafts = createStore<Record<string, string>>({})
export const useDrafts = drafts.use
export const getDraft = (blockId: string) => drafts.get()[blockId] ?? ''

export function useDraft(blockId: string, answer: string) {
  useEffect(() => {
    drafts.set({ ...drafts.get(), [blockId]: answer })
  }, [blockId, answer])
  useEffect(() => () => drafts.set({ ...drafts.get(), [blockId]: '' }), [blockId])
}

export function blockLabel(block: Block): string {
  const kind = allBlockLabels[block.block_type]
  const title = isInteractive(block) ? exerciseTitle(block) : block.title
  return title && title !== kind ? `${kind}: ${title}` : kind
}

/** The block the learner is on, or `LESSON` for all of it. */
export const LESSON = '*'
const active = createStore<string>(LESSON)
export const setActiveBlock = active.set
export const useActiveBlock = active.use
export const getActiveBlock = active.get

/** The block that holds an element. Exercises may nest blocks the lesson does not list. */
export function blockIdOf(element: Element | null, { blocks }: Study): string | undefined {
  for (let el = element?.closest('[data-block-id]'); el; el = el.parentElement?.closest('[data-block-id]')) {
    const id = el.getAttribute('data-block-id')
    if (blocks.some((b) => b.block_id === id)) return id!
  }
  return undefined
}

/** The block a third of the way down the reading area, which is where people read. */
export function blockOnScreen({ blocks }: Study): string | undefined {
  const main = document.querySelector('main')
  if (!main) return undefined
  const { top, height } = main.getBoundingClientRect()
  const line = top + height / 3
  let best: { id: string; distance: number } | undefined
  for (const { block_id: id } of blocks) {
    const box = main.querySelector(`[data-block-id="${CSS.escape(id)}"]`)?.getBoundingClientRect()
    if (!box) continue
    const distance = Math.max(box.top - line, line - box.bottom, 0)
    if (!best || distance < best.distance) best = { id, distance }
  }
  // Nothing near means the learner is at the heading or the end of the lesson.
  return best && best.distance < height / 2 ? best.id : undefined
}

/** Follows scrolling and work in the exercises while mounted. */
export function useFollowActiveBlock(current: Study | null) {
  useEffect(() => {
    const main = document.querySelector('main')
    if (!main || !current) return
    const onScroll = () => setActiveBlock(blockOnScreen(current) ?? LESSON)
    const onTouch = (event: Event) => {
      const id = blockIdOf(event.target as Element, current)
      if (id) setActiveBlock(id)
    }
    main.addEventListener('scroll', onScroll, { passive: true })
    main.addEventListener('pointerdown', onTouch)
    main.addEventListener('focusin', onTouch)
    return () => {
      main.removeEventListener('scroll', onScroll)
      main.removeEventListener('pointerdown', onTouch)
      main.removeEventListener('focusin', onTouch)
    }
  }, [current])
}
