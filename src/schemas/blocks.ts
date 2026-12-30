import { z } from 'zod'

/** Zod mirror of the 12 block interfaces in docs/JSON_SCHEMAS.md. */

const base = <T extends string>(blockType: T) => ({
  block_id: z.string(),
  block_type: z.literal(blockType),
  title: z.string().optional(),
})

const pointTuple = z.tuple([z.number(), z.number()])

export const markdownMathBlockSchema = z
  .object({
    ...base('markdown_math'),
    markdown: z.string(),
    callout: z.enum(['tip', 'warning', 'formula', 'grammar', 'note']).optional(),
  })
  .passthrough()

export const visualDiagramBlockSchema = z
  .object({
    ...base('visual_diagram'),
    diagram_engine: z.enum(['mermaid', 'svg', 'chart_json']),
    code: z.string().optional(),
    chart_spec: z
      .object({
        chart_type: z.enum(['bar', 'line', 'pie', 'radar']),
        data: z.array(z.record(z.string(), z.union([z.string(), z.number()]))),
        x_key: z.string(),
        series: z.array(
          z
            .object({ data_key: z.string(), label: z.string(), color: z.string().optional() })
            .passthrough(),
        ),
      })
      .passthrough()
      .optional(),
    caption: z.string().optional(),
    alt_text: z.string(),
  })
  .passthrough()

export const mathGraphBlockSchema = z
  .object({
    ...base('math_graph'),
    x_domain: pointTuple,
    y_domain: pointTuple,
    functions: z.array(
      z.object({ expr: z.string(), label: z.string(), color: z.string().optional() }).passthrough(),
    ),
    points: z
      .array(z.object({ x: z.number(), y: z.number(), label: z.string().optional() }).passthrough())
      .optional(),
    vectors: z
      .array(
        z.object({ from: pointTuple, to: pointTuple, label: z.string().optional() }).passthrough(),
      )
      .optional(),
    sliders: z
      .array(
        z
          .object({
            param: z.string(),
            min: z.number(),
            max: z.number(),
            step: z.number(),
            default: z.number(),
          })
          .passthrough(),
      )
      .optional(),
    caption: z.string().optional(),
  })
  .passthrough()

export const audioSpeechBlockSchema = z
  .object({
    ...base('audio_speech'),
    lang: z.string(),
    text: z.string(),
    phonetic_ipa: z.string().optional(),
    translation: z.string().optional(),
    slow_rate: z.number().optional(),
    audio_url: z.string().optional(),
    dialogue_turns: z
      .array(
        z
          .object({ speaker: z.string(), text: z.string(), translation: z.string().optional() })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough()

export const codeShowcaseBlockSchema = z
  .object({
    ...base('code_showcase'),
    language: z.string(),
    code: z.string(),
    annotations: z
      .array(z.object({ line: z.number(), note: z.string() }).passthrough())
      .optional(),
  })
  .passthrough()

export const mcqBlockSchema = z
  .object({
    ...base('mcq'),
    prompt: z.string(),
    multi_select: z.boolean().optional(),
    media_block: z
      .discriminatedUnion('block_type', [
        visualDiagramBlockSchema,
        mathGraphBlockSchema,
        audioSpeechBlockSchema,
        codeShowcaseBlockSchema,
      ])
      .optional(),
    options: z.array(
      z.object({ id: z.string(), content: z.string(), feedback: z.string().optional() }).passthrough(),
    ),
    correct_ids: z.array(z.string()),
    hint: z.string().optional(),
    explanation: z.string(),
  })
  .passthrough()

export const fillBlankBlockSchema = z
  .object({
    ...base('fill_blank'),
    prompt_template: z.string(),
    blanks: z.array(
      z
        .object({
          id: z.string(),
          accepted_answers: z.array(z.string()),
          case_sensitive: z.boolean().optional(),
          math_equivalent: z.boolean().optional(),
        })
        .passthrough(),
    ),
    word_bank: z.array(z.string()).optional(),
    hint: z.string().optional(),
    explanation: z.string(),
  })
  .passthrough()

const matchSideTypeSchema = z.enum(['text', 'latex', 'audio'])

export const matchingBlockSchema = z
  .object({
    ...base('matching'),
    instruction: z.string(),
    pairs: z.array(
      z
        .object({
          id: z.string(),
          left: z.string(),
          right: z.string(),
          left_type: matchSideTypeSchema.optional(),
          right_type: matchSideTypeSchema.optional(),
          audio_lang: z.string().optional(),
        })
        .passthrough(),
    ),
    explanation: z.string().optional(),
  })
  .passthrough()

export const orderingBlockSchema = z
  .object({
    ...base('ordering'),
    instruction: z.string(),
    items: z.array(z.object({ id: z.string(), content: z.string() }).passthrough()),
    correct_order: z.array(z.string()),
    hint: z.string().optional(),
    explanation: z.string(),
  })
  .passthrough()

export const flashcardDeckBlockSchema = z
  .object({
    ...base('flashcard_deck'),
    cards: z.array(
      z
        .object({
          id: z.string(),
          front: z.string(),
          front_sub: z.string().optional(),
          back: z.string(),
          example: z.string().optional(),
          tts_lang: z.string().optional(),
          tag: z.string().optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough()

export const speakingPracticeBlockSchema = z
  .object({
    ...base('speaking_practice'),
    mode: z.enum(['shadowing', 'prompt_response', 'roleplay']),
    lang: z.string(),
    prompt: z.string(),
    target_transcript: z.string().optional(),
    phonetic_ipa: z.string().optional(),
    /** Model answers for the free modes. Lessons from before they existed have none. */
    sample_answers: z
      .array(z.object({ text: z.string(), translation: z.string().optional() }).passthrough())
      .optional(),
    key_phrases: z.array(z.string()),
    rubric_criteria: z.array(z.string()),
  })
  .passthrough()

export const codeExerciseBlockSchema = z
  .object({
    ...base('code_exercise'),
    language: z.enum(['javascript', 'python', 'sql', 'html_css']),
    prompt: z.string(),
    starter_code: z.string(),
    test_cases: z.array(
      z
        .object({
          id: z.string(),
          description: z.string(),
          input: z.string(),
          expected_output: z.string(),
        })
        .passthrough(),
    ),
    solution_code: z.string(),
    hints: z.array(z.string()).optional(),
    explanation: z.string(),
  })
  .passthrough()

/** The 7 block types that may appear in an exercise bank and produce attempts. */
export const interactiveBlockSchema = z.discriminatedUnion('block_type', [
  mcqBlockSchema,
  fillBlankBlockSchema,
  matchingBlockSchema,
  orderingBlockSchema,
  flashcardDeckBlockSchema,
  speakingPracticeBlockSchema,
  codeExerciseBlockSchema,
])

export const blockSchema = z.discriminatedUnion('block_type', [
  markdownMathBlockSchema,
  visualDiagramBlockSchema,
  mathGraphBlockSchema,
  audioSpeechBlockSchema,
  codeShowcaseBlockSchema,
  ...interactiveBlockSchema.options,
])

export type Block = z.infer<typeof blockSchema>
export type InteractiveBlock = z.infer<typeof interactiveBlockSchema>
export type MarkdownMathBlock = z.infer<typeof markdownMathBlockSchema>
export type VisualDiagramBlock = z.infer<typeof visualDiagramBlockSchema>
export type MathGraphBlock = z.infer<typeof mathGraphBlockSchema>
export type AudioSpeechBlock = z.infer<typeof audioSpeechBlockSchema>
export type CodeShowcaseBlock = z.infer<typeof codeShowcaseBlockSchema>
export type McqBlock = z.infer<typeof mcqBlockSchema>
export type FillBlankBlock = z.infer<typeof fillBlankBlockSchema>
export type MatchingBlock = z.infer<typeof matchingBlockSchema>
export type OrderingBlock = z.infer<typeof orderingBlockSchema>
export type FlashcardDeckBlock = z.infer<typeof flashcardDeckBlockSchema>
export type SpeakingPracticeBlock = z.infer<typeof speakingPracticeBlockSchema>
export type CodeExerciseBlock = z.infer<typeof codeExerciseBlockSchema>
