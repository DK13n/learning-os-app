import { z } from 'zod'

export const SCHEMA_VERSION = '1.0.0'

/** Fields every Drive file starts with. */
export const fileHeader = <T extends string>(fileType: T) => ({
  schema_version: z.literal(SCHEMA_VERSION),
  file_type: z.literal(fileType),
  project_id: z.string(),
})

export const interactiveBlockTypeSchema = z.enum([
  'mcq',
  'fill_blank',
  'matching',
  'ordering',
  'flashcard_deck',
  'speaking_practice',
  'code_exercise',
])

export const blockTypeSchema = z.enum([
  'markdown_math',
  'visual_diagram',
  'math_graph',
  'visual_lab',
  'audio_speech',
  'code_showcase',
  ...interactiveBlockTypeSchema.options,
])

export const difficultySchema = z.number().int().min(1).max(10)
export const percentSchema = z.number().min(0).max(100)
export const weekNumberSchema = z.number().int().min(1)

/** The form in which emails are stored and compared; undefined if it is not an email address. */
export function normalizeEmail(text: string | undefined): string | undefined {
  return z.email().safeParse(text?.trim().toLowerCase()).data
}

export type BlockType = z.infer<typeof blockTypeSchema>
export type InteractiveBlockType = z.infer<typeof interactiveBlockTypeSchema>
